@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"
title Guia do Exilado (codigo-fonte)

rem ============================================================
rem  Roda o Guia do Exilado direto do codigo-fonte, sem gerar exe.
rem  Uso:
rem    executar.bat          -> abre o app (so compila se o codigo da interface mudou)
rem    executar.bat compilar -> forca compilar a interface antes de abrir
rem    executar.bat rapido   -> abre sem conferir nada (usa a ultima compilacao)
rem    executar.bat dev      -> modo desenvolvimento (recarrega ao salvar arquivos)
rem ============================================================

set "NODE_VERSAO=24.24.0"
set "RUNTIME=%~dp0.runtime\node-v%NODE_VERSAO%-win-x64"

rem --- 1. Node.js: usa o do sistema se for novo o bastante; senao baixa um portatil em .runtime\
call :node_ok
if errorlevel 1 (
  if exist "%RUNTIME%\node.exe" (
    set "PATH=%RUNTIME%;%PATH%"
  ) else (
    echo Node.js do sistema ausente ou antigo. Baixando Node %NODE_VERSAO% portatil para .runtime\ ...
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\baixar-node.ps1" -Versao %NODE_VERSAO% -Destino "%~dp0.runtime"
    if errorlevel 1 ( echo Falha ao baixar o Node.js. & pause & exit /b 1 )
    set "PATH=%RUNTIME%;%PATH%"
  )
)
for /f "delims=" %%v in ('node --version') do echo Node.js %%v

rem --- 2. Dependencias: instala na primeira vez ou quando o package-lock.json mudar
rem (npm ci segue o package-lock.json a risca e nunca o altera)
set "MARCA=node_modules\.instalado-pelo-executar"
set "HASH_LOCK="
for /f %%h in ('node -e "process.stdout.write(require('crypto').createHash('sha256').update(require('fs').readFileSync('package-lock.json')).digest('hex'))"') do set "HASH_LOCK=%%h"
set "HASH_MARCA="
if exist "%MARCA%" set /p HASH_MARCA=<"%MARCA%"
if not exist "node_modules" set "HASH_MARCA="
if not "%HASH_LOCK%"=="%HASH_MARCA%" (
  echo Instalando dependencias ^(npm ci^)...
  call npm ci
  if errorlevel 1 ( echo Falha ao instalar dependencias. & pause & exit /b 1 )
  >"%MARCA%" echo %HASH_LOCK%
)

rem --- 3. Binario do Electron (o npm nao roda o script de instalacao dele sozinho)
if not exist "node_modules\electron\dist\electron.exe" (
  echo Baixando o Electron...
  node node_modules\electron\install.js
  if errorlevel 1 ( echo Falha ao baixar o Electron. & pause & exit /b 1 )
)
rem Liga a criptografia de cookies como no exe, para usar o mesmo login do trade (mesmo AppData)
node scripts\ajustar-electron-local.cjs
if errorlevel 1 ( pause & exit /b 1 )

rem --- 4. Rodar
if /i "%~1"=="dev" (
  call npm run dev
  goto :fim
)
if /i "%~1"=="rapido" if exist "dist\guia-do-exilado\browser\index.html" goto :abrir
if /i not "%~1"=="compilar" (
  node scripts\precisa-compilar.mjs
  if errorlevel 1 goto :abrir
)

echo Compilando a interface...
if exist "dist\.compilado-pelo-executar" del "dist\.compilado-pelo-executar"
call npm run build
if errorlevel 1 ( echo Falha na compilacao. & pause & exit /b 1 )
type nul > "dist\.compilado-pelo-executar"

:abrir
tasklist /nh 2>nul | findstr /i /c:"Guia do Exilado.exe" /c:"Guia-do-Exilado" >nul && (
  echo.
  echo AVISO: a versao instalada/portatil do Guia do Exilado esta aberta.
  echo O app so permite uma janela por vez: feche a outra antes, senao esta nao abre.
  echo.
  pause
)
echo Abrindo o Guia do Exilado...
start "" "node_modules\electron\dist\electron.exe" .

:fim
endlocal
exit /b 0

rem Retorna 0 se o node do PATH atende o Angular CLI (22.22.3+, 24.15+ ou 26+)
:node_ok
where node >nul 2>&1 || exit /b 1
node -e "const [a,b,c]=process.versions.node.split('.').map(Number);process.exit(a>=26||(a===24&&b>=15)||(a===22&&(b>22||(b===22&&c>=3)))?0:1)"
exit /b %errorlevel%
