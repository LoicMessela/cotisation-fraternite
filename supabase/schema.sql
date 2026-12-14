-- Cotisation Fraternité — Supabase Cloud Sync Schema
-- Idempotent: safe to run multiple times in Supabase SQL Editor.
-- Prerequisite: Enable "Anonymous Sign-Ins" in Supabase Dashboard -> Authentication -> Providers -> Anonymous.

create extension if not exists pgcrypto;

-- 1. Groups table (stores encrypted/salted PIN hashes + canonical JSON snapshot + revision)
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  invite_code text unique not null,
  group_name text not null,
  super_admin_user_id uuid not null,
  super_admin_pin_salt text,
  super_admin_pin_hash text,
  bureau_admin_pin_salt text,
  bureau_admin_pin_hash text,
  revision integer not null default 1,
  payload jsonb not null,
  updated_by_label text not null default '',
  updated_at timestamptz not null default now()
);

-- 2. Group devices table (tracks joined anonymous device sessions and their access level)
create table if not exists public.group_devices (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null,
  member_id text,
  access_level text not null default 'member'
    check (access_level in ('member', 'bureau_admin', 'super_admin')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- 3. Row Level Security
alter table public.groups enable row level security;
alter table public.group_devices enable row level security;

drop policy if exists "group_devices_select_own" on public.group_devices;
create policy "group_devices_select_own"
  on public.group_devices
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "groups_select_joined" on public.groups;
create policy "groups_select_joined"
  on public.groups
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.group_devices gd
      where gd.group_id = groups.id
        and gd.user_id = auth.uid()
    )
  );

-- 4. RPC: create_group
create or replace function public.create_group(
  p_invite_code text,
  p_group_name text,
  p_payload jsonb,
  p_super_salt text default null,
  p_super_hash text default null,
  p_bureau_salt text default null,
  p_bureau_hash text default null,
  p_updated_by text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(p_invite_code));
  v_group public.groups;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_code = '' then
    raise exception 'Invite code is required';
  end if;

  insert into public.groups (
    invite_code,
    group_name,
    super_admin_user_id,
    super_admin_pin_salt,
    super_admin_pin_hash,
    bureau_admin_pin_salt,
    bureau_admin_pin_hash,
    revision,
    payload,
    updated_by_label,
    updated_at
  )
  values (
    v_code,
    coalesce(nullif(trim(p_group_name), ''), 'Cotisation Fraternité'),
    v_uid,
    p_super_salt,
    p_super_hash,
    p_bureau_salt,
    p_bureau_hash,
    1,
    p_payload,
    coalesce(p_updated_by, ''),
    now()
  )
  returning * into v_group;

  insert into public.group_devices (group_id, user_id, member_id, access_level)
  values (v_group.id, v_uid, null, 'super_admin')
  on conflict (group_id, user_id) do update
    set access_level = 'super_admin';

  return jsonb_build_object(
    'id', v_group.id,
    'invite_code', v_group.invite_code,
    'group_name', v_group.group_name,
    'revision', v_group.revision,
    'payload', v_group.payload,
    'super_admin_pin_salt', v_group.super_admin_pin_salt,
    'super_admin_pin_hash', v_group.super_admin_pin_hash,
    'bureau_admin_pin_salt', v_group.bureau_admin_pin_salt,
    'bureau_admin_pin_hash', v_group.bureau_admin_pin_hash,
    'updated_by_label', v_group.updated_by_label,
    'updated_at', v_group.updated_at,
    'access_level', 'super_admin'
  );
end;
$$;

-- 5. RPC: join_group_by_code
create or replace function public.join_group_by_code(
  p_invite_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(p_invite_code));
  v_group public.groups;
  v_access text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_group
  from public.groups
  where invite_code = v_code;

  if not found then
    raise exception 'Group not found for invite code';
  end if;

  insert into public.group_devices (group_id, user_id, member_id, access_level)
  values (v_group.id, v_uid, null, 'member')
  on conflict (group_id, user_id) do nothing;

  select access_level into v_access
  from public.group_devices
  where group_id = v_group.id and user_id = v_uid;

  return jsonb_build_object(
    'id', v_group.id,
    'invite_code', v_group.invite_code,
    'group_name', v_group.group_name,
    'revision', v_group.revision,
    'payload', v_group.payload,
    'super_admin_pin_salt', v_group.super_admin_pin_salt,
    'super_admin_pin_hash', v_group.super_admin_pin_hash,
    'bureau_admin_pin_salt', v_group.bureau_admin_pin_salt,
    'bureau_admin_pin_hash', v_group.bureau_admin_pin_hash,
    'updated_by_label', v_group.updated_by_label,
    'updated_at', v_group.updated_at,
    'access_level', coalesce(v_access, 'member')
  );
