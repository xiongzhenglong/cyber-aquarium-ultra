@echo off
setlocal EnableDelayedExpansion

set "VCVARS="
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
if exist "%VSWHERE%" (
    for /f "usebackq delims=" %%i in (`"%VSWHERE%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do (
        if exist "%%i\VC\Auxiliary\Build\vcvars64.bat" set "VCVARS=%%i\VC\Auxiliary\Build\vcvars64.bat"
    )
)
if not defined VCVARS (
    for %%p in (
        "C:\Program Files\Microsoft Visual Studio\2022\Enterprise\VC\Auxiliary\Build\vcvars64.bat"
        "C:\Program Files\Microsoft Visual Studio\2022\Professional\VC\Auxiliary\Build\vcvars64.bat"
        "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Auxiliary\Build\vcvars64.bat"
        "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat"
    ) do (
        if exist %%~p if not defined VCVARS set "VCVARS=%%~p"
    )
)
if not defined VCVARS (
    echo [ERROR] Could not locate Visual Studio vcvars64.bat
    exit /b 1
)

call "%VCVARS%" >nul
if errorlevel 1 exit /b 1

cd /d "%~dp0\.."
call npm run build
if errorlevel 1 exit /b 1

cd /d "%~dp0"
if not exist build mkdir build
if not exist ..\release mkdir ..\release

python pack_html.py
if errorlevel 1 exit /b 1

rc /nologo /fo build\resource.res resource.rc
if errorlevel 1 exit /b 1

cl /nologo /c /std:c++17 /O1 /Os /GS- /GR- /EHs-c- /Zc:threadSafeInit- /D_HAS_EXCEPTIONS=0 ^
   /DUNICODE /D_UNICODE /DWIN32_LEAN_AND_MEAN /DNOMINMAX /utf-8 /W3 ^
   /Fobuild\crt_stubs.obj src\crt_stubs.cpp
if errorlevel 1 exit /b 1

cl /nologo /c /std:c++17 /O1 /Os /GL /Gw /Gy /GS- /GR- /EHs-c- /Zc:threadSafeInit- /D_HAS_EXCEPTIONS=0 ^
   /DUNICODE /D_UNICODE /DWIN32_LEAN_AND_MEAN /DNOMINMAX /utf-8 /W3 ^
   /Fobuild\main.obj src\main.cpp
if errorlevel 1 exit /b 1

link /nologo /LTCG /NODEFAULTLIB /ENTRY:WinMainCRTStartup /OPT:REF /OPT:ICF=10 /MERGE:.rdata=.text /DEBUG:NONE /SUBSYSTEM:WINDOWS ^
   /OUT:build\CyberAquarium-Ultra.exe ^
   build\main.obj build\crt_stubs.obj build\resource.res ^
   kernel32.lib user32.lib gdi32.lib shell32.lib advapi32.lib ole32.lib cabinet.lib
if errorlevel 1 exit /b 1

copy /Y build\CyberAquarium-Ultra.exe ..\release\CyberAquarium-Ultra.exe >nul
copy /Y build\CyberAquarium-Ultra.exe ..\release\CyberAquarium-Ultra.scr >nul
echo Built CRT-Free CyberAquarium-Ultra!
dir ..\release\CyberAquarium-Ultra.* ..\release\CyberAquarium-Offline.html
