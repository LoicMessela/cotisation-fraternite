-- Read-only. Run as the migration owner; an exception is a failed check.
begin read only;
set local search_path = pg_catalog, pg_temp;
do $verify$
declare
  archive oid := to_regnamespace('cotisation_archive');
  owner_id oid := current_user::regrole;
begin
  if not exists (
    select from pg_namespace where oid = archive and nspowner = owner_id
      and obj_description(oid, 'pg_namespace') = 'Cotisation Fraternité: offline quarantine v1'
  ) then
    raise exception 'Missing or unexpected archive';
  end if;
  if to_regclass('public.groups') is not null or to_regclass('public.group_devices') is not null
    or exists (select from pg_proc where pronamespace = 'public'::regnamespace
      and proname in ('create_group','join_group_by_code','pull_group_latest',
                      'push_group_payload','set_device_access_level')) then
    raise exception 'Legacy public API still present';
  end if;
  if exists (select from pg_publication_tables where schemaname = 'cotisation_archive')
    or exists (
      select from pg_roles where rolname in ('anon','authenticated','service_role','authenticator')
        and (has_schema_privilege(oid, archive, 'USAGE,CREATE') or pg_has_role(oid, owner_id, 'MEMBER'))
    ) then
    raise exception 'Archive is reachable through a publication or privileged API role';
  end if;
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
  if exists (
    select from pg_class c where c.relnamespace = archive and c.relkind = 'r'
      and (c.relowner <> owner_id or not c.relrowsecurity or not c.relforcerowsecurity
        or not exists (
          select from pg_policy where polrelid = c.oid and polname = 'cotisation_offline'
            and not polpermissive and polcmd = '*' and polroles = array[0::oid]
            and pg_get_expr(polqual, polrelid) = 'false'
            and pg_get_expr(polwithcheck, polrelid) = 'false'
        ))
  ) or exists (
    select from pg_proc where pronamespace = archive and (prosecdef or proowner <> owner_id)
  ) then
    raise exception 'Missing forced deny policy or unexpected privileged object';
  end if;
end
$verify$;
select 'PASS: offline quarantine' as status,
  (select count(*) from pg_class where relnamespace = 'cotisation_archive'::regnamespace
    and relkind = 'r') as archived_tables,
  (select count(*) from pg_proc where pronamespace = 'cotisation_archive'::regnamespace)
    as archived_routines;
commit;
