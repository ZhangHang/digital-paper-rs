# Digital Paper TUI

Keyboard-first NSH terminal client for Digital Paper readers. It uses the same Rust protocol bridge as the CLI and keeps the terminal workflow compact.

```sh
nsh check apps/digital-paper-tui
nsh test apps/digital-paper-tui
nsh run apps/digital-paper-tui --target tui
```

Keys are shown in the footer. `f` finds a reader, `r` refreshes, `Backspace` moves up, `Enter` opens a focused row, and `u`, `d` and `x` operate on the selected document.
