import '../../src/page.css';
import '../../src/theme.js';
import './chat.css';
import { supabase } from '../../src/supabase.js';
import { requireRole } from '../../src/guard.js';
import { ROLE_LABEL, PERMISSION } from '../../src/auth.js';

const LOBBY = 'lab-lobby';
const DM_PREFIX = 'dm:';
// 本地记住建过的私聊对象 id，按账号隔离，避免换账号后串号
function dmPeersKey(userId) {
  return 'sic-dm-peers:' + (userId || 'anon');
}

function getSavedPeers() {
  try {
    return JSON.parse(localStorage.getItem(dmPeersKey(currentUser?.id)) || '[]');
  } catch {
    return [];
  }
}

function savePeer(peerId) {
  const peers = getSavedPeers();
  if (!peers.includes(peerId)) {
    peers.push(peerId);
    localStorage.setItem(dmPeersKey(currentUser?.id), JSON.stringify(peers));
  }
}

const $ = (id) => document.getElementById(id);
const roomListEl = $('room-list');
const messagesEl = $('chat-messages');
const roomTitleEl = $('room-title');
const onlineEl = $('online-count');
const form = $('chat-form');
const input = $('chat-input');
const sendBtn = $('chat-send');
const modal = $('dm-modal');
const dmMemberList = $('dm-member-list');

let currentUser = null;
let profileMap = new Map();
let currentRoom = LOBBY;
let channel = null;
// 已渲染过的消息 id，用于去重（乐观消息 + 数据库推送 + 多标签页）
const renderedMsgIds = new Set();

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// 私聊房间名：两人 id 按字典序排序，用 _ 连接（保证两人之间唯一）
function dmRoom(a, b) {
  const ids = [a, b].sort();
  return DM_PREFIX + ids.join('_');
}

function roomLabel(room) {
  if (room === LOBBY) return '群聊 · 全体成员';
  const peerId = room.slice(DM_PREFIX.length).split('_').find((id) => id !== currentUser?.id);
  return profileMap.get(peerId) || '私聊';
}

function renderMessage(msg) {
  if (msg.id && renderedMsgIds.has(msg.id)) return;
  const empty = messagesEl.querySelector('.chat-empty');
  if (empty) empty.remove();
  const mine = msg.author === currentUser?.id;
  const name = profileMap.get(msg.author) || '成员';
  const time = new Date(msg.created_at).toLocaleTimeString('zh-CN', {
    hour: '2-digit', minute: '2-digit',
  });

  if (msg.id) renderedMsgIds.add(msg.id);
  const row = document.createElement('article');
  row.className = 'chat-msg' + (mine ? ' mine' : '');
  row.dataset.msgId = msg.id;
  row.innerHTML = `
    <div class="chat-msg-head">
      <span class="chat-msg-author">${escapeHtml(name)}</span>
      <time>${escapeHtml(time)}</time>
    </div>
    <div class="chat-msg-body">${escapeHtml(msg.body)}</div>
  `;
  messagesEl.appendChild(row);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return row;
}

function renderEmpty(text) {
  messagesEl.innerHTML = '';
  const p = document.createElement('p');
  p.className = 'chat-empty' + (text.includes('加载') ? ' loading' : '');
  p.textContent = text;
  messagesEl.appendChild(p);
}

async function loadProfiles() {
  const { data } = await supabase.from('profiles').select('id, display_name');
  if (data) profileMap = new Map(data.map((p) => [p.id, p.display_name || '成员']));
}

async function loadHistory(room) {
  renderEmpty('加载消息中...');
  const { data, error } = await supabase
    .from('messages')
    .select('id, author, body, created_at')
    .eq('room', room)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) {
    renderEmpty('消息加载失败：' + error.message);
    return;
  }
  if (data.length === 0) {
    renderEmpty(room === LOBBY ? '还没有消息，来说第一句吧。' : '还没有私聊消息，打个招呼吧。');
    return;
  }
  messagesEl.innerHTML = '';
  renderedMsgIds.clear();
  data.forEach(renderMessage);
}

function subscribeRoom(room) {
  if (channel) supabase.removeChannel(channel);
  const topic = 'chat:' + room;
  channel = supabase.channel(topic);

  // 实时消息走数据库的 postgres_changes：由 RLS 决定谁能收到，
  // 私聊只有房间两人在内，外人订阅不到，避免 broadcast 被窃听/伪造。
  channel
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: 'room=eq.' + room },
      ({ new: row }) => {
        if (row.room !== currentRoom) return;
        renderMessage(row);
      }
    )
    .on('presence', { event: 'sync' }, () => {
      const count = Object.keys(channel.presenceState()).length;
      onlineEl.textContent = String(count);
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({ online_at: new Date().toISOString() });
      }
    });
}

