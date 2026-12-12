import { getSession, getRole } from './session.js';
import { can } from './auth.js';

// 页面级权限守卫：未登录或权限不足时跳转，返回当前角色
export async function requireRole(required) {
  const session = await getSession();
  if (!session) {
    location.replace('/Page/Login/login.html');
    return null;
  }
  const role = await getRole();
  if (!can(role, required)) {
    location.replace('/');
    return null;
  }
  return { session, role };
}
