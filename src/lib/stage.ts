// Explicit .ts extensions allow the same engine to run in Node and Vite.
// @ts-ignore TypeScript's no-emit project does not enable allowImportingTsExtensions.
import { afterLoadIdle, attachVideo, backgroundAllowed, loadWallpaper, WallpaperCandidate } from './media.ts';
import type { MediaNavigator, VideoAttacher, VideoController, WallpaperLoad, WallpaperLoader } from './media';

export interface WallpaperMediaSource { poster: string; video?: string }
export interface ResponsiveWallpapers<T> { desktop: T; mobile?: T }

export interface WallpaperStageState {
  currentUrl: string;
  previousUrl: string | null;
  isDefault: boolean;
  isMobile: boolean;
  videoSrc: string | undefined;
  videoActive: boolean;
  videoPlaying: boolean;
  videoReady: boolean;
  videoFailed: boolean;
  busy: boolean;
  error: string | null;
  reducedMotion: boolean;
  saveData: boolean;
  pageVisible: boolean;
}

export interface WallpaperStageDependencies {
  window?: Window;
  document?: Document;
  navigator?: Navigator | MediaNavigator;
  loadWallpaper?: WallpaperLoader;
  attachVideo?: VideoAttacher;
  random?: () => number;
}

export interface WallpaperStageOptions extends WallpaperStageDependencies {
  defaultWallpaper: ResponsiveWallpapers<WallpaperMediaSource>;
  wallpapers: ResponsiveWallpapers<string[]>;
  mobileQuery?: string;
  preloadNext?: boolean;
  loadTimeoutMs?: number;
  loadErrorMessage?: string;
  onChange: (state: WallpaperStageState) => void;
}

export interface WallpaperStageController {
  mount(): void;
  nextWallpaper(): Promise<void>;
  selectWallpaper(url: string): Promise<void>;
  restoreDefault(): void;
  completeTransition(): void;
  attachVideoElement(video: HTMLVideoElement): { destroy(): void };
  dispose(): void;
}

