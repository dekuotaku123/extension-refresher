// The real watcher and the real sw.js, with an imitation of the chrome API. node tests/test.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import vm from 'node:vm'; import http from 'node:http';
const ROOT = path.resolve(import.meta.dirname, '..'), PORT = 8399, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'refresher-')), sleep = ms => new Promise(r => setTimeout(r, ms));
const put = (n, f, t) => { fs.mkdirSync(path.join(dir, n), { recursive: true }); fs.writeFileSync(path.join(dir, n, f), t); };
for (const [d, name] of [['a', 'Alpha'], ['b', 'Beta'], ['s', 'ShieldHero'], ['w', 'Store'], ['o', 'Off']]) { put(d, 'manifest.json', JSON.stringify({ manifest_version: 3, name, version: '1' })); put(d, 'x.js', '1'); }
const w = spawn(process.execPath, [path.join(ROOT, 'watcher/watch.mjs'), dir], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => w.stdout.once('data', r));
const ext = [['a', 'Alpha', 'development', true], ['b', 'Beta', 'development', false], ['s', 'ShieldHero', 'development', true], ['w', 'Store', 'normal', true], ['o', 'Off', 'development', false], ['me', 'Extension Refresher', 'development', true]].map(([id, name, installType, enabled]) => ({ id, name, installType, enabled, type: 'extension', version: '1' }));
const calls = [], area = d => ({ d, async get(k) { return structuredClone(Object.fromEntries([k].flat().filter(x => x in d).map(x => [x, d[x]]))); }, async set(o) { Object.assign(d, structuredClone(o)); }, async remove(k) { delete d[k]; } });
let hear, badge = ''; const ev = { addListener() {} };
const chrome = { runtime: { id: 'me', onStartup: ev, onInstalled: ev, onMessage: { addListener: f => { hear = f; } } }, alarms: { create() {}, onAlarm: ev }, commands: { onCommand: ev }, action: { async setBadgeText({ text }) { badge = text; } },
  storage: { local: area({ pending: 'b' }), session: area({}) }, management: { async getAll() { return structuredClone(ext); }, async get(id) { return structuredClone(ext.find(e => e.id === id)); }, async setEnabled(id, on) { calls.push(`${id}:${on}`); ext.find(e => e.id === id).enabled = on; } } };
const ask = m => new Promise(r => hear(m, { id: 'me' }, r));
try {
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'extension/sw.js'), 'utf8').replace(':8377', `:${PORT}`).replace('EVERY = 2000', 'EVERY = 200'), { chrome, fetch, AbortSignal, setTimeout, console, structuredClone });
  await sleep(1000); assert.deepEqual(calls.splice(0), ['b:true']); // left off by a crash: healed, and nothing else without a change
  put('a', 'x.js', '22'); put('s', 'x.js', '22'); put('w', 'x.js', '22'); put('o', 'x.js', '22'); await sleep(1500);
  assert.deepEqual(calls.splice(0), ['a:false', 'a:true']); assert.equal(badge, ''); // not the blocker, not the store one, not the one that is off
  put('a', 'new.js', '1'); await sleep(1500); assert.deepEqual(calls.splice(0), ['a:false', 'a:true']);
  put('b', 'manifest.json', '{"manifest_version":3,"name":"Beta","version":"2"}'); await sleep(1500); assert.deepEqual(calls.splice(0), ['b:false', 'b:true']); assert.equal(badge, '!');
  assert.equal((await ask({ op: 'all' })).count, 2); assert.deepEqual(calls.splice(0), ['a:false', 'a:true', 'b:false', 'b:true']);
  await ask({ op: 'choose', id: 'a', on: false }); put('a', 'x.js', '333'); await sleep(1500); assert.deepEqual(calls.splice(0), []);
  const l = await ask({ op: 'list' }); assert.equal(l.online, true); assert.deepEqual(Array.from(l.list, e => e.id), ['a', 'b', 's', 'o']);
  const code = await new Promise(r => http.get({ host: '127.0.0.1', port: PORT, path: '/state', headers: { host: 'evil.example' } }, x => { x.resume(); r(x.statusCode); })); assert.equal(code, 404);
  w.kill(); await sleep(800); assert.equal((await ask({ op: 'list' })).online, false); assert.deepEqual(calls, []);
  console.log('all passed');
} catch (e) { console.error(e); process.exitCode = 1; } finally { w.kill(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(); }
