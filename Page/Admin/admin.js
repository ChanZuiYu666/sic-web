import '../../src/page.css';
import '../../src/theme.js';
import './admin.css';
import { supabase } from '../../src/supabase.js';
import { requireRole } from '../../src/guard.js';
import { ROLE_LABEL, ROLE_LEVEL, PERMISSION } from '../../src/auth.js';

const listEl = document.getElementById('member-list');
const errEl = document.getElementById('admin-error');
const refreshBtn = document.getElementById('members-refresh');

const appsEl = document.getElementById('application-list');
const appsErrEl = document.getElementById('apps-error');
const appsRefreshBtn = document.getElementById('apps-refresh');
const credentialBox = document.getElementById('credential-box');
const credentialText = document.getElementById('credential-text');
const credentialCopy = document.getElementById('credential-copy');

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
  listEl.innerHTML = '<p class="admin-empty loading">加载中...</p>';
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
    // 可选角色：能设的最高不超过自己的等级；最高权限管理员只保留现有账号，不能再授予他人
    const maxLevel = ROLE_LEVEL[currentRole] ?? 0;
    const selectable = Object.keys(ROLE_LABEL).filter((r) => ROLE_LEVEL[r] <= maxLevel && r !== 'guest' && r !== 'super_admin');
    // 成员当前角色不在可选项里（例如现有的最高权限管理员）：显示该角色但禁止改
    const roleLocked = isSelf || !m.is_member || !selectable.includes(m.role);
    const roles = selectable.includes(m.role) ? selectable : [m.role, ...selectable];
    const opts = roles.map((r) => `<option value="${r}" ${r === m.role ? 'selected' : ''}>${ROLE_LABEL[r]}</option>`).join('');
    // 删除按钮：仅最高管理员可见，且不能删自己
    const canDelete = currentRole === 'super_admin' && !isSelf;
    const row = document.createElement('div');
    row.className = 'member-row';
    row.innerHTML = `
      <div class="member-info">
        <span class="member-name">${escapeHtml(m.display_name || '未命名成员')}${isSelf ? '（我）' : ''}</span>
        <span class="member-meta">${escapeHtml(m.id)}</span>
      </div>
      <div class="member-actions">
        <span class="member-state ${m.is_member ? '' : 'off'}">${m.is_member ? '成员' : '已停用'}</span>
        <select class="role-select" data-id="${escapeHtml(m.id)}" ${roleLocked ? 'disabled' : ''}>
          ${opts}
        </select>
        ${canDelete ? `<button class="btn btn-danger member-delete" data-id="${escapeHtml(m.id)}" data-name="${escapeHtml(m.display_name || '未命名成员')}">删除</button>` : ''}
      </div>
    `;
    listEl.appendChild(row);
  }

  // 删除成员：两步确认（IDE 浏览器不支持 confirm，用按钮二次点击）
  listEl.querySelectorAll('.member-delete').forEach((btn) => {
    let armed = false;
    btn.addEventListener('click', async () => {
      if (!armed) {
        armed = true;
        btn.textContent = '确认删除？';
        btn.classList.add('armed');
        setTimeout(() => {
          if (armed) { armed = false; btn.textContent = '删除'; btn.classList.remove('armed'); }
        }, 4000);
        return;
      }
      btn.disabled = true;
      btn.textContent = '删除中...';
      const { error } = await supabase.rpc('admin_delete_member', { p_user_id: btn.dataset.id });
      if (error) {
        showError('删除失败：' + error.message);
        btn.disabled = false;
        btn.textContent = '删除';
        btn.classList.remove('armed');
        armed = false;
      } else {
        await loadMembers();
      }
    });
  });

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

function showAppsError(msg) {
  appsErrEl.textContent = msg;
  appsErrEl.classList.remove('hidden');
}

