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
    .select('role')
    .eq('id', user.id)
    .maybeSingle();
  return data?.role || 'user';
}

export async function signOut() {
  await supabase.auth.signOut();
}
