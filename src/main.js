import './style.css';
import { getSession, getRole, signOut } from './session.js';
import { ROLE_LABEL, can, PERMISSION } from './auth.js';

const $ = (id) => document.getElementById(id);

function lockNav(id, allowed, hint) {
  const el = $(id);
  if (!el) return;
  if (!allowed) {
    el.classList.add('locked');
    el.title = hint;
  }
}

async function init() {
  const session = await getSession();
  const role = session ? await getRole() : 'guest';

  $('role-badge').textContent = ROLE_LABEL[role] || '游客';

  if (session) {
    $('nav-login').classList.add('hidden');
    $('nav-logout').classList.remove('hidden');
  }
  $('nav-logout').addEventListener('click', async (e) => {
    e.preventDefault();
    await signOut();
    location.reload();
  });

  const allowResources = can(role, PERMISSION.VIEW_INTERNAL);
  const allowChat = can(role, PERMISSION.CHAT);
  const allowAdmin = can(role, PERMISSION.MANAGE_MEMBERS);

  for (const [id, allowed] of [
    ['card-resources', allowResources],
    ['card-chat', allowChat],
    ['card-admin', allowAdmin],
  ]) {
    $(id).classList.toggle('locked', !allowed);
  }

  lockNav('nav-resources', allowResources, '登录后可用');
  lockNav('nav-chat', allowChat, '登录后可用');
  lockNav('nav-admin', allowAdmin, '仅管理员可用');
  lockNav('hero-resources', allowResources, '登录后可用');
}

init();
