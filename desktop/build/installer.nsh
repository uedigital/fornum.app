; Na desinstalação de verdade (não na atualização), remove o "abrir ao iniciar o Windows".
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "br.com.fornum.desktop"
  ${endIf}
!macroend