async function loadApplications() {
  appsEl.innerHTML = '<p class="admin-empty loading">加载中...</p>';
  appsErrEl.classList.add('hidden');

  const { data, error } = await supabase
    .from('applications')
    .select('id, college, major, student_id, name, gender, qq, status, created_at, reviewed_at')
    .order('created_at', { ascending: false });

  if (error) {
    appsEl.innerHTML = `<p class="admin-empty">报名列表加载失败：${escapeHtml(error.message)}</p>`;
    return;
  }
  if (!data || data.length === 0) {
    appsEl.innerHTML = '<p class="admin-empty">还没有报名。</p>';
    return;
  }

  appsEl.innerHTML = '';
  for (const a of data) {
    const date = new Date(a.created_at).toLocaleString('zh-CN');
    const statusLabel = a.status === 'approved' ? '已通过' : a.status === 'rejected' ? '已拒绝' : '待审核';
    const statusClass = a.status === 'approved' ? 'ok' : a.status === 'rejected' ? 'no' : 'pending';
    const row = document.createElement('div');
    row.className = 'application-row';
    row.innerHTML = `
      <div class="application-info">
        <span class="application-name">${escapeHtml(a.name)} <span class="application-status ${statusClass}">${statusLabel}</span></span>
        <span class="application-meta">${escapeHtml(a.college)} · ${escapeHtml(a.major)} · 学号 ${escapeHtml(a.student_id)} · ${escapeHtml(a.gender)} · QQ ${escapeHtml(a.qq)}</span>
        <span class="application-meta">提交于 ${escapeHtml(date)}</span>
      </div>
      <div class="application-actions">
        ${a.status === 'pending' ? `
          <button class="btn btn-primary app-approve" data-id="${escapeHtml(a.id)}">通过</button>
          <button class="btn btn-outline app-reject" data-id="${escapeHtml(a.id)}">拒绝</button>
        ` : ''}
      </div>
    `;
    appsEl.appendChild(row);
  }

  appsEl.querySelectorAll('.app-approve').forEach((btn) => {
    btn.addEventListener('click', () => approve(btn.dataset.id, btn));
  });
  appsEl.querySelectorAll('.app-reject').forEach((btn) => {
    btn.addEventListener('click', () => reject(btn.dataset.id, btn));
  });
}

async function approve(id, btn) {
  appsErrEl.classList.add('hidden');
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = '处理中...';
  try {
    const { data, error } = await supabase.rpc('approve_application', { p_app_id: id });
    if (error) throw error;
    const info = typeof data === 'string' ? JSON.parse(data) : data;
    const accountNote = info.account === 'existing' ? '（该邮箱已有账号，未重复创建）' : '';
    const base = import.meta.env.BASE_URL || '/';
    const loginUrl = new URL('Page/Login/login.html', location.origin + base).href;
    credentialText.textContent = `姓名：${info.name}\n邮箱：${info.email}\n初始密码：${info.password}\n登录地址：${loginUrl}${accountNote}`;
    credentialBox.classList.remove('hidden');
    await loadApplications();
  } catch (err) {
    showAppsError('审核失败：' + (err.message || '请稍后重试'));
    btn.disabled = false;
    btn.textContent = original;
  }
}

async function reject(id, btn) {
  appsErrEl.classList.add('hidden');
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = '处理中...';
  const { error } = await supabase
    .from('applications')
    .update({ status: 'rejected', reviewed_at: new Date().toISOString() })
    .eq('id', id);
  if (error) {
    showAppsError('拒绝失败：' + error.message);
    btn.disabled = false;
    btn.textContent = original;
  } else {
    await loadApplications();
  }
}

async function init() {
  const ctx = await requireRole(PERMISSION.MANAGE_MEMBERS);
  if (!ctx) return;
  currentRole = ctx.role;
  currentUserId = ctx.session.user.id;
  document.getElementById('role-tag').textContent = ROLE_LABEL[currentRole] || currentRole;

  if (ROLE_LEVEL[currentRole] >= ROLE_LEVEL[PERMISSION.DANGER_ZONE]) {
    document.getElementById('danger-zone').classList.remove('hidden');
  }

  await loadMembers();
  refreshBtn.addEventListener('click', loadMembers);

  await loadApplications();
  appsRefreshBtn.addEventListener('click', loadApplications);
  credentialCopy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(credentialText.textContent);
      credentialCopy.textContent = '已复制';
      setTimeout(() => (credentialCopy.textContent = '复制账号信息'), 2000);
    } catch {
      showAppsError('复制失败，请手动选中文字复制');
    }
  });
}

async function getRole(userId) {
  const { data } = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle();
  return data?.role || 'user';
}

init();
