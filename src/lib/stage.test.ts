// Node's built-in test modules are provided at runtime, without @types/node.
// @ts-ignore
import { test } from 'node:test';
// @ts-ignore
import assert from 'node:assert/strict';
// @ts-ignore Node's native TypeScript loader requires an explicit extension.
import { afterLoadIdle, attachVideo, backgroundAllowed, loadWallpaper, WallpaperCandidate } from './media.ts';
// @ts-ignore Node's native TypeScript loader requires an explicit extension.
import { createWallpaperStageController } from './stage.ts';
import type { WallpaperLoader } from './media';
import type { WallpaperStageState } from './stage';

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function loader() {
  const loads: Array<ReturnType<typeof deferred> & { url: string; cancelled: number; timeout?: number }> = [];
  const load: WallpaperLoader = (url, options) => {
    const entry = { ...deferred(), url, cancelled: 0, timeout: options?.timeoutMs };
    loads.push(entry);
    return {
      image: {} as HTMLImageElement,
      ready: entry.promise,
      cancel: () => { entry.cancelled++; },
    };
  };
  return { load, loads };
}

class TrackedTarget extends EventTarget {
  listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  override addEventListener(type: string, callback: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
    super.addEventListener(type, callback, options);
    if (callback) {
      const listeners = this.listeners.get(type) ?? new Set();
      listeners.add(callback);
      this.listeners.set(type, listeners);
    }
  }
  override removeEventListener(type: string, callback: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
    super.removeEventListener(type, callback, options);
    if (callback) this.listeners.get(type)?.delete(callback);
  }
  get listenerCount() { return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0); }
  fire(type: string) { this.dispatchEvent(new Event(type)); }
}
class Query extends TrackedTarget {
  matches = false;
  change(value: boolean) { this.matches = value; this.fire('change'); }
}
class FakeVideo extends TrackedTarget {
  plays: ReturnType<typeof deferred>[] = [];
  pauses = 0;
  removed: string[] = [];
  loads = 0;
  play() {
    const play = deferred();
    this.plays.push(play);
    return play.promise;
  }
  pause() { this.pauses++; }
  removeAttribute(attribute: string) { this.removed.push(attribute); }
  load() { this.loads++; }
  get element() { return this as unknown as HTMLVideoElement; }
}
function platform() {
  const motion = new Query();
  const mobile = new Query();
  const doc = Object.assign(new TrackedTarget(), { visibilityState: 'visible' as DocumentVisibilityState, readyState: 'complete' as DocumentReadyState });
  const connection = Object.assign(new TrackedTarget(), { saveData: false });
  const idle = new Map<number, () => void>();
  let id = 0;
  const win = Object.assign(new TrackedTarget(), {
    matchMedia: (query: string) => query.includes('prefers-reduced-motion') ? motion : mobile,
    requestIdleCallback: (run: () => void) => { idle.set(++id, run); return id; },
    cancelIdleCallback: (key: number) => idle.delete(key),
  });
  return {
    win, doc, connection, mobile, motion, idle,
    dependencies: { window: win as unknown as Window, document: doc as unknown as Document, navigator: { connection } },
    flushIdle() {
      for (const [key, run] of [...idle]) { idle.delete(key); run(); }
    },
  };
}

test('candidate remains single-flight across prepare and take', async () => {
  const { load, loads } = loader();
  const candidate = new WallpaperCandidate(load, () => 0);
  const first = candidate.prepare(['current', 'one', 'two'], 'current');
  assert.equal(first?.url, 'one');
  assert.equal(candidate.prepare(['two'], 'one'), first);
  assert.equal(candidate.take(['two'], 'one'), first);
  loads[0].resolve();
  await first!.ready;
  assert.equal(candidate.prepare(['two'], 'one'), first);
  assert.equal(loads.length, 1);
  candidate.clear();
  assert.equal(loads[0].cancelled, 1);
  assert.equal(candidate.prepare(['current'], 'current'), undefined);
});