async function selectRoom(room) {
  currentRoom = room;
  roomTitleEl.textContent = roomLabel(room);
  roomListEl.querySelectorAll('.room-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.room === room);
  });
  await loadHistory(room);
  subscribeRoom(room);
  input.focus();
}

// 会话列表：群聊 + 数据库里属于自己的私聊房间
async function loadRooms() {
  roomListEl.innerHTML = '';

  const lobbyBtn = document.createElement('button');
  lobbyBtn.className = 'room-item';
  lobbyBtn.dataset.room = LOBBY;
  lobbyBtn.innerHTML = `
    <span class="room-avatar">群</span>
    <span><span class="room-name">群聊</span><span class="room-sub">全体成员</span></span>
  `;
  lobbyBtn.addEventListener('click', () => selectRoom(LOBBY));
  roomListEl.appendChild(lobbyBtn);

  // 收集私聊房间：数据库里发过消息的（RLS 只返回自己的）+ 本地记住的
  const { data, error } = await supabase
    .from('messages')
    .select('room')
    .like('room', DM_PREFIX + '%')
    .order('created_at', { ascending: false });

  const rooms = new Set();
  if (data && !error) data.forEach((row) => rooms.add(row.room));
  getSavedPeers().forEach((peerId) => rooms.add(dmRoom(currentUser.id, peerId)));

  for (const room of rooms) {
    const peerId = room.slice(DM_PREFIX.length).split('_').find((id) => id !== currentUser.id);
    const name = profileMap.get(peerId) || '私聊';
    const btn = document.createElement('button');
    btn.className = 'room-item';
    btn.dataset.room = room;
    btn.innerHTML = `
      <span class="room-avatar">${escapeHtml(name.slice(0, 1).toUpperCase())}</span>
      <span><span class="room-name">${escapeHtml(name)}</span><span class="room-sub">私聊</span></span>
    `;
    btn.addEventListener('click', () => selectRoom(room));
    roomListEl.appendChild(btn);
  }
}

function openDmModal() {
  dmMemberList.innerHTML = '';
  for (const [id, name] of profileMap) {
    if (id === currentUser.id) continue;
    const btn = document.createElement('button');
    btn.className = 'dm-member';
    btn.innerHTML = `<span class="room-avatar">${escapeHtml(name.slice(0, 1).toUpperCase())}</span><span class="room-name">${escapeHtml(name)}</span>`;
    btn.addEventListener('click', async () => {
      savePeer(id);
      const room = dmRoom(currentUser.id, id);
      modal.classList.add('hidden');
      await loadRooms();
      await selectRoom(room);
    });
    dmMemberList.appendChild(btn);
  }
  modal.classList.remove('hidden');
}

async function init() {
  const ctx = await requireRole(PERMISSION.CHAT);
  if (!ctx) return;
  $('role-tag').textContent = ROLE_LABEL[ctx.role] || ctx.role;
  currentUser = ctx.session.user;

  await loadProfiles();
  await loadRooms();
  await selectRoom(LOBBY);

  $('new-dm').addEventListener('click', openDmModal);
  $('dm-close').addEventListener('click', () => modal.classList.add('hidden'));
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.add('hidden');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = input.value.trim();
    if (!body) return;

    sendBtn.disabled = true;
    const msg = {
      id: crypto.randomUUID(),
      room: currentRoom,
      author: currentUser.id,
      body,
      created_at: new Date().toISOString(),
    };

    renderMessage(msg);
    input.value = '';

    let row = null;
    messagesEl.querySelectorAll('.chat-msg').forEach((el) => {
      if (el.dataset.msgId === msg.id) row = el;
    });
    const { error } = await supabase.from('messages').insert({
      id: msg.id, room: msg.room, author: msg.author, body: msg.body,
    });

    if (error) {
      // 发送失败：撤掉乐观显示的消息，恢复输入内容方便重试
      if (row) row.remove();
      renderedMsgIds.delete(msg.id);
      input.value = body;
      const note = document.createElement('p');
      note.className = 'chat-error';
      note.textContent = '发送失败：' + error.message;
      messagesEl.appendChild(note);
    }
    // 成功时不手动广播：insert 会触发 postgres_changes，由数据库推送给房间内成员。
    sendBtn.disabled = false;
    input.focus();
  });
}

init();
