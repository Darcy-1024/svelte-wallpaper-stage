<script lang="ts" module>
  import type { Snippet } from 'svelte';
  import type { ResponsiveWallpapers, WallpaperMediaSource, WallpaperStageState, WallpaperStageDependencies } from './stage';

  export interface WallpaperStageSlotApi {
    state: WallpaperStageState;
    nextWallpaper: () => Promise<void>;
    selectWallpaper: (url: string) => Promise<void>;
    restoreDefault: () => void;
  }

  export interface WallpaperStageProps {
    defaultWallpaper: ResponsiveWallpapers<WallpaperMediaSource>;
    wallpapers: ResponsiveWallpapers<string[]>;
    mobileQuery?: string;
    preloadNext?: boolean;
    positioned?: 'fixed' | 'absolute';
    fadeDurationMs?: number;
    shade?: boolean | string;
    showControls?: boolean;
    onStateChange?: (state: WallpaperStageState) => void;
    children?: Snippet<[WallpaperStageSlotApi]>;
    /** Optional platform adapters, useful for testing and embedded environments. */
    dependencies?: WallpaperStageDependencies;
  }
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import { fade } from 'svelte/transition';
  import { createWallpaperStageController } from './stage';
  import type { WallpaperStageController } from './stage';

  let {
    defaultWallpaper,
    wallpapers,
    mobileQuery = '(max-width: 640px)',
    preloadNext = false,
    positioned = 'fixed',
    fadeDurationMs = 650,
    shade = true,
    showControls = false,
    onStateChange,
    children,
    dependencies,
  }: WallpaperStageProps = $props();

  let stageState = $state.raw<WallpaperStageState>(untrack(() => ({
    currentUrl: defaultWallpaper.desktop.poster,
    previousUrl: null,
    isDefault: true,
    isMobile: false,
    videoSrc: defaultWallpaper.desktop.video,
    videoActive: false,
    videoPlaying: false,
    videoReady: false,
    videoFailed: false,
    busy: false,
    error: null,
    reducedMotion: false,
    saveData: false,
    pageVisible: true,
  })));
  let controller = $state.raw<WallpaperStageController | undefined>();
  let mounted = $state(false);
  let videoStarted = $state(false);

  $effect(() => {
    const instance = createWallpaperStageController({
      ...dependencies,
      defaultWallpaper,
      wallpapers,
      mobileQuery,
      preloadNext,
      onChange(next) {
        stageState = next;
        untrack(() => onStateChange?.(next));
      },
    });
    controller = instance;
    mounted = true;
    instance.mount();
    return () => {
      instance.dispose();
      controller = undefined;
      mounted = false;
    };
  });

  function videoAction(video: HTMLVideoElement) {
    const binding = controller?.attachVideoElement(video);
    videoStarted = true;
    return {
      destroy() {
        binding?.destroy();
        videoStarted = false;
      },
    };
  }
  const nextWallpaper = async () => { await controller?.nextWallpaper(); };
  const selectWallpaper = async (url: string) => { await controller?.selectWallpaper(url); };
  const restoreDefault = () => controller?.restoreDefault();
  const api = $derived<WallpaperStageSlotApi>({ state: stageState, nextWallpaper, selectWallpaper, restoreDefault });
  const videoKey = $derived({ controller, src: stageState.videoSrc, mobile: stageState.isMobile });
</script>

<div class="wallpaper-stage" style:position={positioned} style:--fade-duration={(stageState.reducedMotion ? 0 : fadeDurationMs) + 'ms'}>
  {#if stageState.previousUrl}
    <img class="wallpaper-media" src={stageState.previousUrl} alt="" aria-hidden="true" />
  {/if}

  {#if stageState.isDefault}
    <picture>
      {#if defaultWallpaper.mobile}
        <source media={mobileQuery} srcset={defaultWallpaper.mobile.poster} />
      {/if}
      <img class="wallpaper-media" src={stageState.currentUrl} alt="" aria-hidden="true" />
    </picture>
  {:else}
    {#key stageState.currentUrl}
      <img
        class="wallpaper-media"
        src={stageState.currentUrl}
        alt=""
        aria-hidden="true"
        in:fade={{ duration: stageState.reducedMotion || !stageState.previousUrl ? 0 : fadeDurationMs }}
        onintroend={() => controller?.completeTransition()}
      />
    {/key}
  {/if}

  {#if mounted && stageState.videoActive && stageState.videoSrc && (stageState.pageVisible || videoStarted)}
    {#key videoKey}
      <video
        class="wallpaper-media wallpaper-video"
        class:video-ready={stageState.videoReady}
        src={stageState.videoSrc}
        muted loop playsinline preload="auto"
        aria-hidden="true"
        use:videoAction
      ></video>
    {/key}
  {/if}

  {#if shade}
    <div class="wallpaper-shade" style:background={typeof shade === 'string' ? shade : undefined}></div>
  {/if}

  {#if showControls}
    <div class="wallpaper-controls">
      <button type="button" onclick={nextWallpaper} disabled={stageState.busy}>Shuffle</button>
      <button type="button" onclick={restoreDefault}>Restore Default</button>
      <span role="status">{stageState.error ?? (stageState.busy ? 'Loading wallpaper…' : stageState.isDefault ? 'Default wallpaper' : 'Custom wallpaper')}</span>
    </div>
  {/if}
  {#if children}
    <div class="wallpaper-content">{@render children(api)}</div>
  {/if}
</div>

<style>
  .wallpaper-stage {
    inset: 0;
    overflow: hidden;
    isolation: isolate;
    pointer-events: none;
    background: #101820;
  }
  .wallpaper-media, .wallpaper-shade {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }
  .wallpaper-video {
    opacity: 0;
    transition: opacity var(--fade-duration) ease;
  }
  .video-ready { opacity: 1; }
  .wallpaper-shade { background: linear-gradient(150deg, #0a152866, #0a15282b 50%, #0a152855); }
  .wallpaper-content {
    position: absolute;
    inset: 0;
    pointer-events: auto;
  }
  .wallpaper-controls {
    position: absolute;
    pointer-events: auto;
    z-index: 1;
    inset: auto 1rem 1rem;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .5rem;
    color: white;
  }
  .wallpaper-controls button {
    font: inherit;
    color: inherit;
    background: #182836c9;
    border: 1px solid #ffffff60;
    border-radius: .5rem;
    padding: .65rem 1rem;
    cursor: pointer;
  }
  .wallpaper-controls button:disabled { opacity: .5; cursor: wait; }
  .wallpaper-controls span { background: #182836c9; border-radius: .5rem; padding: .65rem 1rem; }
</style>

