import '../../src/page.css';
import './chat.css';
import { supabase } from '../../src/supabase.js';
import { requireRole } from '../../src/guard.js';
import { ROLE_LABEL, PERMISSION } from '../../src/auth.js';

const ROOM = 'lab-lobby';

const messagesEl = document.getElementById('chat-messages');
const emptyEl = document.getElementById('chat-empty');
const form = document.getElementById('chat-form');
const input = document.getElementById('chat-input');
const sendBtn = document.getElementById('chat-send');
const onlineEl = document.getElementById('online-count');

let currentUser = null;
let profileMap = new Map();

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function renderMessage(msg) {
  if (emptyEl) emptyEl.remove();
  const mine = msg.author === currentUser?.id;
  const name = profileMap.get(msg.author) || '成员';
  const time = new Date(msg.created_at).toLocaleTimeString('zh-CN', {
    hour: '2-digit', minute: '2-digit',
  });

  const row = document.createElement('article');
  row.className = 'chat-msg' + (mine ? ' mine' : '');
  row.innerHTML = `
    <div class="chat-msg-head">
      <span class="chat-msg-author">${escapeHtml(name)}</span>
      <time>${escapeHtml(time)}</time>
    </div>
    <div class="chat-msg-body">${escapeHtml(msg.body)}</div>
  `;
  messagesEl.appendChild(row);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

async function loadProfiles() {
  const { data } = await supabase.from('profiles').select('id, display_name');
  if (data) profileMap = new Map(data.map((p) => [p.id, p.display_name || '成员']));
}

async function loadHistory() {
  const { data, error } = await supabase
    .from('messages')
    .select('id, author, body, created_at')
    .eq('room', ROOM)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) {
    if (emptyEl) emptyEl.textContent = '消息加载失败：' + error.message;
    return;
  }
  if (data.length === 0) {
    if (emptyEl) emptyEl.textContent = '还没有消息，来说第一句吧。';
    return;
  }
  data.forEach(renderMessage);
}

function subscribe() {
  const channel = supabase.channel(ROOM);

  channel
    .on('broadcast', { event: 'message' }, ({ payload }) => {
      renderMessage(payload);
    })
    .on('presence', { event: 'sync' }, () => {
      const count = Object.keys(channel.presenceState()).length;
      onlineEl.textContent = String(count);
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({ online_at: new Date().toISOString() });
      }
    });

  return channel;
}

async function init() {
  const ctx = await requireRole(PERMISSION.CHAT);
  if (!ctx) return;
  document.getElementById('role-tag').textContent = ROLE_LABEL[ctx.role] || ctx.role;
  currentUser = ctx.session.user;

  await loadProfiles();
  await loadHistory();
  const channel = subscribe();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = input.value.trim();
    if (!body) return;

    sendBtn.disabled = true;
    const msg = {
      id: crypto.randomUUID(),
      room: ROOM,
      author: currentUser.id,
      body,
      created_at: new Date().toISOString(),
    };

    // 先本地显示（乐观更新），成功落库后由 broadcast 接管
    renderMessage(msg);
    input.value = '';

    const { error } = await supabase.from('messages').insert({
      id: msg.id, room: msg.room, author: msg.author, body: msg.body,
    });

    if (error) {
      const note = document.createElement('p');
      note.className = 'chat-error';
      note.textContent = '发送失败：' + error.message;
      messagesEl.appendChild(note);
    } else {
      await channel.send({ type: 'broadcast', event: 'message', payload: msg });
    }
    sendBtn.disabled = false;
    input.focus();
  });
}

init();
