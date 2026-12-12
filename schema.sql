-- sic-web 数据库结构（Supabase / Postgres）
-- 四级权限：super_admin > admin > user > guest
-- guest 不登录，不占数据库行；这里存的是登录后账号的 role

create type public.user_role as enum ('super_admin', 'admin', 'user');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role public.user_role not null default 'user',
  is_member boolean not null default true,
  created_at timestamptz not null default now()
);

-- 新用户（管理员手动添加）时自动建 profile，默认 user
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 权限判断函数（security definer 绕过 RLS，避免策略里查同一张表造成递归）
create or replace function public.is_member()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_member = true
  );
$$;

create or replace function public.has_role(r public.user_role)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = r and is_member = true
  );
$$;

-- 取自己的角色（供 with check 比较，防止用户把自己改成管理员）
create or replace function public.get_my_role()
returns public.user_role
language sql
stable
security definer set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

-- RLS
alter table public.profiles enable row level security;

-- 成员资料全员可读（聊天要显示成员名字）；敏感字段不放在这张表
create policy "profiles_select_all"
  on public.profiles for select
  using (true);

create policy "profiles_insert_self"
  on public.profiles for insert
  with check (id = auth.uid());

-- 普通用户只能改自己的 display_name，不能改 role
create policy "profiles_update_self_limited"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid() and role = public.get_my_role());

-- 管理员可改他人为 user/admin；只有最高管理员能设为 super_admin
create policy "profiles_update_admin"
  on public.profiles for update
  using (public.has_role('admin') or public.has_role('super_admin'))
  with check (
    public.has_role('super_admin')
    or (public.has_role('admin') and role in ('user', 'admin'))
  );

create policy "profiles_delete_super_admin"
  on public.profiles for delete
  using (public.has_role('super_admin'));

-- 表级授权：RLS 只管"哪些行能看"，还必须授予登录角色"能不能访问这张表"
-- 少了这段，登录用户读 profiles 会被 42501 permission denied
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant execute on function public.is_member() to authenticated;
grant execute on function public.has_role(public.user_role) to authenticated;
grant execute on function public.get_my_role() to authenticated;

-- ============================================================
-- 资料库：文件本体存 R2（后续接入），这里存元数据
-- ============================================================
create type public.resource_visibility as enum ('public', 'internal');

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  r2_key text not null unique,
  size_bytes bigint not null default 0,
  visibility public.resource_visibility not null default 'internal',
  owner uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.resources enable row level security;

-- 公开行全员可读（含未登录），internal 行仅成员可读
create policy "resources_select_public_or_member"
  on public.resources for select
  using (visibility = 'public' or public.is_member());

-- 写入仅成员，且 owner 必须是自己
create policy "resources_insert_member"
  on public.resources for insert
  with check (public.is_member() and owner = auth.uid());

create policy "resources_delete_owner_or_admin"
  on public.resources for delete
  using (owner = auth.uid() or public.has_role('admin') or public.has_role('super_admin'));

-- 表级授权：anon 也要能读（RLS 会限制只读 public 行）
grant usage on schema public to anon;
grant select on public.resources to anon;
grant select, insert, delete on public.resources to authenticated;

-- ============================================================
-- 聊天：消息表 + Realtime
-- ============================================================
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  room text not null default 'lab-lobby',
  author uuid not null references auth.users(id) on delete cascade,
  body text not null check (length(body) > 0 and length(body) <= 2000),
  created_at timestamptz not null default now()
);

alter table public.messages enable row level security;

create policy "messages_select_member"
  on public.messages for select
  using (public.is_member());

create policy "messages_insert_member"
  on public.messages for insert
  with check (public.is_member() and author = auth.uid());

grant select, insert on public.messages to authenticated;

-- 加入 Realtime 发布，前端才能订阅 INSERT 事件
alter publication supabase_realtime add table public.messages;

-- ============================================================
-- 文件本体：Supabase Storage 私有桶（替代不可达的 Cloudflare R2 / workers.dev）
-- 桶 sic-web-files：只有登录成员能传/下；下载走 createSignedUrl（60s 有效）。
-- ============================================================
insert into storage.buckets (id, name, public)
values ('sic-web-files', 'sic-web-files', false)
on conflict (id) do update set public = false;

-- 成员可上传（路径前缀不限，who 由 owner 列 + RLS 约束）
create policy "storage_member_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'sic-web-files' and public.is_member());

-- 成员可读（下载签名 URL 需要 select 权限）
create policy "storage_member_select"
  on storage.objects for select to authenticated
  using (bucket_id = 'sic-web-files' and public.is_member());

-- 删除策略暂不加：新版 storage.objects.owner 列类型因项目而异，避免执行报错。
-- 需要删除功能时再按本项目的实际列类型补 policy。

