// Isolated, in-memory PostgreSQL only. No Supabase credentials, URLs or real data.
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');

const sql = name => readFileSync(join(__dirname, '..', name), 'utf8');
const migrate = sql('schema.sql');
const verify = sql('verify-quarantine.sql');

async function run(db) {
  async function check(tables, routines) {
    const results = await db.exec(verify);
    const [row] = results.at(-2).rows;
    assert.equal(Number(row.archived_tables), tables);
    assert.equal(Number(row.archived_routines), routines);
  }
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create role authenticator;
    alter default privileges grant usage on schemas to authenticated;
  `);
  for (let i = 0; i < 2; i++) {
    await db.exec(migrate);
    await check(0, 0);
  }
  console.log('PASS clean install and rerun');

  // Minimal shape fixture; RPCs are inert, never executed.
  await db.exec(`
    create table public.groups (
      id uuid primary key default gen_random_uuid(), invite_code text,
      group_name text, super_admin_user_id uuid, super_admin_pin_salt text,
      super_admin_pin_hash text, bureau_admin_pin_salt text, bureau_admin_pin_hash text,
      revision integer, payload jsonb, updated_by_label text, updated_at timestamptz
    );
    create table public.group_devices (
      group_id uuid references public.groups(id), user_id uuid,
      member_id text, access_level text, joined_at timestamptz
    );
    insert into public.groups (group_name, payload) values ('fixture', '{}');
    insert into public.group_devices (group_id, user_id)
      select id, gen_random_uuid() from public.groups;
    create publication supabase_realtime for table public.groups;
    grant all on all tables in schema public to authenticated, service_role;
    grant select(payload) on public.groups to anon;
    create policy groups_select_joined on public.groups for select to authenticated using (true);
  `);
  for (const signature of [
    'create_group(text,text,jsonb,text,text,text,text,text)',
    'join_group_by_code(text)', 'pull_group_latest(uuid)',
    'push_group_payload(uuid,jsonb,text,text,text,text,text)',
    'set_device_access_level(uuid,text,text,text)',
  ]) {
    await db.exec(`create function public.${signature}
      returns jsonb language sql security definer as $$select null::jsonb$$;
      grant execute on function public.${signature} to authenticated, service_role;`);
  }
  const fixture = async schema => (await db.query(`
    select g.*, d.* from ${schema}.groups g join ${schema}.group_devices d on d.group_id = g.id
  `)).rows;
  const before = await fixture('public');
  assert.equal(before.length, 1);
  // A second publication is outside this migration's ownership. No partial move.
  await db.exec('create publication fixture_other for table public.group_devices;');
  await assert.rejects(db.exec(migrate), /publication or privileged API role/);
  await db.exec('rollback');
  assert.deepEqual(await fixture('public'), before);
  await db.exec('drop publication fixture_other');
  console.log('PASS unknown publication aborts entire transaction');
  for (let i = 0; i < 2; i++) {
    await db.exec(migrate);
    await check(2, 5);
    assert.deepEqual(await fixture('cotisation_archive'), before);
  }
  console.log('PASS legacy quarantine, row preservation, grants, forced RLS, RPCs and rerun');

  await db.exec('create table public.groups (id int);');
  await assert.rejects(db.exec(migrate), /Unexpected table/);
  await db.exec('rollback');
  await assert.rejects(db.exec(verify), /Legacy public API/);
  await db.exec('rollback');
  console.log('PASS unrelated table rejected; public schema drift detected');
}

const db = new PGlite();
run(db).finally(() => db.close()).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
