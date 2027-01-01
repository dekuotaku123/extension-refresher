const $ = id => document.getElementById(id), ask = m => chrome.runtime.sendMessage(m);
const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
function note(e) {
  if (!e.enabled) return 'Switched off, so it is left alone';
  if (e.manual) return 'manifest.json changed: reload it on the extensions page';
  if (e.risky && !e.auto) return 'Skipped: its service may close the browser during a reload';
  if (!e.auto) return 'Not reloaded automatically';
  if (e.time) return `Reloaded at ${new Date(e.time).toLocaleTimeString()}`;
  return e.found ? 'Watching its files' : 'Folder not found by the watcher';
}
async function draw() {
  const r = await ask({ op: 'list' });
  if (r.error) { $('status').textContent = r.error; return; }
  $('status').textContent = r.online ? 'Watching for changes.' : 'The watcher is not running. Start start-watcher.bat. The buttons still work.';
  $('list').replaceChildren(...r.list.map(e => {
    const box = make('input', { type: 'checkbox', checked: e.auto, onchange: () => ask({ op: 'choose', id: e.id, on: box.checked }).then(draw) });
    const button = e.manual ? make('button', { textContent: 'Open', onclick: async () => { await ask({ op: 'seen', id: e.id }); chrome.tabs.create({ url: `chrome://extensions/?id=${e.id}` }); } })
      : make('button', { textContent: 'Reload', disabled: !e.enabled, onclick: async () => { button.disabled = true; const x = await ask({ op: 'one', id: e.id }); await draw(); if (x.error) $('status').textContent = x.error; } });
    return make('li', {}, make('label', {}, box, make('span', {}, `${e.name} ${e.version}`, make('small', { textContent: note(e) }))), button);
  }));
  if (!r.list.length) $('list').append(make('li', { textContent: 'No unpacked extensions found.' }));
}
$('all').onclick = async () => { $('all').disabled = true; const r = await ask({ op: 'all' }); await draw(); $('status').textContent = r.error || `Reloaded ${r.count}.`; $('all').disabled = false; };
draw(); setInterval(draw, 2000);
