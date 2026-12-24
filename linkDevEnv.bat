@echo off
rem Links this module into the Foundry v14 data folder (the one npm run server uses).
cd /d "%~dp0"
mklink /J "G:\herd\www\foundry-vtt-server-data\Data\modules\temper" "%cd%"
