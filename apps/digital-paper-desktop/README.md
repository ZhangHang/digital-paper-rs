# Digital Paper

The NSH desktop client for Sony Digital Paper readers. It uses TSX for the macOS workspace and a Rust nshm bridge for the existing `digital-paper` protocol core.

## Development

```sh
nsh check apps/digital-paper-desktop
nsh test apps/digital-paper-desktop
nsh run apps/digital-paper-desktop --target macos
nsh package apps/digital-paper-desktop --target macos
```

The app discovers readers on the local network, reuses credentials stored by `dpt`, supports pairing, and presents the reader library through the same Rust implementation used by the CLI. The Rust bridge keeps blocking network and filesystem work away from the TSX engine thread.

The UI design system and motion inventory live in `DESIGN.md`. Shared controls are in `src/ui.tsx` and wrap NSH base behavior with app-owned theme classes.