test('candidate failure persists until take retries; a cleared load is isolated', async () => {
  const { load, loads } = loader();
  const candidate = new WallpaperCandidate(load, () => 0);
  const old = candidate.prepare(['one'], '');
  candidate.clear();
  const current = candidate.prepare(['two'], '');
  loads[0].reject(new Error('old'));
  await assert.rejects(old!.ready);
  assert.equal(candidate.take(['two'], ''), current);
  loads[1].reject(new Error('failed'));
  await assert.rejects(current!.ready);
  assert.equal(candidate.prepare(['three'], ''), current);
  const retry = candidate.take(['three'], '');
  assert.equal(retry?.url, 'three');
  assert.equal(loads.length, 3);
  candidate.clear();
  assert.equal(loads[2].cancelled, 1);
});

test('video deduplicates play and cleans up every listener and source', async () => {
  const video = new FakeVideo();
  const ready: boolean[] = [];
  let failures = 0;
  const binding = attachVideo(video.element, value => ready.push(value), () => failures++);
  binding.resume();
  binding.resume();
  assert.equal(video.plays.length, 1);
  video.plays[0].resolve();
  await video.plays[0].promise;
  video.fire('playing');
  video.fire('waiting');
  video.fire('stalled');
  assert.deepEqual(ready, [true, false, false]);
  binding.destroy();
  binding.destroy();
  video.fire('error');
  binding.resume();
  assert.equal(failures, 0);
  assert.equal(video.listenerCount, 0);
  assert.equal(video.pauses, 1);
  assert.deepEqual(video.removed, ['src']);
  assert.equal(video.loads, 1);
});

test('video defers hidden play and ignores a stale rejected play attempt', async () => {
  const video = new FakeVideo();
  let allowed = false;
  let failures = 0;
  const binding = attachVideo(video.element, () => {}, () => failures++, () => allowed);
  assert.equal(video.plays.length, 0);
  binding.resume();
  assert.equal(video.plays.length, 0);
  allowed = true;
  binding.resume();
  binding.pause();
  binding.resume();
  assert.equal(video.plays.length, 2);
  video.plays[0].reject(new Error('old attempt'));
  await assert.rejects(video.plays[0].promise);
  assert.equal(failures, 0);
  video.plays[1].reject(new Error('current attempt'));
  await assert.rejects(video.plays[1].promise);
  assert.equal(failures, 1);
  binding.destroy();
});

test('background policy and load/idle scheduling, including cancellation', () => {
  const env = platform();
  assert.equal(backgroundAllowed(env.doc, { connection: env.connection }), true);
  env.connection.saveData = true;
  assert.equal(backgroundAllowed(env.doc, { connection: env.connection }), false);
  env.connection.saveData = false;
  env.doc.visibilityState = 'hidden';
  assert.equal(backgroundAllowed(env.doc, { connection: env.connection }), false);
  env.doc.readyState = 'loading';
  let runs = 0;
  const cancel = afterLoadIdle(() => runs++, env.dependencies.window, env.doc);
  assert.equal(env.win.listenerCount, 1);
  assert.equal(env.idle.size, 0);
  env.win.fire('load');
  assert.equal(env.win.listenerCount, 0);
  assert.equal(env.idle.size, 1);
  cancel();
  cancel();
  env.flushIdle();
  assert.equal(runs, 0);
  env.doc.readyState = 'complete';
  afterLoadIdle(() => runs++, env.dependencies.window, env.doc);
  env.flushIdle();
  assert.equal(runs, 1);
  env.doc.readyState = 'loading';
  afterLoadIdle(() => runs++, env.dependencies.window, env.doc)();
  env.win.fire('load');
  assert.equal(runs, 1);
  assert.equal(env.win.listenerCount, 0);
});

test('idle scheduling falls back to a cancellable 300 ms timeout', () => {
  const timers = new Map<number, () => void>();
  const win = Object.assign(new TrackedTarget(), {
    setTimeout(run: () => void, delay: number) {
      assert.equal(delay, 300);
      timers.set(1, run);
      return 1;
    },
    clearTimeout: (id: number) => timers.delete(id),
  }) as unknown as Window;
  let ran = false;
  const cancel = afterLoadIdle(() => { ran = true; }, win, { readyState: 'complete' });
  assert.equal(timers.size, 1);
  cancel();
  assert.equal(timers.size, 0);
  afterLoadIdle(() => { ran = true; }, win, { readyState: 'complete' });
  timers.get(1)!();
  assert.equal(ran, true);
});

