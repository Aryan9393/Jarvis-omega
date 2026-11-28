; J.A.R.V.I.S. OMEGA — standalone cleaner. Produces JARVIS-Uninstall.exe.
; Removes everything with no runtime dependency: stops the agent, deletes the startup task,
; and removes the app and all local data (memory, vault, logs, browser profile).
; Build: iscc /DAppVersion=1.1.0 cleaner.iss

#ifndef AppVersion
  #define AppVersion "2.0.0"
#endif

[Setup]
AppId={{6B0E6E2A-7C1D-4E55-9A8B-1F4A0D5C2E01}
AppName=A.R.Y.A.N. Cleaner
AppVersion={#AppVersion}
CreateAppDir=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
OutputDir=..\..\dist
OutputBaseFilename=JARVIS-Uninstall
Uninstallable=no
DisableWelcomePage=no
WizardStyle=modern
UninstallDisplayName=J.A.R.V.I.S. OMEGA Cleaner

[Messages]
WelcomeLabel1=Remove A.R.Y.A.N.
WelcomeLabel2=This will stop and remove the JARVIS agent and Master desktop on this computer, including their automatic-startup and command-line registrations. You can choose whether to retain local user data on the next page.%n%nThis does not touch your cloud account or your other computers.
FinishedHeadingLabel=J.A.R.V.I.S. removed
FinishedLabel=The agent has been stopped and removed from this computer.

[Code]
var KeepData: TInputOptionWizardPage;

procedure InitializeWizard();
begin
  KeepData := CreateInputOptionPage(wpWelcome, 'Data retention',
    'Choose what remains on this Windows account',
    'The cleaner will remove the JARVIS agent and Master desktop, startup entries, and CLI PATH. ' +
    'Check the option below if you want to preserve local memory, the credential vault and login sessions.', False, False);
  KeepData.Add('Keep JARVIS local user data (memory, credentials, logs, sessions)');
  KeepData.Values[0] := False;
end;

procedure RunHidden(const Exe, Params: String);
var Code: Integer;
begin
  Exec(Exe, Params, '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var App, Master: String;
begin
  if CurStep <> ssInstall then exit;
  App := ExpandConstant('{localappdata}\Programs\JARVIS');
  Master := ExpandConstant('{localappdata}\Programs\JARVIS-Master');
  WizardForm.StatusLabel.Caption := 'Stopping the agent…';
  if FileExists(App + '\runtime\node.exe') then
    RunHidden(App + '\runtime\node.exe', '"' + App + '\app\agent.cjs" stop');
  RunHidden(ExpandConstant('{cmd}'), '/c taskkill /F /IM jarvisw.exe /T');
  RunHidden(ExpandConstant('{cmd}'), '/c taskkill /F /IM ARYAN-Desktop.exe /T');
  WizardForm.StatusLabel.Caption := 'Removing automatic startup…';
  RunHidden(ExpandConstant('{sys}\schtasks.exe'), '/Delete /TN "JARVIS OMEGA\Agent" /F');
  WizardForm.StatusLabel.Caption := 'Deleting data…';
  if not KeepData.Values[0] then
    DelTree(ExpandConstant('{userappdata}\JARVIS'), True, True, True);
  if FileExists(Master + '\set-path.ps1') then
    RunHidden(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoProfile -ExecutionPolicy Bypass -File "' + Master + '\set-path.ps1" -Action Remove -Bin "' + Master + '\bin"');
  if FileExists(App + '\set-path.ps1') then
    RunHidden(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoProfile -ExecutionPolicy Bypass -File "' + App + '\set-path.ps1" -Action Remove -Bin "' + App + '\bin"');
  DelTree(Master, True, True, True);
  DelTree(App, True, True, True);
  RemoveDir(ExpandConstant('{userprograms}\J.A.R.V.I.S.'));
  RemoveDir(ExpandConstant('{userprograms}\A.R.Y.A.N.'));
end;
