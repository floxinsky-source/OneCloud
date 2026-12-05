@echo off
rem Все кэши и временные папки — на диск D (только для текущей сессии cmd).
rem Использование перед любой командой:  call scripts\env.cmd && npm ...
set "npm_config_cache=D:\dev\cache\npm"
set "ELECTRON_CACHE=D:\dev\cache\electron"
set "ELECTRON_BUILDER_CACHE=D:\dev\cache\electron-builder"
set "TEMP=D:\dev\temp"
set "TMP=D:\dev\temp"
cd /d D:\dev\OneCloud
