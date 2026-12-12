import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(url, anonKey);

export async function getSession() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export async function getProfile(session) {
  if (!session) return null;
  const { data } = await supabase
    .from('profiles')
    .select('id, display_name, role, is_member')
    .eq('id', session.user.id)
    .maybeSingle();
  return data;
}
