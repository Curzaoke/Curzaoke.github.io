; Dark VIP Midnight-Navy & Brushed-Gold Theme for Curzaoke Collection NSIS Installer
!macro customHeader
  !ifdef MUI_BGCOLOR
    !undef MUI_BGCOLOR
  !endif
  !define MUI_BGCOLOR "070C1F"

  !ifdef MUI_TEXTCOLOR
    !undef MUI_TEXTCOLOR
  !endif
  !define MUI_TEXTCOLOR "F8FAFC"

  !ifdef MUI_WELCOMEPAGE_TITLE
    !undef MUI_WELCOMEPAGE_TITLE
  !endif
  !define MUI_WELCOMEPAGE_TITLE "Curzaoke Collection"
  !define MUI_WELCOMEPAGE_TITLE_3LINES

  !ifdef MUI_WELCOMEPAGE_TEXT
    !undef MUI_WELCOMEPAGE_TEXT
  !endif
  !define MUI_WELCOMEPAGE_TEXT "Everybody's a star!$\r$\n$\r$\nInstall the live karaoke songbook, singer request booth, instant audio previewer, and VirtualDJ Karaoke companion.$\r$\n$\r$\nClick Next to install in seconds."

  !ifdef MUI_FINISHPAGE_TITLE
    !undef MUI_FINISHPAGE_TITLE
  !endif
  !define MUI_FINISHPAGE_TITLE "Curzaoke Collection is Ready!"

  !ifdef MUI_FINISHPAGE_TEXT
    !undef MUI_FINISHPAGE_TEXT
  !endif
  !define MUI_FINISHPAGE_TEXT "Curzaoke Collection has been installed on your DJ laptop.$\r$\n$\r$\nPro Tip: Press Ctrl + Shift + K anytime during a gig to float the sapphire Curzaoke pick right over VirtualDJ."

  BrandingText "Curzaoke Collection • VirtualDJ Companion"
!macroend
