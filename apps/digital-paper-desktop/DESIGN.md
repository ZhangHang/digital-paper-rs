# Digital Paper desktop design

Digital Paper is a quiet, dense desktop workspace for managing documents on an E Ink reader. The library is the primary object. Device state, pairing and settings stay visible without taking space from the document list.

## Foundations

- Desktop targets use pointer and keyboard density with 32 point controls and 28–36 point rows.
- Theme roles cover page, surface, foreground, muted foreground, border, accent, primary, destructive, focus and status.
- Components use the NSH base behavior layer through the app-owned `src/ui` wrappers.
- Light and dark appearances use the same semantic roles.

## Motion inventory

- Device discovery changes the status line from idle to searching to found or failed.
- Connection and refresh keep the last visible library while the toolbar button shows busy state.
- Selecting a device changes the selected row wash and updates the library content.
- Pairing opens with a focused PIN field and returns focus to the Pair button after completion.
- Menus and dialogs use NSH overlay transitions and honor reduced motion.
