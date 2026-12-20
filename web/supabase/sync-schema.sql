-- Cotisation Fraternité PWA — Hardened Supabase Cloud Sync Schema
-- Idempotent: safe to run multiple times in Supabase SQL Editor.
-- Prerequisite: Enable "Anonymous Sign-Ins" in Supabase Dashboard -> Authentication -> Providers -> Anonymous.

create extension if not exists pgcrypto;

-- 1. Groups table (public ledger state only — NO PIN hashes or salts stored here)
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  invite_code text unique not null,
  group_name text not null,
  super_admin_user_id uuid not null,
  revision integer not null default 1,
  payload jsonb not null,
  updated_by_label text not null default '',
  updated_at timestamptz not null default now()
);

-- Drop legacy PIN columns from public.groups so they can never leak via SELECT or Realtime
alter table public.groups
  drop column if exists super_admin_pin_salt,
  drop column if exists super_admin_pin_hash,
  drop column if exists bureau_admin_pin_salt,
  drop column if exists bureau_admin_pin_hash;

-- 2. Isolated secrets table (RLS enabled with ZERO policies — inaccessible via PostgREST or Realtime)
create table if not exists public.group_secrets (
  group_id uuid primary key references public.groups(id) on delete cascade,
  super_admin_pin_hash text not null,
  bureau_admin_pin_hash text,
  updated_at timestamptz not null default now()
);

alter table public.group_secrets enable row level security;

