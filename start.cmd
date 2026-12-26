@echo off
rem Start KomaDot with the bundled Node.js
chcp 65001 >nul
cd /d "%~dp0"
if not exist ".tools\node\node.exe" goto missing
if not exist "node_modules\vite\bin\vite.js" goto missing
if not exist "start.mjs" goto missing
".tools\node\node.exe" start.mjs
pause
exit /b

:missing
echo.
echo コマドットの起動に必要なファイルが、同じフォルダに見つかりません。
echo.
echo zipを開いた画面から、直接 start.cmd を起動していませんか？
echo   1. zipを右クリックして「すべて展開」を選びます。
echo   2. 展開してできた KomaDot フォルダの start.cmd を起動します。
echo.
echo 展開しても同じ表示が出るときは、この画面を開発担当に見せてください。
echo 今の場所： "%~dp0"
echo.
pause
exit /b 1
