' ============================================================
' GIS Lab - 无窗口启动本地导出服务
' 用 WScript.Shell 调 pythonw.exe，不出现命令行窗口。
' 这个服务只负责「把页面算好的成品写进你选的文件夹」，
' 不做任何 GIS 计算（几何校正的数学全在浏览器里跑）。
' ============================================================
Option Explicit

Dim fso, shell, here, root, pyw, script, logFile, cmd, i, rc, ready, waited

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

here = fso.GetParentFolderName(WScript.ScriptFullName)   ' ...\gislab\scripts
root = fso.GetParentFolderName(here)                      ' ...\gislab

script = root & "\scripts\export_service.py"
logFile = root & "\_export.log"

Const PORT = 19920

' ---- 找一个可用的 Python 3（优先 pythonw.exe，无控制台版本）----
Dim candidates
candidates = Array( _
  shell.ExpandEnvironmentStrings("%GISLAB_PYTHONW%"), _
  shell.ExpandEnvironmentStrings("%LOCALAPPDATA%\Programs\Python\Python313\pythonw.exe"), _
  shell.ExpandEnvironmentStrings("%LOCALAPPDATA%\Programs\Python\Python312\pythonw.exe"), _
  shell.ExpandEnvironmentStrings("%LOCALAPPDATA%\Programs\Python\Python311\pythonw.exe"), _
  shell.ExpandEnvironmentStrings("%LOCALAPPDATA%\Programs\Python\Python310\pythonw.exe"), _
  "C:\Python313\pythonw.exe", _
  "C:\Python312\pythonw.exe", _
  "C:\Users\Administrator\.workbuddy\binaries\python\versions\3.13.12\pythonw.exe" _
)

pyw = ""
For i = 0 To UBound(candidates)
  If candidates(i) <> "" Then
    If fso.FileExists(candidates(i)) Then
      pyw = candidates(i)
      Exit For
    End If
  End If
Next

If pyw = "" Then pyw = "pythonw.exe"

' ---- 已在运行？直接开浏览器（服务同时托管页面）----
On Error Resume Next
rc = shell.Run("cmd /c netstat -ano | findstr ""127.0.0.1:" & PORT & """ | findstr LISTENING", 0, True)
On Error GoTo 0
If rc = 0 Then
  shell.Run "http://127.0.0.1:" & PORT & "/", 1, False
  WScript.Quit 0
End If

' ---- 启动服务：窗口样式 0 = 完全隐藏；pythonw 本身也无控制台 ----
cmd = "cmd /c """"" & pyw & """ """ & script & """ --port " & PORT & " > """ & logFile & """ 2>&1"""
shell.Run cmd, 0, False

' ---- 等服务就绪（最多 10 秒）----
waited = 0
ready = False
Do While waited < 10000
  WScript.Sleep 400
  waited = waited + 400
  On Error Resume Next
  rc = shell.Run("cmd /c netstat -ano | findstr ""127.0.0.1:" & PORT & """ | findstr LISTENING", 0, True)
  On Error GoTo 0
  If rc = 0 Then
    ready = True
    Exit Do
  End If
Loop

If ready Then
  ' 服务同时托管页面，打开它就能自然连上服务
  shell.Run "http://127.0.0.1:" & PORT & "/", 1, False
Else
  MsgBox "本地导出服务启动失败。" & vbCrLf & vbCrLf & _
         "请确认已安装 Python 3.9 或更高版本。" & vbCrLf & _
         "日志：" & logFile & vbCrLf & vbCrLf & _
         "不影响使用：直接打开 assets\index.html 也能跑，" & vbCrLf & _
         "只是导出会走浏览器下载（预览面板可能拦截）。", _
         vbExclamation, "GIS 教学实验室"
End If
