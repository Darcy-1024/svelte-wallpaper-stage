export interface NetworkConnection extends EventTarget {
  readonly saveData?: boolean;
}

export type MediaNavigator = { connection?: NetworkConnection };

export function backgroundAllowed(
  doc: Pick<Document, 'visibilityState'> | undefined = globalThis.document,
  nav: { connection?: { saveData?: boolean } } | Navigator | undefined = globalThis.navigator,
): boolean {
  return doc?.visibilityState === 'visible' && (nav as MediaNavigator | undefined)?.connection?.saveData !== true;
}

export function afterLoadIdle(
  run: () => void,
  win: Window | undefined = globalThis.window,
  doc: Pick<Document, 'readyState'> | undefined = globalThis.document,
): () => void {
  let cancelled = false;
  let cancelScheduled: (() => void) | undefined;
  const invoke = () => {
    if (!cancelled) {
      cancelled = true;
      run();
    }
  };
  const schedule = () => {
    win?.removeEventListener('load', schedule);
    if (cancelled || !win) return;
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(invoke);
      cancelScheduled = () => win.cancelIdleCallback?.(id);
    } else {
      const id = win.setTimeout(invoke, 300);
      cancelScheduled = () => win.clearTimeout(id);
    }
  };
  if (doc?.readyState === 'complete') schedule();
  else win?.addEventListener('load', schedule);
  return () => {
    if (cancelled) return;
    cancelled = true;
    win?.removeEventListener('load', schedule);
    cancelScheduled?.();
  };
}

export interface WallpaperLoadOptions { timeoutMs?: number }
export interface WallpaperLoad {
  image: HTMLImageElement;
  ready: Promise<void>;
  cancel: () => void;
}
export type WallpaperLoader = (url: string, options?: WallpaperLoadOptions) => WallpaperLoad;

export function loadWallpaper(url: string, { timeoutMs = 10000 }: WallpaperLoadOptions = {}): WallpaperLoad {
  const image = new Image();
  let settled = false;
  let timer: ReturnType<typeof setTimeout>;
  let finish!: (error?: Error) => void;
  const ready = new Promise<void>((resolve, reject) => {
    finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      image.onload = image.onerror = null;
      if (error) {
        image.removeAttribute('src');
        reject(error);
      } else resolve();
    };
    timer = setTimeout(() => finish(new Error('Wallpaper load timed out: ' + url)), timeoutMs);
    image.onerror = () => finish(new Error('Wallpaper failed to load: ' + url));
    if (typeof image.decode !== 'function') image.onload = () => finish();
    image.src = url;
    if (typeof image.decode === 'function') {
      image.decode().then(() => finish(), () => finish(new Error('Wallpaper failed to decode: ' + url)));
    }
  });
  // A speculative load may be cancelled before a consumer awaits it.
  void ready.catch(() => {});
  return {
    image,
    ready,
    cancel() {
      if (settled) return;
      finish(new Error('Wallpaper load cancelled'));
    },
  };
}

export interface PreparedWallpaper extends WallpaperLoad { url: string }

export class WallpaperCandidate {
  private candidate?: PreparedWallpaper;
  private failed = false;

  private readonly load: WallpaperLoader;
  private readonly random: () => number;

  constructor(load: WallpaperLoader = loadWallpaper, random = Math.random) {
    this.load = load;
    this.random = random;
  }

  prepare(list: readonly string[], current: string): PreparedWallpaper | undefined {
    if (this.candidate) return this.candidate;
    const available = list.filter((url) => url !== current);
    if (!available.length) return;
    const url = available[Math.floor(this.random() * available.length)];
    const candidate = { url, ...this.load(url) };
    this.candidate = candidate;
    void candidate.ready.catch(() => {
      if (this.candidate === candidate) this.failed = true;
    });
    return candidate;
  }

  take(list: readonly string[], current: string): PreparedWallpaper | undefined {
    if (this.failed) this.clear();
    return this.prepare(list, current);
  }

  clear(): void {
    const candidate = this.candidate;
    this.candidate = undefined;
    this.failed = false;
    candidate?.cancel();
  }
}

export interface VideoController {
  resume: () => void;
  pause: () => void;
  destroy: () => void;
}

export type VideoAttacher = (
  video: HTMLVideoElement,
  ready: (playing: boolean) => void,
  failed: () => void,
  canPlay?: () => boolean,
) => VideoController;

export const attachVideo: VideoAttacher = (video, ready, failed, canPlay = () => true) => {
  let alive = true;
  let attempt = 0;
  let pending = false;
  let requested = false;
  const onPlaying = () => {
    if (alive && requested && canPlay()) ready(true);
  };
  const onWaiting = () => { if (alive) ready(false); };
  const onError = () => {
    if (!alive) return;
    pause();
    failed();
  };
  function pause() {
    attempt++;
    pending = false;
    requested = false;
    video.pause();
    ready(false);
  }
  function resume() {
    if (!alive || !canPlay() || pending || requested) return;
    const version = ++attempt;
    pending = requested = true;
    const reject = () => {
      if (!alive || version !== attempt) return;
      pending = requested = false;
      if (canPlay()) onError();
    };
    try {
      Promise.resolve(video.play()).then(() => {
        if (version === attempt) pending = false;
      }, reject);
    } catch {
      reject();
    }
  }
  video.addEventListener('playing', onPlaying);
  video.addEventListener('waiting', onWaiting);
  video.addEventListener('stalled', onWaiting);
  video.addEventListener('error', onError);
  resume();
  return {
    resume,
    pause() { if (alive) pause(); },
    destroy() {
      if (!alive) return;
      alive = false;
      attempt++;
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('stalled', onWaiting);
      video.removeEventListener('error', onError);
      video.pause();
      video.removeAttribute('src');
      video.load();
    },
  };
};

