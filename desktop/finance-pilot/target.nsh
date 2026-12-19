; Validate the final directory before removing a prior installation or writing registry entries.
!ifndef BUILD_UNINSTALLER
  Function PilotCheckTarget
    Push $R0
    ClearErrors
    CreateDirectory "$INSTDIR"
    IfErrors unusable
    GetTempFileName $R0 "$INSTDIR"
    IfErrors unusable
    Delete "$R0"
    IfErrors unusable
    Pop $R0
    Return
  unusable:
    Pop $R0
    MessageBox MB_OK|MB_ICONSTOP "无法写入安装目录。请重新运行并选择可写目录。$\r$\nCannot write to this folder. Restart setup and choose a writable location." /SD IDOK
    SetErrorLevel 5
    Quit
  FunctionEnd

  !macro customInit
    IfSilent 0 +2
    Call PilotCheckTarget
  !macroend

  ; Keep electron-builder's final app subfolder selection in assisted mode.
  !macro customPageAfterChangeDir
    !undef MUI_PAGE_CUSTOMFUNCTION_PRE
    !define MUI_PAGE_CUSTOMFUNCTION_PRE PilotBeforeInstall
    Function PilotBeforeInstall
      Call instFilesPre
      Call PilotCheckTarget
    FunctionEnd
  !macroend
!endif
