// Run with @electric-sql/pglite installed in a disposable directory.
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated;
  create table public.devices(id uuid primary key, license_id uuid);
  insert into public.devices values
    ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011'),
    ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000011'),
    ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000012');
  create function public.device_sync(p_id uuid,p_secret text,p_version text,p_minutes integer,p_last_msg bigint)
    returns jsonb language sql as $$select jsonb_build_object('license',jsonb_build_object('state', case when p_secret='fixture' then 'active' else 'none' end))$$;
`);
const sql = await readFile('supabase/viewer-backup.sql','utf8');
await db.exec(sql);
await db.exec(sql);
await db.exec('set role anon');
const sync = async (n,viewer,payload=null,secret='fixture') =>
  (await db.query('select public.sobhy_viewer_backup($1,$2,$3,$4,$5) value',
    ['00000000-0000-0000-0000-00000000000'+n, secret, '2.9.0', viewer, payload])).rows[0].value;
await sync(1,0,'{"channels":[42]}');
assert.deepEqual(await sync(2,0),{channels:[42]});
assert.equal(await sync(1,1),null);
assert.equal(await sync(3,0),null);
await assert.rejects(sync(1,0,null,'inactive'), /inactive/);
await db.close();
console.log('PASS backup, same-license restore, viewer and license isolation');
