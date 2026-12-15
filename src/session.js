import { supabase } from './supabase.js';

export async function getSession() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export async function getRole() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 'guest';
  const { data } = await supabase
    .from('profiles')
    .select('role, is_member')
    .eq('id', user.id)
    .maybeSingle();
  // 被停用的账号即使能登录，也按游客处理，进不了成员页面
  if (!data || data.is_member !== true) return 'guest';
  return data.role || 'user';
}

export async function signOut() {
  await supabase.auth.signOut();
}
