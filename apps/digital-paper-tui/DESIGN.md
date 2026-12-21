# Digital Paper TUI design

The terminal client is a dense browser for a reader library. Whole rows are keyboard targets, folders open with Enter, Backspace returns to the parent, and the footer keeps the command vocabulary visible.

- Terminal cells use compact rows and plain labels.
- Selection uses a reversed or accent row state and remains readable in monochrome.
- The layout keeps readers, path navigation, entries and operations visible together.
- Long-running Rust operations report status in the footer and preserve the current list.
