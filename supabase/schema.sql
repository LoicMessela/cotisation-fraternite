-- Cotisation Fraternité / offline release. MANUAL, dedicated project only.
-- Read docs/cloud-security.md first. This retires the legacy API, not user data.
-- On a clean DB only an empty, inaccessible archive schema is created.
begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';

do $quarantine$
declare
  archive oid;
  obj record;
  grantee_name text;
  relation regclass;
  columns_expected text[];
  routine regprocedure;
  owner_id oid := current_user::regrole;
begin
  archive := to_regnamespace('cotisation_archive');
  if archive is null then
    create schema cotisation_archive;
    comment on schema cotisation_archive is 'Cotisation Fraternité: offline quarantine v1';
    archive := 'cotisation_archive'::regnamespace;
  elsif not exists (
    select from pg_namespace where oid = archive and nspowner = owner_id
      and obj_description(oid, 'pg_namespace') = 'Cotisation Fraternité: offline quarantine v1'
  ) then
    raise exception 'Unexpected archive or owner; no changes made';
  end if;

  -- Include grants from site-specific defaults, not just standard API roles.
  revoke all on schema cotisation_archive from public;
  for grantee_name in
    select distinct pg_get_userbyid(a.grantee)
    from pg_namespace n cross join lateral aclexplode(n.nspacl) a
    where n.oid = archive and a.grantee not in (0, n.nspowner)
  loop
    execute format('revoke all on schema cotisation_archive from %I', grantee_name);
  end loop;

  for obj in
    select c.oid, c.relname, c.relkind, c.relowner, c.relnamespace
    from pg_class c
    where c.relnamespace in ('public'::regnamespace, archive)
      and c.relname in ('groups', 'group_devices')
    order by c.relname
  loop
    columns_expected := case obj.relname
      when 'groups' then array['id','invite_code','group_name','super_admin_user_id',
        'super_admin_pin_salt','super_admin_pin_hash','bureau_admin_pin_salt',
        'bureau_admin_pin_hash','revision','payload','updated_by_label','updated_at']
      else array['group_id','user_id','member_id','access_level','joined_at'] end;
    if obj.relkind <> 'r' or obj.relowner <> owner_id or not (
      columns_expected <@ array(select attname::text from pg_attribute
        where attrelid = obj.oid and attnum > 0 and not attisdropped)
    ) or exists (select from pg_inherits where obj.oid in (inhrelid, inhparent)) then
      raise exception 'Unexpected table or owner: %; review required', obj.relname;
    end if;
    relation := obj.oid;
    execute format('lock table %s in access exclusive mode', relation);
    if exists (
      select from pg_publication_rel r join pg_publication p on p.oid = r.prpubid
      where r.prrelid = obj.oid and p.pubname = 'supabase_realtime'
    ) then
      execute format('alter publication supabase_realtime drop table only %s', relation);
    end if;
    if obj.relnamespace <> archive then
      execute format('alter table %s set schema cotisation_archive', relation);
    end if;

    -- The regclass keeps its OID after SET SCHEMA. Keep original policies for
    -- recovery, but AND a deny-all rule with every permissive policy.
    execute format('alter table %s enable row level security', relation);
    execute format('alter table %s force row level security', relation);
    execute format('drop policy if exists cotisation_offline on %s', relation);
    execute format('create policy cotisation_offline on %s as restrictive
      for all to public using (false) with check (false)', relation);
    execute format('revoke all on table %s from public', relation);
    for grantee_name in
      select distinct pg_get_userbyid(a.grantee)
      from (
        select relacl acl from pg_class where oid = obj.oid
        union all
        select attacl from pg_attribute where attrelid = obj.oid
      ) permissions cross join lateral aclexplode(permissions.acl) a
      where a.grantee not in (0, owner_id)
    loop
      -- A table-level REVOKE also covers corresponding column privileges.
      execute format('revoke all on table %s from %I', relation, grantee_name);
    end loop;
  end loop;

  -- Only known signatures from the legacy schema. Fail on unreviewed overloads.
  for obj in
    select p.oid, p.pronamespace, p.proowner, p.prokind, p.prorettype,
      p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as signature
    from pg_proc p
    where p.pronamespace in ('public'::regnamespace, archive)
      and p.proname in ('create_group','join_group_by_code','pull_group_latest',
                        'push_group_payload','set_device_access_level')
  loop
    if obj.proowner <> owner_id or obj.prokind <> 'f' or obj.prorettype <> 'jsonb'::regtype
      or obj.signature not in (
        'create_group(text, text, jsonb, text, text, text, text, text)',
        'join_group_by_code(text)', 'pull_group_latest(uuid)',
        'push_group_payload(uuid, jsonb, text, text, text, text, text)',
        'set_device_access_level(uuid, text, text, text)'
      ) then
      raise exception 'Unexpected routine or owner: %; review required', obj.signature;
    end if;
    routine := obj.oid;
    if obj.pronamespace <> archive then
      execute format('alter function %s set schema cotisation_archive', routine);
    end if;
    execute format('alter function %s security invoker', routine);
    execute format('alter function %s set search_path = pg_catalog, pg_temp', routine);
    execute format('revoke all on function %s from public', routine);
    for grantee_name in
      select distinct pg_get_userbyid(a.grantee)
      from pg_proc p cross join lateral aclexplode(p.proacl) a
      where p.oid = obj.oid and a.grantee not in (0, owner_id)
    loop
      execute format('revoke all on function %s from %I', routine, grantee_name);
    end loop;
  end loop;

  -- If any grant could not be revoked by this owner, abort before commit.
  if exists (
    select from (
      select coalesce(nspacl, acldefault('n', nspowner)) as acl from pg_namespace where oid = archive
      union all
      select coalesce(relacl, acldefault('r', relowner)) from pg_class where relnamespace = archive
      union all
      select attacl from pg_attribute join pg_class on attrelid = pg_class.oid where relnamespace = archive
      union all
      select coalesce(proacl, acldefault('f', proowner)) from pg_proc where pronamespace = archive
    ) permissions cross join lateral aclexplode(permissions.acl) a
    where a.grantee <> owner_id
  ) then
    raise exception 'Non-owner grant detected in archive';
  end if;

  -- Never silently accept a publication or privileged API role that bypasses
  -- the archive boundary. Do not edit unrelated publications or role settings.
  if exists (select from pg_publication_tables where schemaname = 'cotisation_archive')
    or exists (
      select from pg_roles where rolname in ('anon','authenticated','service_role','authenticator')
        and (has_schema_privilege(oid, archive, 'USAGE,CREATE') or pg_has_role(oid, owner_id, 'MEMBER'))
    ) then
    raise exception 'Archive is reachable through a publication or privileged API role';
  end if;
end
$quarantine$;
notify pgrst, 'reload schema';
commit;
