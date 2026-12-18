# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-18

### Added

- Initial release of `svelte-wallpaper-stage`, a Svelte 5 responsive wallpaper stage extracted from [Darcy-1024/dcelysion-home](https://github.com/Darcy-1024/dcelysion-home).
- `WallpaperStage.svelte` component with independent desktop/mobile wallpaper sets, default poster/video, cross-fade transitions, shade overlay, optional built-in controls, and a `children` snippet slot exposing state and actions.
- `createWallpaperStageController` engine with `mount`, `nextWallpaper`, `selectWallpaper`, `restoreDefault`, `completeTransition`, `attachVideoElement`, and `dispose`, plus injectable platform dependencies for testing.
- Decoded image preloading via `loadWallpaper` (waits for `image.decode()`, with timeout and cancellation) and single-flight random candidate selection via `WallpaperCandidate` (failed preloads fall back and keep the current wallpaper).
- `attachVideo` controller with deduplicated playback, stale-attempt handling, and full listener/source cleanup; video failure falls back to the static poster.
- Adaptation to `navigator.connection.saveData`, `prefers-reduced-motion`, and page visibility, including idle preloading gated by `backgroundAllowed` and `afterLoadIdle`.
- 13 `node:test` tests in `src/lib/stage.test.ts`.
- Interactive demo (`src/App.svelte`) deployed to GitHub Pages.