end;
$$;

-- 6. RPC: pull_group_latest
create or replace function public.pull_group_latest(
  p_group_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_group public.groups;
  v_access text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select access_level into v_access
  from public.group_devices
  where group_id = p_group_id and user_id = v_uid;

  if not found then
    raise exception 'Device is not a member of this group';
  end if;

  select * into v_group
  from public.groups
  where id = p_group_id;

  if not found then
    raise exception 'Group not found';
  end if;

  return jsonb_build_object(
    'id', v_group.id,
    'invite_code', v_group.invite_code,
    'group_name', v_group.group_name,
    'revision', v_group.revision,
    'payload', v_group.payload,
    'super_admin_pin_salt', v_group.super_admin_pin_salt,
    'super_admin_pin_hash', v_group.super_admin_pin_hash,
    'bureau_admin_pin_salt', v_group.bureau_admin_pin_salt,
    'bureau_admin_pin_hash', v_group.bureau_admin_pin_hash,
    'updated_by_label', v_group.updated_by_label,
    'updated_at', v_group.updated_at,
    'access_level', v_access
  );
end;
$$;

-- 7. RPC: push_group_payload
create or replace function public.push_group_payload(
  p_group_id uuid,
  p_payload jsonb,
  p_updated_by text default '',
  p_super_salt text default null,
  p_super_hash text default null,
  p_bureau_salt text default null,
  p_bureau_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_access text;
  v_group public.groups;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select access_level into v_access
  from public.group_devices
  where group_id = p_group_id and user_id = v_uid;

  if not found or v_access not in ('bureau_admin', 'super_admin') then
    raise exception 'Admin access required to push updates';
  end if;

  update public.groups
  set
    payload = p_payload,
    group_name = coalesce(nullif(p_payload->'data'->'settings'->>'groupName', ''), group_name),
    revision = revision + 1,
    updated_by_label = coalesce(p_updated_by, ''),
    updated_at = now(),
    super_admin_pin_salt = case
      when v_access = 'super_admin' and p_super_salt is not null then p_super_salt
      else super_admin_pin_salt
    end,
    super_admin_pin_hash = case
      when v_access = 'super_admin' and p_super_hash is not null then p_super_hash
      else super_admin_pin_hash
    end,
    bureau_admin_pin_salt = case
      when v_access = 'super_admin' and p_bureau_salt is not null then p_bureau_salt
      else bureau_admin_pin_salt
    end,
    bureau_admin_pin_hash = case
      when v_access = 'super_admin' and p_bureau_hash is not null then p_bureau_hash
      else bureau_admin_pin_hash
    end
  where id = p_group_id
  returning * into v_group;

  return jsonb_build_object(
    'id', v_group.id,
    'revision', v_group.revision,
    'updated_at', v_group.updated_at
  );
end;
$$;

-- 8. RPC: set_device_access_level
create or replace function public.set_device_access_level(
  p_group_id uuid,
  p_access_level text,
  p_member_id text default null,
  p_pin_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_group public.groups;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_access_level not in ('member', 'bureau_admin', 'super_admin') then
    raise exception 'Invalid access level';
  end if;

  select * into v_group
  from public.groups
  where id = p_group_id;

  if not found then
    raise exception 'Group not found';
  end if;

  if not exists (
    select 1 from public.group_devices
    where group_id = p_group_id and user_id = v_uid
  ) then
    raise exception 'Device is not a member of this group';
  end if;

  if p_access_level = 'super_admin' then
    if v_group.super_admin_pin_hash is not null and v_group.super_admin_pin_hash <> coalesce(p_pin_hash, '') then
      if v_group.super_admin_user_id <> v_uid then
        raise exception 'Invalid Super Admin PIN verification';
      end if;
    end if;
  elsif p_access_level = 'bureau_admin' then
    if v_group.bureau_admin_pin_hash is not null and v_group.bureau_admin_pin_hash <> coalesce(p_pin_hash, '') then
      raise exception 'Invalid Bureau Admin PIN verification';
    end if;
  end if;

  update public.group_devices
  set
    access_level = p_access_level,
    member_id = p_member_id
  where group_id = p_group_id and user_id = v_uid;

  return jsonb_build_object(
    'group_id', p_group_id,
    'access_level', p_access_level,
    'member_id', p_member_id
  );
end;
$$;

-- 9. Enable Supabase Realtime on public.groups (idempotent)
do $$
begin
  alter publication supabase_realtime add table public.groups;
exception
  when duplicate_object then null;
end $$;
