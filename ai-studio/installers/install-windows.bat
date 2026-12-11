@echo off
title AI Studio Installer
echo.
echo   AI Studio Installer
echo   Please wait 5-10 minutes. Do not close this window.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; irm https://raw.githubusercontent.com/nextkeybr/test-project/claude/ecstatic-lovelace-echyjs/ai-studio/install-win.ps1 | iex"
