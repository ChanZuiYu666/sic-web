import './style.css';
import './theme.js'; // 主题切换（模块内自动绑定按钮）
import { getSession, getRole } from './session.js';
import { ROLE_LABEL, can, PERMISSION } from './auth.js';

const $ = (id) => document.getElementById(id);

async function init() {
  const session = await getSession();
  const role = session ? await getRole() : 'guest';

  $('role-badge').textContent = ROLE_LABEL[role] || '游客';

  if (session) {
    $('nav-login').classList.add('hidden');
    $('nav-profile').classList.remove('hidden');
  }

  // 登录后隐藏首页「加入我们」（已是成员，无需再报名）
  const heroJoin = $('hero-join');
  if (heroJoin) heroJoin.classList.toggle('hidden', !!session);

  // 资料库 / 聊天：登录即可见；管理：仅管理员及以上可见
  $('nav-resources').classList.toggle('hidden', !session);
  $('nav-chat').classList.toggle('hidden', !session);
  $('nav-admin').classList.toggle('hidden', !can(role, PERMISSION.MANAGE_MEMBERS));
}

init();