-- 3. Group devices table + brute-force PIN lockout tracking
create table if not exists public.group_devices (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null,
  member_id text,
  access_level text not null default 'member'
    check (access_level in ('member', 'bureau_admin', 'super_admin')),
  failed_pin_attempts integer not null default 0,
  pin_locked_until timestamptz,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

alter table public.group_devices
  add column if not exists failed_pin_attempts integer not null default 0,
  add column if not exists pin_locked_until timestamptz;

-- 4. Row Level Security for groups and group_devices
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

-- 5. Drop legacy insecure RPC signatures before recreating
drop function if exists public.create_group(text, text, jsonb, text, text, text, text, text);
drop function if exists public.create_group(text, text, jsonb, text, text, text);
drop function if exists public.push_group_payload(uuid, jsonb, text, text, text, text, text);
drop function if exists public.push_group_payload(uuid, jsonb, text, text, text);
drop function if exists public.set_device_access_level(uuid, text, text, text);
drop function if exists public.rotate_invite_code(uuid, text);

-- 6. RPC: create_group (requires 4-12 digit Super Admin PIN, hashes server-side with bcrypt)
create or replace function public.create_group(
  p_invite_code text,
  p_group_name text,
  p_payload jsonb,
  p_super_pin text,
  p_bureau_pin text default null,
  p_updated_by text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_super_pin text := trim(coalesce(p_super_pin, ''));
  v_bureau_pin text := nullif(trim(coalesce(p_bureau_pin, '')), '');
  v_group public.groups;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_code !~ '^[A-Z0-9-]{8,32}$' then
    raise exception 'Invite code must be at least 8 valid characters';
  end if;

  if v_super_pin !~ '^\d{4,12}$' then
    raise exception 'Super Admin PIN must be 4 to 12 digits';
  end if;

  if v_bureau_pin is not null and v_bureau_pin !~ '^\d{4,12}$' then
    raise exception 'Bureau Admin PIN must be 4 to 12 digits';
  end if;

  insert into public.groups (
    invite_code,
    group_name,
    super_admin_user_id,
    revision,
    payload,
    updated_by_label,
    updated_at
  )
  values (
    v_code,
    coalesce(nullif(trim(p_group_name), ''), 'Cotisation Fraternité'),
    v_uid,
    1,
    p_payload,
    coalesce(p_updated_by, ''),
    now()
  )
  returning * into v_group;

  insert into public.group_secrets (
    group_id,
    super_admin_pin_hash,
    bureau_admin_pin_hash,
    updated_at
  )
  values (
    v_group.id,
    crypt(v_super_pin, gen_salt('bf', 10)),
    case
      when v_bureau_pin is not null then crypt(v_bureau_pin, gen_salt('bf', 10))
      else null
    end,
    now()
  );

  insert into public.group_devices (group_id, user_id, member_id, access_level, failed_pin_attempts, pin_locked_until)
  values (v_group.id, v_uid, null, 'super_admin', 0, null)
  on conflict (group_id, user_id) do update
    set access_level = 'super_admin',
        failed_pin_attempts = 0,
        pin_locked_until = null;

  return jsonb_build_object(
    'id', v_group.id,
    'invite_code', v_group.invite_code,
    'group_name', v_group.group_name,
    'revision', v_group.revision,
    'payload', v_group.payload,
    'has_super_pin', true,
    'has_bureau_pin', (v_bureau_pin is not null),
    'updated_by_label', v_group.updated_by_label,
    'updated_at', v_group.updated_at,
    'access_level', 'super_admin'
  );
end;
$$;

-- 7. RPC: join_group_by_code (returns booleans only, never PIN hashes or salts)
create or replace function public.join_group_by_code(
  p_invite_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_group public.groups;
  v_access text;
  v_has_super boolean := false;
  v_has_bureau boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_code = '' then
    raise exception 'Invite code is required';
  end if;

  select * into v_group
  from public.groups
  where invite_code = v_code;

  if not found then
    raise exception 'Group not found for invite code';
  end if;

  insert into public.group_devices (group_id, user_id, member_id, access_level, failed_pin_attempts, pin_locked_until)
  values (v_group.id, v_uid, null, 'member', 0, null)
  on conflict (group_id, user_id) do nothing;

  select access_level into v_access
  from public.group_devices
  where group_id = v_group.id and user_id = v_uid;

  select
    (super_admin_pin_hash is not null),
    (bureau_admin_pin_hash is not null)
  into v_has_super, v_has_bureau
  from public.group_secrets
  where group_id = v_group.id;

  return jsonb_build_object(
    'id', v_group.id,
    'invite_code', v_group.invite_code,
    'group_name', v_group.group_name,
    'revision', v_group.revision,
    'payload', v_group.payload,
    'has_super_pin', coalesce(v_has_super, false),
    'has_bureau_pin', coalesce(v_has_bureau, false),
    'updated_by_label', v_group.updated_by_label,
    'updated_at', v_group.updated_at,
    'access_level', coalesce(v_access, 'member')
  );
end;
$$;

-- 8. RPC: pull_group_latest (returns booleans only, never PIN hashes or salts)
create or replace function public.pull_group_latest(
  p_group_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_group public.groups;
  v_access text;
  v_has_super boolean := false;
  v_has_bureau boolean := false;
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

  select
    (super_admin_pin_hash is not null),
    (bureau_admin_pin_hash is not null)
  into v_has_super, v_has_bureau
  from public.group_secrets
  where group_id = p_group_id;

  return jsonb_build_object(
    'id', v_group.id,
    'invite_code', v_group.invite_code,
    'group_name', v_group.group_name,
    'revision', v_group.revision,
    'payload', v_group.payload,
    'has_super_pin', coalesce(v_has_super, false),
    'has_bureau_pin', coalesce(v_has_bureau, false),
    'updated_by_label', v_group.updated_by_label,
    'updated_at', v_group.updated_at,
    'access_level', v_access
  );
end;
$$;

-- 9. RPC: push_group_payload (Super Admin can optionally rotate PINs server-side)
create or replace function public.push_group_payload(
  p_group_id uuid,
  p_payload jsonb,
  p_updated_by text default '',
  p_new_super_pin text default null,
  p_new_bureau_pin text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_access text;
  v_group public.groups;
  v_super_pin text := nullif(trim(coalesce(p_new_super_pin, '')), '');
  v_bureau_pin text := nullif(trim(coalesce(p_new_bureau_pin, '')), '');
  v_has_super boolean := false;
  v_has_bureau boolean := false;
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
    updated_at = now()
  where id = p_group_id
  returning * into v_group;

  if not found then
    raise exception 'Group not found';
  end if;

  if v_access = 'super_admin' then
    if v_super_pin is not null then
      if v_super_pin !~ '^\d{4,12}$' then
        raise exception 'Super Admin PIN must be 4 to 12 digits';
      end if;
      insert into public.group_secrets (group_id, super_admin_pin_hash, bureau_admin_pin_hash, updated_at)
      values (p_group_id, crypt(v_super_pin, gen_salt('bf', 10)), null, now())
      on conflict (group_id) do update
        set super_admin_pin_hash = crypt(v_super_pin, gen_salt('bf', 10)),
            updated_at = now();
    end if;

    if v_bureau_pin is not null then
      if v_bureau_pin !~ '^\d{4,12}$' then
        raise exception 'Bureau Admin PIN must be 4 to 12 digits';
      end if;
      update public.group_secrets
      set bureau_admin_pin_hash = crypt(v_bureau_pin, gen_salt('bf', 10)),
          updated_at = now()
      where group_id = p_group_id;
    end if;
  end if;

  select
    (super_admin_pin_hash is not null),
    (bureau_admin_pin_hash is not null)
  into v_has_super, v_has_bureau
  from public.group_secrets
  where group_id = p_group_id;

  return jsonb_build_object(
    'id', v_group.id,
    'revision', v_group.revision,
    'updated_at', v_group.updated_at,
    'has_super_pin', coalesce(v_has_super, false),
    'has_bureau_pin', coalesce(v_has_bureau, false)
  );
end;
$$;

-- 10. RPC: set_device_access_level (fail-closed bcrypt verification, eligibility check, persistent 5-attempt lockout)
create or replace function public.set_device_access_level(
  p_group_id uuid,
  p_access_level text,
  p_member_id text default null,
  p_pin text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_group public.groups;
  v_device public.group_devices;
  v_secret public.group_secrets;
  v_pin text := nullif(trim(coalesce(p_pin, '')), '');
  v_member_id text := nullif(trim(coalesce(p_member_id, '')), '');
  v_is_eligible boolean := false;
  v_attempts integer := 0;
  v_locked_until timestamptz := null;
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

  select * into v_device
  from public.group_devices
  where group_id = p_group_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'Device is not a member of this group';
  end if;

  -- Downgrade to member is always permitted
  if p_access_level = 'member' then
    update public.group_devices
    set
      access_level = 'member',
      member_id = v_member_id,
      failed_pin_attempts = 0,
      pin_locked_until = null
    where group_id = p_group_id and user_id = v_uid;

    return jsonb_build_object(
      'ok', true,
      'group_id', p_group_id,
      'access_level', 'member',
      'member_id', v_member_id
    );
  end if;

  -- Enforce persistent lockout before checking PIN
  if v_device.pin_locked_until is not null and v_device.pin_locked_until > now() then
    return jsonb_build_object(
      'ok', false,
      'reason', 'locked',
      'locked_until', v_device.pin_locked_until,
      'attempts_remaining', 0
    );
  end if;

  select * into v_secret
  from public.group_secrets
  where group_id = p_group_id;

  if p_access_level = 'super_admin' then
    if not found or v_secret.super_admin_pin_hash is null then
      return jsonb_build_object(
        'ok', false,
        'reason', 'pin_not_configured'
      );
    end if;

    if v_pin is null or crypt(v_pin, v_secret.super_admin_pin_hash) <> v_secret.super_admin_pin_hash then
      v_attempts := coalesce(v_device.failed_pin_attempts, 0) + 1;
      if v_attempts >= 5 then
        v_locked_until := now() + interval '5 minutes';
      end if;

      update public.group_devices
      set
        failed_pin_attempts = case when v_attempts >= 5 then 0 else v_attempts end,
        pin_locked_until = v_locked_until
      where group_id = p_group_id and user_id = v_uid;

      return jsonb_build_object(
        'ok', false,
        'reason', case when v_locked_until is not null then 'locked' else 'invalid_pin' end,
        'locked_until', v_locked_until,
        'attempts_remaining', greatest(0, 5 - v_attempts)
      );
    end if;

  elsif p_access_level = 'bureau_admin' then
    if v_member_id is null then
      return jsonb_build_object(
        'ok', false,
        'reason', 'not_eligible'
      );
    end if;

    -- Server-side check: selected member must be active and hold an eligible admin role
    select exists (
      select 1
      from jsonb_array_elements(coalesce(v_group.payload->'data'->'members', '[]'::jsonb)) as elem
      where elem->>'id' = v_member_id
        and coalesce((elem->>'isActive')::boolean, false) = true
        and elem->>'role' in (
          select jsonb_array_elements_text(
            coalesce(v_group.payload->'data'->'settings'->'eligibleAdminRoles', '[]'::jsonb)
          )
        )
    ) into v_is_eligible;

    if not v_is_eligible then
      return jsonb_build_object(
        'ok', false,
        'reason', 'not_eligible'
      );
    end if;

    if not found or v_secret.bureau_admin_pin_hash is null then
      return jsonb_build_object(
        'ok', false,
        'reason', 'pin_not_configured'
      );
    end if;

    if v_pin is null or crypt(v_pin, v_secret.bureau_admin_pin_hash) <> v_secret.bureau_admin_pin_hash then
      v_attempts := coalesce(v_device.failed_pin_attempts, 0) + 1;
      if v_attempts >= 5 then
        v_locked_until := now() + interval '5 minutes';
      end if;

      update public.group_devices
      set
        failed_pin_attempts = case when v_attempts >= 5 then 0 else v_attempts end,
        pin_locked_until = v_locked_until
      where group_id = p_group_id and user_id = v_uid;

      return jsonb_build_object(
        'ok', false,
        'reason', case when v_locked_until is not null then 'locked' else 'invalid_pin' end,
        'locked_until', v_locked_until,
        'attempts_remaining', greatest(0, 5 - v_attempts)
      );
    end if;
  end if;

  update public.group_devices
  set
    access_level = p_access_level,
    member_id = v_member_id,
    failed_pin_attempts = 0,
    pin_locked_until = null
  where group_id = p_group_id and user_id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'group_id', p_group_id,
    'access_level', p_access_level,
    'member_id', v_member_id
  );
end;
$$;

-- 11. RPC: rotate_invite_code (Super Admin only)
create or replace function public.rotate_invite_code(
  p_group_id uuid,
  p_new_invite_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_access text;
  v_code text := upper(trim(coalesce(p_new_invite_code, '')));
  v_group public.groups;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select access_level into v_access
  from public.group_devices
  where group_id = p_group_id and user_id = v_uid;

  if not found or v_access <> 'super_admin' then
    raise exception 'Super Admin access required to rotate invite code';
  end if;

  if v_code !~ '^[A-Z0-9-]{8,32}$' then
    raise exception 'Invite code must be at least 8 valid characters';
  end if;

  update public.groups
  set
    invite_code = v_code,
    revision = revision + 1,
    updated_at = now()
  where id = p_group_id
  returning * into v_group;

  if not found then
    raise exception 'Group not found';
  end if;

  return jsonb_build_object(
    'id', v_group.id,
    'invite_code', v_group.invite_code,
    'revision', v_group.revision,
    'updated_at', v_group.updated_at
  );
end;
$$;

-- 12. Enable Supabase Realtime on public.groups (idempotent)
do $$
begin
  alter publication supabase_realtime add table public.groups;
exception
  when duplicate_object then null;
end $$;
