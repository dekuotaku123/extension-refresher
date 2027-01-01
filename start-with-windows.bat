@echo off
rem Starts the watcher, hidden, now and every time you log in. To undo: delete ExtensionRefresher.vbs from the Startup folder (Win+R, shell:startup).
set "F=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\ExtensionRefresher.vbs"
> "%F%" echo CreateObject("WScript.Shell").Run "node ""%~dp0watcher\watch.mjs""", 0, False
wscript "%F%"
echo Done. The watcher is running and will start by itself when you log in.
pause
