import '../../src/page.css';
import './admin.css';
import { supabase } from '../../src/supabase.js';
import { requireRole } from '../../src/guard.js';
import { ROLE_LABEL, ROLE_LEVEL, PERMISSION } from '../../src/auth.js';

const listEl = document.getElementById('member-list');
const errEl = document.getElementById('admin-error');
const refreshBtn = document.getElementById('members-refresh');

let currentRole = null;
let currentUserId = null;

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function showError(msg) {
  errEl.textContent = msg;
  errEl.classList.remove('hidden');
}

async function loadMembers() {
  listEl.innerHTML = '<p class="admin-empty">加载中...</p>';
  errEl.classList.add('hidden');

  const { data, error } = await supabase
    .from('profiles')
    .select('id, display_name, role, is_member, created_at')
    .order('created_at', { ascending: true });

  if (error) {
    listEl.innerHTML = `<p class="admin-empty">成员列表加载失败：${escapeHtml(error.message)}</p>`;
    return;
  }
  if (!data || data.length === 0) {
    listEl.innerHTML = '<p class="admin-empty">还没有成员。</p>';
    return;
  }

  listEl.innerHTML = '';
  for (const m of data) {
    const isSelf = m.id === currentUserId;
    // 可选角色：能设的最高不超过自己的等级；只能设到 admin，super_admin 仅最高管理员可设
    const maxLevel = ROLE_LEVEL[currentRole] ?? 0;
    const roles = Object.keys(ROLE_LABEL).filter((r) => ROLE_LEVEL[r] <= maxLevel && r !== 'guest');
    const opts = roles.map((r) => `<option value="${r}" ${r === m.role ? 'selected' : ''}>${ROLE_LABEL[r]}</option>`).join('');
    const row = document.createElement('div');
    row.className = 'member-row';
    row.innerHTML = `
      <div class="member-info">
        <span class="member-name">${escapeHtml(m.display_name || '未命名成员')}${isSelf ? '（我）' : ''}</span>
        <span class="member-meta">${escapeHtml(m.id)}</span>
      </div>
      <div class="member-actions">
        <span class="member-state ${m.is_member ? '' : 'off'}">${m.is_member ? '成员' : '已停用'}</span>
        <select class="role-select" data-id="${escapeHtml(m.id)}" ${isSelf || !m.is_member ? 'disabled' : ''}>
          ${opts}
        </select>
      </div>
    `;
    listEl.appendChild(row);
  }

  listEl.querySelectorAll('.role-select').forEach((sel) => {
    // 先记下初始角色，失败时回滚显示
    const before = sel.value;
    sel.addEventListener('change', async () => {
      const newRole = sel.value;
      const { error } = await supabase
        .from('profiles')
        .update({ role: newRole })
        .eq('id', sel.dataset.id);
      if (error) {
        showError('角色修改失败：' + error.message);
        sel.value = before;
      } else {
        await loadMembers();
      }
    });
  });
}

async function init() {
  const ctx = await requireRole(PERMISSION.MANAGE_MEMBERS);
  if (!ctx) return;
  currentRole = ctx.profile?.role || (await getRole(ctx.session.user.id));
  currentUserId = ctx.session.user.id;
  document.getElementById('role-tag').textContent = ROLE_LABEL[currentRole] || currentRole;

  if (ROLE_LEVEL[currentRole] >= ROLE_LEVEL[PERMISSION.DANGER_ZONE]) {
    document.getElementById('danger-zone').classList.remove('hidden');
  }

  await loadMembers();
  refreshBtn.addEventListener('click', loadMembers);
}

async function getRole(userId) {
  const { data } = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle();
  return data?.role || 'user';
}

init();
