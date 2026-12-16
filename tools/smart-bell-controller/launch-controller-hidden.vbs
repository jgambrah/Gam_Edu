' GAM EDU Smart School Bell - Silent Background Launcher (No Open Console Window)
' Launches controller.mjs via node.exe using WScript.Shell window style 0 (hidden).
Option Explicit
Dim fso, shell, scriptDir, configPath, serverUrl, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)

If WScript.Arguments.Count >= 1 Then
  configPath = WScript.Arguments(0)
Else
  configPath = fso.BuildPath(scriptDir, "pairing-config.json")
End If

If WScript.Arguments.Count >= 2 Then
  serverUrl = WScript.Arguments(1)
Else
  serverUrl = "https://gam-it-service.app"
End If

cmd = "node """ & fso.BuildPath(scriptDir, "controller.mjs") & """ --config """ & configPath & """ --server """ & serverUrl & """"
shell.CurrentDirectory = scriptDir
shell.Run cmd, 0, False
