// Reloads unpacked extensions: when the local watcher reports changed files, or when asked to.
const WATCHER = 'http://127.0.0.1:8377/state', EVERY = 2000;
const RISKY = /shieldhero|blocknsfw/i; // its service closes the browser when the extension goes quiet: only reloaded when the user ticks it
const sleep = ms => new Promise(r => setTimeout(r, ms));

const choices = async () => (await chrome.storage.local.get('choices')).choices || {};
const wanted = (e, c) => c[e.id] ?? !RISKY.test(e.name);
/** Unpacked extensions only. Web Store, policy-installed and built-in ones have another installType. */
const unpacked = async () => (await chrome.management.getAll()).filter(e => e.type === 'extension' && e.installType === 'development' && e.id !== chrome.runtime.id);

let queue = Promise.resolve();
const serial = work => (queue = queue.then(work, work));

async function reload(e) {
  const now = await chrome.management.get(e.id).catch(() => null);
  if (!now?.enabled) return false; // switched off by the user: stays off
  await chrome.storage.local.set({ pending: e.id }); // if this worker dies in between, heal() switches it on again
  try { await chrome.management.setEnabled(e.id, false); await sleep(150); } finally { await chrome.management.setEnabled(e.id, true); }
  await chrome.storage.local.remove('pending');
  const { times = {} } = await chrome.storage.session.get('times');
  await chrome.storage.session.set({ times: { ...times, [e.id]: Date.now() } });
  return true;
}
async function heal() {
  const { pending } = await chrome.storage.local.get('pending');
  if (!pending) return;
  await chrome.management.setEnabled(pending, true).catch(() => {});
  await chrome.storage.local.remove('pending');
}
async function reloadAll() {
  const c = await choices(); let count = 0;
  for (const e of await unpacked()) if (wanted(e, c)) try { if (await reload(e)) count++; } catch (x) { console.warn(e.name, x); }
  return count;
}

/** One look at the watcher. A change counts once two looks in a row agree, so a half-saved project is not loaded. */
async function look() {
  let state;
  try { const r = await fetch(WATCHER, { cache: 'no-store', signal: AbortSignal.timeout(5000) }); if (!r.ok) throw 0; state = await r.json(); } catch { await chrome.storage.session.set({ online: false }); return; }
  const { base = {}, seen = {}, manual = {} } = await chrome.storage.session.get(['base', 'seen', 'manual']), c = await choices();
  const on = await unpacked();
  for (const e of on) {
    const own = state.extensions.filter(x => x.name === e.name); // several copies of one project: all are watched
    if (!own.length) continue;
    const files = own.map(x => x.files).join(), manifest = own.map(x => x.manifest).join(), last = base[e.id], calm = seen[e.id] === files + manifest;
    seen[e.id] = files + manifest;
    if (!last || !wanted(e, c) || !e.enabled) { base[e.id] = { files, manifest }; continue; }
    if (last.files === files && last.manifest === manifest || !calm) continue;
    base[e.id] = { files, manifest };
    if (last.manifest !== manifest) manual[e.id] = true; // off and on does not read manifest.json again
    try { await reload(e); } catch (x) { console.warn(e.name, x); }
  }
  for (const id of Object.keys(manual)) if (!on.some(e => e.id === id)) delete manual[id];
  await chrome.storage.session.set({ online: true, base, seen, manual, found: on.filter(e => state.extensions.some(x => x.name === e.name)).map(e => e.id) });
  await chrome.action.setBadgeText({ text: Object.keys(manual).length ? '!' : '' });
}

let running = false;
async function loop() {
  if (running) return;
  running = true;
  await serial(heal).catch(() => {});
  for (;;) { await serial(look).catch(x => console.warn(x)); await sleep(EVERY); } // the chrome calls in look() keep this worker awake
}
chrome.alarms.create('wake', { periodInMinutes: 0.5 }); // starts it again if the browser stopped it
chrome.alarms.onAlarm.addListener(loop);
chrome.runtime.onStartup.addListener(loop);
chrome.runtime.onInstalled.addListener(loop);
chrome.commands.onCommand.addListener(c => { if (c === 'reload-all') serial(reloadAll); });
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  const answer = p => { p.then(reply, x => reply({ error: String(x?.message || x) })); return true; };
  if (m.op === 'all') return answer(serial(reloadAll).then(count => ({ count })));
  if (m.op === 'one') return answer(serial(async () => ({ ok: await reload({ id: m.id }) })));
  if (m.op === 'choose') return answer(serial(async () => { await chrome.storage.local.set({ choices: { ...await choices(), [m.id]: m.on } }); return {}; }));
  if (m.op === 'seen') return answer(serial(async () => { const { manual = {} } = await chrome.storage.session.get('manual'); delete manual[m.id]; await chrome.storage.session.set({ manual }); return {}; }));
  if (m.op === 'list') return answer((async () => {
    const c = await choices(), s = await chrome.storage.session.get(['online', 'found', 'manual', 'times']);
    return { online: s.online === true, list: (await unpacked()).map(e => ({ id: e.id, name: e.name, version: e.version, enabled: e.enabled, auto: wanted(e, c), risky: RISKY.test(e.name), found: !!s.found?.includes(e.id), manual: !!s.manual?.[e.id], time: s.times?.[e.id] })) };
  })());
});
loop();
