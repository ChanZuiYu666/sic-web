import './Profile.css';
import '../../src/theme.js';
import { supabase } from '../../src/supabase.js';
import { requireRole } from '../../src/guard.js';
import { ROLE_LABEL, PERMISSION } from '../../src/auth.js';
import { signOut } from '../../src/session.js';

const $ = (id) => document.getElementById(id);

let currentUser = null;

function showError(el, msg) {
  el.textContent = msg;
  el.classList.remove('hidden');
}

async function loadProfile(role) {
  const { data, error } = await supabase
    .from('profiles')
    .select('display_name, role, is_member, created_at')
    .eq('id', currentUser.id)
    .maybeSingle();

  const name = data?.display_name || currentUser.email?.split('@')[0] || '成员';
  $('profile-name').textContent = name;
  $('profile-email').textContent = currentUser.email || '—';
  $('profile-role').textContent = ROLE_LABEL[role] || role || '用户';
  $('profile-avatar').textContent = name.slice(0, 1).toUpperCase();
  $('profile-status').textContent = error ? '资料读取失败' : (data?.is_member ? '正常' : '已停用');
  const joined = data?.created_at || currentUser.created_at;
  $('profile-joined').textContent = joined ? new Date(joined).toLocaleDateString('zh-CN') : '—';
  $('new-name').value = name;
}

async function init() {
  const ctx = await requireRole(PERMISSION.VIEW_INTERNAL);
  if (!ctx) return;
  currentUser = ctx.session.user;
  await loadProfile(ctx.role);

  // 修改昵称：同时更新 profiles 表和 auth 的 user_metadata
  $('name-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('new-name').value.trim();
    $('name-error').classList.add('hidden');
    $('name-ok').classList.add('hidden');
    if (!name) {
      showError($('name-error'), '昵称不能为空');
      return;
    }
    const btn = $('name-submit');
    btn.disabled = true;
    btn.textContent = '保存中...';
    const { error } = await supabase
      .from('profiles')
      .update({ display_name: name })
      .eq('id', currentUser.id);
    if (error) {
      showError($('name-error'), '保存失败：' + error.message);
    } else {
      await supabase.auth.updateUser({ data: { display_name: name } });
      $('name-ok').textContent = '已保存';
      $('name-ok').classList.remove('hidden');
      $('profile-name').textContent = name;
      $('profile-avatar').textContent = name.slice(0, 1).toUpperCase();
    }
    btn.disabled = false;
    btn.textContent = '保存昵称';
  });

  // 修改密码
  $('password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pwd = $('new-password').value;
    const confirm = $('confirm-password').value;
    $('password-error').classList.add('hidden');
    $('password-ok').classList.add('hidden');
    if (pwd.length < 6) {
      showError($('password-error'), '新密码至少 6 位');
      return;
    }
    if (pwd !== confirm) {
      showError($('password-error'), '两次输入的密码不一致');
      return;
    }
    const btn = $('password-submit');
    btn.disabled = true;
    btn.textContent = '修改中...';
    const { error } = await supabase.auth.updateUser({ password: pwd });
    if (error) {
      showError($('password-error'), '修改失败：' + error.message);
    } else {
      $('password-ok').textContent = '密码已修改，下次登录请用新密码';
      $('password-ok').classList.remove('hidden');
      $('new-password').value = '';
      $('confirm-password').value = '';
    }
    btn.disabled = false;
    btn.textContent = '修改密码';
  });

  $('profile-logout').addEventListener('click', async () => {
    await signOut();
    location.assign(import.meta.env.BASE_URL || '/');
  });
}

init();
