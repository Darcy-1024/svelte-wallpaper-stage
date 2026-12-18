# svelte-wallpaper-stage

English | [简体中文](./README.zh-CN.md)

[![CI](https://github.com/Darcy-1024/svelte-wallpaper-stage/actions/workflows/ci.yml/badge.svg)](https://github.com/Darcy-1024/svelte-wallpaper-stage/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-1B4965)](https://darcy-1024.github.io/svelte-wallpaper-stage/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A Svelte 5 responsive wallpaper stage with decoded image preloading, single-flight random switching, video playback, and save-data / reduced-motion adaptation.

**Live demo:** https://darcy-1024.github.io/svelte-wallpaper-stage/

## Features

- **Responsive wallpaper sets** — independent desktop and mobile wallpapers plus desktop/mobile default poster and optional default video, switched via a configurable `mobileQuery`.
- **Decoded preloading before transition** — `loadWallpaper` waits for `image.decode()` (with timeout and cancellation) before a cross-fade transition begins.
- **Single-flight random switcher with failure fallback** — `WallpaperCandidate` prepares one candidate at a time; if it fails, the next switch retries and the current wallpaper is kept on error.
- **Animated video background with static poster fallback** — muted looping inline video over the poster; video errors or unavailable playback fall back cleanly to the static image.
- **Page visibility pause/resume** — video playback pauses when the page is hidden and resumes when visible again.
- **`navigator.connection.saveData` and `prefers-reduced-motion` adaptation** — video and background idle preloading are disabled when data saver is on or reduced motion is preferred.

## Quick start

Requires Node.js 22.12+ or 24+ (`^22.12.0 || >=24.0.0`).

```bash
npm install
npm run dev
npm run check
npm test
npm run build
```

## Usage

```svelte
<script lang="ts">
  import { WallpaperStage } from './lib';

  const wallpapers = {
    desktop: ['/wallpapers/desktop-1.jpg', '/wallpapers/desktop-2.jpg'],
    mobile: ['/wallpapers/mobile-1.jpg', '/wallpapers/mobile-2.jpg'],
  };
  const defaultWallpaper = {
    desktop: { poster: '/wallpapers/default-desktop.jpg', video: '/wallpapers/default-desktop.mp4' },
    mobile: { poster: '/wallpapers/default-mobile.jpg' },
  };
</script>

<WallpaperStage {defaultWallpaper} {wallpapers} preloadNext showControls>
  {#snippet children({ state, nextWallpaper, selectWallpaper, restoreDefault })}
    <main>
      <button onclick={nextWallpaper} disabled={state.busy}>Shuffle</button>
      <button onclick={restoreDefault}>Restore default</button>
      <button onclick={() => selectWallpaper('/wallpapers/custom.jpg')}>Custom</button>
    </main>
  {/snippet}
</WallpaperStage>
```

### `WallpaperStage.svelte`

Props (`WallpaperStageProps`):

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `defaultWallpaper` | `ResponsiveWallpapers<WallpaperMediaSource>` | — (required) | Default desktop/mobile poster and optional video. |
| `wallpapers` | `ResponsiveWallpapers<string[]>` | — (required) | Desktop/mobile lists of candidate wallpaper URLs. |
| `mobileQuery` | `string` | `'(max-width: 640px)'` | Media query used to select the mobile set and `<source>` media. |
| `preloadNext` | `boolean` | `false` | Preload the next random candidate after load/idle. |
| `positioned` | `'fixed' \| 'absolute'` | `'fixed'` | CSS positioning of the stage container. |
| `fadeDurationMs` | `number` | `650` | Cross-fade duration; forced to `0` under reduced motion. |
| `shade` | `boolean \| string` | `true` | Show the shade overlay (`true` for default gradient, or a custom CSS background). |
| `showControls` | `boolean` | `false` | Render built-in Shuffle / Restore Default controls and a status label. |
| `onStateChange` | `(state: WallpaperStageState) => void` | — | Called whenever stage state changes. |
| `children` | `Snippet<[WallpaperStageSlotApi]>` | — | Content rendered above the stage with the slot API. |
| `dependencies` | `WallpaperStageDependencies` | — | Optional platform adapters (`window`, `document`, `navigator`, `loadWallpaper`, `attachVideo`, `random`) for testing and embedded environments. |

Snippet slot API (`WallpaperStageSlotApi`):

| Member | Type | Description |
| --- | --- | --- |
| `state` | `WallpaperStageState` | Current reactive state snapshot. |
| `nextWallpaper` | `() => Promise<void>` | Switch to the next preloaded random wallpaper. |
| `selectWallpaper` | `(url: string) => Promise<void>` | Select a specific wallpaper URL after decode. |
| `restoreDefault` | `() => void` | Cancel pending loads and restore the default wallpaper. |

`WallpaperStageState` fields: `currentUrl`, `previousUrl`, `isDefault`, `isMobile`, `videoSrc`, `videoActive`, `videoPlaying`, `videoReady`, `videoFailed`, `busy`, `error`, `reducedMotion`, `saveData`, `pageVisible`.

### Controller API

`createWallpaperStageController(options: WallpaperStageOptions): WallpaperStageController`

Options extend `WallpaperStageDependencies` with `defaultWallpaper`, `wallpapers`, `mobileQuery?`, `preloadNext?`, `loadTimeoutMs?`, `loadErrorMessage?`, and `onChange(state)`.

| Method | Description |
| --- | --- |
| `mount()` | Read media queries and visibility, subscribe to `change` / `visibilitychange` events, and emit initial state. |
| `nextWallpaper(): Promise<void>` | Take or prepare the next random candidate and switch after decode; keeps the current wallpaper on failure. |
| `selectWallpaper(url: string): Promise<void>` | Cancel pending work, load and decode `url`, then switch; keeps the current wallpaper on failure. |
| `restoreDefault()` | Cancel pending loads, clear transition state, restore the default poster/video, and reset video failure. |
| `completeTransition()` | Clear `previousUrl` once the fade transition finishes. |
| `attachVideoElement(video): { destroy(): void }` | Bind an `HTMLVideoElement` to the stage and return a handle to detach it. |
| `dispose()` | Remove all listeners, cancel pending loads, and destroy the video binding. |

### Media API

| Export | Description |
| --- | --- |
| `WallpaperCandidate` | Single-flight random candidate manager with `prepare(list, current)`, `take(list, current)`, and `clear()`. Failed candidates are retried on the next `take`. |
| `loadWallpaper(url, { timeoutMs })` | Loads an image and resolves after `decode()` (default timeout `10000` ms). Returns `{ image, ready, cancel }` and clears `src` on failure or cancel. |
| `attachVideo(video, ready, failed, canPlay?)` | Binds playback listeners, deduplicates `play()` calls, ignores stale rejections, and cleans up listeners and `src` on `destroy()`. Returns `{ resume, pause, destroy }`. |
| `afterLoadIdle(run, win?, doc?)` | Runs `run` after window `load` inside `requestIdleCallback` (or a 300 ms timeout fallback). Returns a cancel function. |
| `backgroundAllowed(doc?, nav?)` | Returns `true` only when the document is visible and `navigator.connection.saveData` is not `true`. |
| `NetworkConnection`, `MediaNavigator` | Minimal types for `navigator.connection` and `saveData`. |
| `WallpaperLoadOptions`, `WallpaperLoad`, `WallpaperLoader`, `PreparedWallpaper` | Image loading contracts and the prepared candidate shape (`WallpaperLoad & { url }`). |
| `VideoController`, `VideoAttacher` | Video playback controller and attacher contracts. |

All exports are available from `src/lib/index.ts`.

## Tests

`npm test` runs 13 `node:test` tests in `src/lib/stage.test.ts`, covering single-flight candidate selection, failure fallback, video playback and cleanup, idle/background scheduling, breakpoint switching, explicit selection and invalidation, visibility/save-data/reduced-motion gating, disposal, and image loading with decode/timeout/cancel.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and local verification commands. Release history is recorded in [CHANGELOG.md](CHANGELOG.md).

## Attribution

Extracted from [Darcy-1024/dcelysion-home](https://github.com/Darcy-1024/dcelysion-home). Released under the [MIT License](LICENSE).