export function createWallpaperStageController(options: WallpaperStageOptions): WallpaperStageController {
  const win = options.window ?? globalThis.window;
  const doc = options.document ?? globalThis.document;
  const nav = options.navigator ?? globalThis.navigator;
  const connection = (nav as MediaNavigator | undefined)?.connection;
  const load: WallpaperLoader = (url) => (options.loadWallpaper ?? loadWallpaper)(url, { timeoutMs: options.loadTimeoutMs });
  const bindVideo = options.attachVideo ?? attachVideo;
  const candidate = new WallpaperCandidate(load, options.random);
  const state: WallpaperStageState = {
    currentUrl: options.defaultWallpaper.desktop.poster,
    previousUrl: null,
    isDefault: true,
    isMobile: false,
    videoSrc: options.defaultWallpaper.desktop.video,
    videoActive: false,
    videoPlaying: false,
    videoReady: false,
    videoFailed: false,
    busy: false,
    error: null,
    reducedMotion: false,
    saveData: false,
    pageVisible: true,
  };
  let alive = true;
  let mounted = false;
  let version = 0;
  let mobileMedia: MediaQueryList | undefined;
  let motionMedia: MediaQueryList | undefined;
  let explicitLoad: WallpaperLoad | undefined;
  let cancelIdle: (() => void) | undefined;
  let activeVideo: VideoController | undefined;
  let videoVersion = 0;

  const activeDefault = () => state.isMobile ? options.defaultWallpaper.mobile ?? options.defaultWallpaper.desktop : options.defaultWallpaper.desktop;
  const activeList = () => state.isMobile ? options.wallpapers.mobile ?? options.wallpapers.desktop : options.wallpapers.desktop;
  const eligible = () => alive && state.pageVisible && !state.saveData && !state.reducedMotion && state.isDefault && !state.videoFailed && Boolean(state.videoSrc);
  function emit() {
    state.videoActive = state.isDefault && Boolean(state.videoSrc) && !state.videoFailed && !state.reducedMotion && !state.saveData;
    if (alive) options.onChange({ ...state });
  }
  function stopIdle() {
    cancelIdle?.();
    cancelIdle = undefined;
  }
  function schedulePreload() {
    if (!alive || !mounted || !options.preloadNext || state.busy || cancelIdle || !backgroundAllowed(doc, nav)) return;
    cancelIdle = afterLoadIdle(() => {
      cancelIdle = undefined;
      if (alive && !state.busy && backgroundAllowed(doc, nav)) candidate.prepare(activeList(), state.currentUrl);
    }, win, doc);
  }
  function cancelLoads() {
    version++;
    stopIdle();
    candidate.clear();
    explicitLoad?.cancel();
    explicitLoad = undefined;
    state.busy = false;
  }
  function destroyVideo() {
    videoVersion++;
    activeVideo?.destroy();
    activeVideo = undefined;
    state.videoPlaying = state.videoReady = false;
  }
  function syncVideo() {
    if (eligible()) activeVideo?.resume();
    else {
      state.videoPlaying = state.videoReady = false;
      activeVideo?.pause();
    }
  }
  function syncEnvironment() {
    state.reducedMotion = motionMedia?.matches ?? false;
    state.saveData = connection?.saveData === true;
    state.pageVisible = doc?.visibilityState === 'visible';
    syncVideo();
    if (!backgroundAllowed(doc, nav)) stopIdle();
    emit();
    schedulePreload();
  }
  function syncMobile() {
    const mobile = mobileMedia?.matches ?? false;
    if (mobile === state.isMobile) return;
    cancelLoads();
    destroyVideo();
    state.isMobile = mobile;
    state.videoSrc = activeDefault().video;
    state.videoFailed = false;
    state.error = null;
    if (state.isDefault) {
      state.currentUrl = activeDefault().poster;
      state.previousUrl = null;
    }
    emit();
    schedulePreload();
  }
  function transition(url: string) {
    state.previousUrl = state.currentUrl === url ? null : state.currentUrl;
    state.currentUrl = url;
    state.isDefault = false;
    destroyVideo();
  }
  async function switchWallpaper(url: string, ready: Promise<void>, request: number, onSuccess: () => void) {
    state.busy = true;
    state.error = null;
    emit();
    try {
      await ready;
      if (!alive || request !== version) return;
      transition(url);
      onSuccess();
    } catch {
      if (!alive || request !== version) return;
      state.error = options.loadErrorMessage ?? 'Unable to load wallpaper. Please try again.';
    } finally {
      if (alive && request === version) {
        state.busy = false;
        explicitLoad = undefined;
        emit();
        schedulePreload();
      }
    }
  }

  return {
    mount() {
      if (!alive || mounted) return;
      mounted = true;
      motionMedia = win?.matchMedia?.('(prefers-reduced-motion: reduce)');
      mobileMedia = win?.matchMedia?.(options.mobileQuery ?? '(max-width: 640px)');
      state.isMobile = mobileMedia?.matches ?? false;
      state.currentUrl = activeDefault().poster;
      state.videoSrc = activeDefault().video;
      motionMedia?.addEventListener('change', syncEnvironment);
      mobileMedia?.addEventListener('change', syncMobile);
      doc?.addEventListener('visibilitychange', syncEnvironment);
      connection?.addEventListener('change', syncEnvironment);
      syncEnvironment();
    },
    async nextWallpaper() {
      if (!alive || state.busy) return;
      stopIdle();
      const next = candidate.take(activeList(), state.currentUrl);
      if (!next) return;
      await switchWallpaper(next.url, next.ready, ++version, () => candidate.clear());
    },
    async selectWallpaper(url) {
      if (!alive) return;
      cancelLoads();
      explicitLoad = load(url);
      await switchWallpaper(url, explicitLoad.ready, version, () => {});
    },
    restoreDefault() {
      if (!alive) return;
      cancelLoads();
      state.previousUrl = null;
      state.currentUrl = activeDefault().poster;
      state.videoSrc = activeDefault().video;
      state.isDefault = true;
      state.videoFailed = false;
      state.error = null;
      syncVideo();
      emit();
      schedulePreload();
    },
    completeTransition() {
      if (!alive || state.previousUrl === null) return;
      state.previousUrl = null;
      emit();
    },
    attachVideoElement(video) {
      if (!alive) return { destroy() {} };
      destroyVideo();
      const attachment = videoVersion;
      const current = () => alive && attachment === videoVersion;
      const binding = bindVideo(video, (playing) => {
        if (!current()) return;
        state.videoPlaying = state.videoReady = playing && eligible();
        emit();
      }, () => {
        if (!current()) return;
        state.videoFailed = true;
        state.videoPlaying = state.videoReady = false;
        emit();
      }, () => current() && eligible());
      if (current()) activeVideo = binding;
      else binding.destroy();
      return {
        destroy() {
          if (!current()) return;
          destroyVideo();
          emit();
        },
      };
    },
    dispose() {
      if (!alive) return;
      alive = false;
      cancelLoads();
      destroyVideo();
      motionMedia?.removeEventListener('change', syncEnvironment);
      mobileMedia?.removeEventListener('change', syncMobile);
      doc?.removeEventListener('visibilitychange', syncEnvironment);
      connection?.removeEventListener('change', syncEnvironment);
    },
  };
}