function stage(preloadNext = true) {
  const env = platform();
  const images = loader();
  let state!: WallpaperStageState;
  const controller = createWallpaperStageController({
    ...env.dependencies,
    defaultWallpaper: { desktop: { poster: 'desktop', video: 'desktop.mp4' }, mobile: { poster: 'mobile', video: 'mobile.mp4' } },
    wallpapers: { desktop: ['desktop-1', 'desktop-2'], mobile: ['mobile-1', 'mobile-2'] },
    preloadNext,
    loadTimeoutMs: 1234,
    loadErrorMessage: 'Load failed',
    loadWallpaper: images.load,
    random: () => 0,
    onChange: next => { state = next; },
  });
  controller.mount();
  return { ...env, ...images, controller, get state() { return state; } };
}

test('stage mounts, preloads and switches device; custom wallpaper persists on resize', async () => {
  const test = stage();
  const { controller, loads, mobile } = test;
  assert.equal(test.state.currentUrl, 'desktop');
  assert.equal(test.state.videoActive, true);
  test.flushIdle();
  assert.equal(loads[0].url, 'desktop-1');
  assert.equal(loads[0].timeout, 1234);
  mobile.change(true);
  assert.equal(loads[0].cancelled, 1);
  assert.equal(test.state.isMobile, true);
  assert.equal(test.state.currentUrl, 'mobile');
  assert.equal(test.state.previousUrl, null);
  assert.equal(test.state.videoSrc, 'mobile.mp4');
  test.flushIdle();
  const switching = controller.nextWallpaper();
  assert.equal(loads.length, 2);
  assert.equal(loads[1].url, 'mobile-1');
  assert.equal(test.state.currentUrl, 'mobile');
  assert.equal(test.state.busy, true);
  loads[1].resolve();
  await switching;
  assert.equal(test.state.currentUrl, 'mobile-1');
  assert.equal(test.state.previousUrl, 'mobile');
  assert.equal(test.state.isDefault, false);
  assert.equal(test.state.videoActive, false);
  controller.completeTransition();
  assert.equal(test.state.previousUrl, null);
  mobile.change(false);
  assert.equal(test.state.currentUrl, 'mobile-1');
  controller.restoreDefault();
  assert.equal(test.state.currentUrl, 'desktop');
  controller.dispose();
});

test('explicit selection waits for decode, and failures retain the active wallpaper', async () => {
  const test = stage(false);
  const { controller, loads } = test;
  const first = controller.selectWallpaper('custom');
  assert.equal(test.state.currentUrl, 'desktop');
  loads[0].resolve();
  await first;
  assert.equal(test.state.currentUrl, 'custom');
  assert.equal(test.state.previousUrl, 'desktop');
  controller.completeTransition();
  const failure = controller.selectWallpaper('broken');
  loads[1].reject(new Error('decode'));
  await failure;
  assert.equal(test.state.currentUrl, 'custom');
  assert.equal(test.state.error, 'Load failed');
  assert.equal(test.state.busy, false);
  const next = controller.nextWallpaper();
  loads[2].reject(new Error('network'));
  await next;
  assert.equal(test.state.currentUrl, 'custom');
  assert.equal(test.state.error, 'Load failed');
  const retry = controller.nextWallpaper();
  assert.equal(loads.length, 4);
  loads[3].resolve();
  await retry;
  assert.equal(test.state.currentUrl, 'desktop-1');
  assert.equal(test.state.error, null);
  controller.dispose();
});

test('restore cancels explicit loading, invalidates late completion and resets failed video', async () => {
  const test = stage(false);
  const { controller, loads } = test;
  const video = new FakeVideo();
  const binding = controller.attachVideoElement(video.element);
  video.fire('error');
  assert.equal(test.state.videoFailed, true);
  assert.equal(test.state.videoActive, false);
  binding.destroy();
  const pending = controller.selectWallpaper('pending');
  controller.restoreDefault();
  assert.equal(loads[0].cancelled, 1);
  assert.equal(test.state.videoFailed, false);
  assert.equal(test.state.videoActive, true);
  loads[0].resolve();
  await pending;
  assert.equal(test.state.currentUrl, 'desktop');
  assert.equal(test.state.busy, false);
  controller.dispose();
});

