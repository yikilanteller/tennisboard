@echo off
setlocal
cd /d "%~dp0"
where cargo >nul 2>&1
if errorlevel 1 (
 echo Rust stable and MSVC C++ Build Tools required. See README.md.
 pause
 exit /b 1
)
cargo test && cargo build --release
if errorlevel 1 (
 echo Build failed.
 pause
 exit /b 1
)
echo Ready: %CD%\target\release\tennisboard.exe
pause
