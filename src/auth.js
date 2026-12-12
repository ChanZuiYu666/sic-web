// 四级权限：guest(0) < user(1) < admin(2) < super_admin(3)
export const ROLE_LEVEL = {
  guest: 0,
  user: 1,
  admin: 2,
  super_admin: 3,
};

export const ROLE_LABEL = {
  guest: '游客',
  user: '用户',
  admin: '管理员',
  super_admin: '最高权限管理员',
};

export function can(role, required) {
  return (ROLE_LEVEL[role] ?? 0) >= (ROLE_LEVEL[required] ?? 99);
}

export const PERMISSION = {
  VIEW_PUBLIC: 'guest',
  VIEW_INTERNAL: 'user',
  UPLOAD: 'user',
  CHAT: 'user',
  MANAGE_MEMBERS: 'admin',
  MANAGE_RESOURCES: 'admin',
  DANGER_ZONE: 'super_admin',
};
