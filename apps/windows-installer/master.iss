; Native JARVIS Master desktop + CLI installer (separate from the remote agent).
#ifndef AppVersion
  #define AppVersion "1.4.0"
#endif
#ifndef Stage
  #define Stage "..\..\dist\win"
#endif

[Setup]
AppId={{A47AA0D0-C0DC-4A69-BC64-0A0CD7D43E01}
AppName=J.A.R.V.I.S. OMEGA Master
AppVersion={#AppVersion}
AppPublisher=J.A.R.V.I.S. OMEGA
AppVerName=JARVIS OMEGA Master {#AppVersion}
DefaultDirName={localappdata}\Programs\JARVIS-Master
DefaultGroupName=J.A.R.V.I.S.
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\..\dist
OutputBaseFilename=Jarvis-Master-Setup
SetupIconFile={#Stage}\app\assets\jarvis.ico
UninstallDisplayIcon={app}\bin\JARVIS-Desktop.exe
WizardStyle=modern
Compression=lzma2/ultra64
SolidCompression=yes
ChangesEnvironment=yes
MinVersion=10.0.17763

[Messages]
WelcomeLabel1=JARVIS OMEGA Master
WelcomeLabel2=Install the native desktop, the jarvis terminal command, diagnostics and optional REA developer tools. This computer connects to the online JARVIS API using your own account. No administrator permissions are required.
FinishedHeadingLabel=Master command center ready
FinishedLabel=Open JARVIS Desktop or a new terminal and type jarvis. Configure the Supabase backend address once using jarvis config.

[Files]
Source: "{#Stage}\runtime\node.exe"; DestDir: "{app}\runtime"; Flags: ignoreversion
Source: "{#Stage}\app\master.cjs"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Stage}\app\assets\jarvis.ico"; DestDir: "{app}\app\assets"; Flags: ignoreversion
Source: "{#Stage}\bin\jarvis.cmd"; DestDir: "{app}\bin"; Flags: ignoreversion
Source: "{#Stage}\bin\JARVIS-Desktop.exe"; DestDir: "{app}\bin"; Flags: ignoreversion
Source: "..\master-desktop\set-path.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "LICENSE-AND-PERMISSIONS.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\J.A.R.V.I.S.\JARVIS Master Desktop"; Filename: "{app}\bin\JARVIS-Desktop.exe"; IconFilename: "{app}\app\assets\jarvis.ico"
Name: "{userdesktop}\JARVIS OMEGA Master"; Filename: "{app}\bin\JARVIS-Desktop.exe"; IconFilename: "{app}\app\assets\jarvis.ico"; Tasks: desktopicon
Name: "{userprograms}\J.A.R.V.I.S.\JARVIS CLI"; Filename: "{cmd}"; Parameters: "/k ""{app}\bin\jarvis.cmd"""; IconFilename: "{app}\app\assets\jarvis.ico"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: unchecked

[Run]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\set-path.ps1"" -Action Install -Bin ""{app}\bin"""; Flags: runhidden waituntilterminated
Filename: "{app}\bin\JARVIS-Desktop.exe"; Description: "Open JARVIS Master Desktop"; Flags: postinstall nowait skipifsilent unchecked

[UninstallRun]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\set-path.ps1"" -Action Remove -Bin ""{app}\bin"""; Flags: runhidden waituntilterminated; RunOnceId: "RemoveMasterPath"

[UninstallDelete]
Type: filesandordirs; Name: "{app}"