test('visibility, save-data and motion gate video playback and preload', () => {
  const test = stage();
  const { controller, doc, motion, connection } = test;
  doc.visibilityState = 'hidden';
  doc.fire('visibilitychange');
  assert.equal(test.idle.size, 0);
  const video = new FakeVideo();
  controller.attachVideoElement(video.element);
  assert.equal(video.plays.length, 0);
  doc.visibilityState = 'visible';
  doc.fire('visibilitychange');
  assert.equal(video.plays.length, 1);
  video.fire('playing');
  assert.equal(test.state.videoPlaying, true);
  assert.equal(test.state.videoReady, true);
  doc.visibilityState = 'hidden';
  doc.fire('visibilitychange');
  assert.equal(video.pauses, 1);
  assert.equal(test.state.videoPlaying, false);
  assert.equal(test.state.videoActive, true);
  doc.visibilityState = 'visible';
  doc.fire('visibilitychange');
  assert.equal(video.plays.length, 2);
  connection.saveData = true;
  connection.fire('change');
  assert.equal(test.state.saveData, true);
  assert.equal(test.state.videoActive, false);
  assert.equal(test.idle.size, 0);
  connection.saveData = false;
  connection.fire('change');
  assert.equal(video.plays.length, 3);
  motion.change(true);
  assert.equal(test.state.reducedMotion, true);
  assert.equal(test.state.videoActive, false);
  assert.equal(test.state.videoPlaying, false);
  assert.ok(video.pauses >= 3);
  motion.change(false);
  assert.equal(video.plays.length, 4);
  controller.dispose();
});

test('dispose removes listeners, cancels work and ignores late async resolutions', async () => {
  const test = stage();
  const { controller, mobile, motion, doc, connection, loads, win } = test;
  const video = new FakeVideo();
  controller.attachVideoElement(video.element);
  const task = controller.nextWallpaper();
  const last = test.state;
  controller.dispose();
  controller.dispose();
  assert.equal(loads[0].cancelled, 1);
  assert.equal(video.listenerCount, 0);
  assert.equal(mobile.listenerCount, 0);
  assert.equal(motion.listenerCount, 0);
  assert.equal(doc.listenerCount, 0);
  assert.equal(connection.listenerCount, 0);
  assert.equal(win.listenerCount, 0);
  assert.equal(test.idle.size, 0);
  loads[0].resolve();
  video.plays[0].reject(new Error('late'));
  await task;
  assert.equal(test.state, last);
  mobile.change(true);
  await controller.nextWallpaper();
  assert.equal(loads.length, 1);
});

test('image loader waits for decode, times out, and cancels without retaining its source', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Image');
  class FakeImage {
    src = '';
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    decoding = deferred();
    decode() { return this.decoding.promise; }
    removeAttribute(name: string) { if (name === 'src') this.src = ''; }
  }
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: FakeImage });
  try {
    const successful = loadWallpaper('one');
    let decoded = false;
    void successful.ready.then(() => { decoded = true; });
    await Promise.resolve();
    assert.equal(decoded, false);
    (successful.image as unknown as FakeImage).decoding.resolve();
    await successful.ready;
    assert.equal(decoded, true);
    assert.equal(successful.image.src, 'one');

    const cancelled = loadWallpaper('two');
    cancelled.cancel();
    cancelled.cancel();
    await assert.rejects(cancelled.ready, /cancelled/);
    assert.equal(cancelled.image.src, '');

    const timeout = loadWallpaper('three', { timeoutMs: 1 });
    await assert.rejects(timeout.ready, /timed out/);
    assert.equal(timeout.image.src, '');
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'Image', descriptor);
    else Reflect.deleteProperty(globalThis, 'Image');
  }
});

test('new explicit selection and breakpoint changes invalidate older pending loads', async () => {
  const test = stage(false);
  const { controller, loads, mobile } = test;
  const first = controller.selectWallpaper('first');
  const second = controller.selectWallpaper('second');
  assert.equal(loads[0].cancelled, 1);
  loads[0].resolve();
  await first;
  assert.equal(test.state.busy, true);
  assert.equal(test.state.currentUrl, 'desktop');
  mobile.change(true);
  assert.equal(loads[1].cancelled, 1);
  loads[1].resolve();
  await second;
  assert.equal(test.state.currentUrl, 'mobile');
  assert.equal(test.state.busy, false);
  controller.dispose();
});

