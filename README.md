# Extension Refresher
Reloads unpacked extensions (never Web Store ones) a few seconds after their files change.

1. Open `chrome://extensions` (or `brave://extensions`), turn on Developer mode, press **Load unpacked** and choose the `extension` folder here.
2. Run `start-with-windows.bat` once (hidden, starts at login), or `start-watcher.bat` when you need it.

The watcher needs Node.js. It looks for extensions in the folder that contains this project. For other folders: `start-watcher.bat "D:\projects" "D:\more"`.
Alt+Shift+R reloads all ticked extensions at once. Extensions are matched to folders by name.

- A changed `manifest.json` needs the reload arrow on the extensions page; the icon shows "!" then.
- A reload closes the extension's own open pages. Web pages that were open need a refresh to get the new content script.
- ShieldHero is skipped unless you tick it: its service closes browsers in which the extension stops answering.

Test: `node tests/test.mjs`
