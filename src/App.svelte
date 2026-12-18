<script lang="ts">
  import { onMount } from 'svelte';
  import { WallpaperStage } from './lib';
  import type { ResponsiveWallpapers, WallpaperMediaSource, WallpaperStageDependencies, WallpaperStageState } from './lib';

  function artwork(portrait: boolean, colors: string[], variant: number) {
    const width = portrait ? 720 : 1440;
    const height = portrait ? 1200 : 900;
    const sunX = width * (0.55 + variant * 0.08);
    const stars = Array.from({ length: 78 }, (_, i) => {
      const x = ((i * 179 + 43) % width);
      const y = ((i * 73 + 17) % Math.round(height * .58));
      return '<circle cx="' + x + '" cy="' + y + '" r="' + (i % 4 === 0 ? 1.6 : .8) + '" fill="#f9e8d2" opacity="' + (.25 + (i % 5) * .13) + '"/>';
    }).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="sky" x2="0" y2="1"><stop stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[1]}"/></linearGradient>
        <linearGradient id="water" x2="0" y2="1"><stop stop-color="${colors[2]}"/><stop offset="1" stop-color="${colors[0]}"/></linearGradient>
        <radialGradient id="halo"><stop stop-color="${colors[3]}" stop-opacity=".55"/><stop offset="1" stop-color="${colors[3]}" stop-opacity="0"/></radialGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#sky)"/>
      ${stars}
      <circle cx="${sunX}" cy="${height * .31}" r="${width * .27}" fill="url(#halo)"/>
      <circle cx="${sunX}" cy="${height * .31}" r="${width * .065}" fill="${colors[3]}"/>
      <path d="M0 ${height * .65} L${width * .17} ${height * .40} L${width * .30} ${height * .57} L${width * .46} ${height * .36} L${width * .69} ${height * .64} L${width * .83} ${height * .46} L${width} ${height * .61} V${height} H0Z" fill="${colors[2]}" opacity=".65"/>
      <path d="M0 ${height * .68} L${width * .22} ${height * .52} L${width * .38} ${height * .69} L${width * .61} ${height * .53} L${width * .78} ${height * .68} L${width} ${height * .56} V${height} H0Z" fill="${colors[0]}"/>
      <rect y="${height * .7}" width="100%" height="${height * .3}" fill="url(#water)"/>
      ${Array.from({ length: 28 }, (_, i) => {
        const y = height * .71 + i * height * .009;
        const length = width * (.04 + (i % 7) * .013);
        const x = sunX - length / 2 + Math.sin(i * 1.7) * width * .08;
        return '<path d="M' + x + ' ' + y + 'h' + length + '" stroke="' + colors[3] + '" opacity=".27" stroke-width="1.5"/>';
      }).join('')}
      <path d="M0 ${height * .92} Q${width * .16} ${height * .83} ${width * .31} ${height * .96} T${width} ${height * .92} V${height} H0Z" fill="${colors[0]}"/>
    </svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  const palettes = [
    ['#122637', '#526c78', '#2c5869', '#f9cfa3'],
    ['#291e48', '#ab6872', '#57436c', '#ffd0ae'],
    ['#102f35', '#7caa92', '#366b64', '#f3e2a2'],
    ['#163249', '#ac786e', '#355c75', '#ffca8d'],
  ];
  const desktop = palettes.map((palette, i) => artwork(false, palette, i));
  const mobile = palettes.map((palette, i) => artwork(true, palette, i));
  const wallpapers = { desktop: desktop.slice(1), mobile: mobile.slice(1) };
  let defaults = $state.raw<ResponsiveWallpapers<WallpaperMediaSource>>({
    desktop: { poster: desktop[0] },
    mobile: { poster: mobile[0] },
  });
  let preparing = $state(true);
  let videoSupported = $state(true);

  class SimulatedQuery extends EventTarget {
    matches: boolean;
    constructor(matches: boolean) { super(); this.matches = matches; }
    set(matches: boolean) {
      this.matches = matches;
      this.dispatchEvent(new Event('change'));
    }
  }

  const motion = new SimulatedQuery(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const breakpoint = new SimulatedQuery(window.matchMedia('(max-width: 640px)').matches);
  const simulatedDocument = Object.assign(new EventTarget(), {
    visibilityState: document.visibilityState,
  });
  // Read readiness dynamically so idle preloading also works before the load event.
  Object.defineProperty(simulatedDocument, 'readyState', { get: () => document.readyState });
  const connection = Object.assign(new EventTarget(), { saveData: false });
  const simulatedWindow = Object.assign(new EventTarget(), {
    matchMedia: (query: string) => query.includes('prefers-reduced-motion') ? motion : breakpoint,
    setTimeout: window.setTimeout.bind(window),
    clearTimeout: window.clearTimeout.bind(window),
    requestIdleCallback: window.requestIdleCallback?.bind(window),
    cancelIdleCallback: window.cancelIdleCallback?.bind(window),
  });
  const dependencies: WallpaperStageDependencies = {
    window: simulatedWindow as unknown as Window,
    document: simulatedDocument as unknown as Document,
    navigator: { connection },
  };

  let telemetry = $state.raw<WallpaperStageState | undefined>();
  const visibility = () => {
    simulatedDocument.visibilityState = simulatedDocument.visibilityState === 'visible' ? 'hidden' : 'visible';
    simulatedDocument.dispatchEvent(new Event('visibilitychange'));
  };
  const toggleData = () => {
    connection.saveData = !connection.saveData;
    connection.dispatchEvent(new Event('change'));
  };
  function videoError() {
    document.querySelector<HTMLVideoElement>('.wallpaper-video')?.dispatchEvent(new Event('error'));
  }

  async function recordWallpaper(poster: string, signal: AbortSignal): Promise<string | undefined> {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return;
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 450;
    const context = canvas.getContext('2d');
    if (!context) return;
    const image = new Image();
    image.src = poster;
    await image.decode();
    if (signal.aborted) return;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const stream = canvas.captureStream(24);
    const mimeType = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type));
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    return new Promise((resolve) => {
      const chunks: Blob[] = [];
      let frame = 0;
      let animation = 0;
      let finished = false;
      const start = performance.now();
      const cleanup = () => {
        cancelAnimationFrame(animation);
        clearTimeout(timeout);
        signal.removeEventListener('abort', stop);
        stream.getTracks().forEach(track => track.stop());
      };
      const finish = (url?: string) => {
        if (finished) return;
        finished = true;
        cleanup();
        resolve(url);
      };
      const stop = () => {
        if (recorder.state !== 'inactive') recorder.stop();
      };
      const timeout = window.setTimeout(stop, 1600);
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => finish(!signal.aborted && chunks.length
        ? URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }))
        : undefined);
      recorder.onerror = () => finish();
      signal.addEventListener('abort', stop, { once: true });
      function draw(now: number) {
        if (finished || recorder.state === 'inactive') return;
        frame = (now - start) / 1600 * Math.PI * 2;
        context!.drawImage(image, 0, 0, canvas.width, canvas.height);
        for (let i = 0; i < 18; i++) {
          const x = (i * 137 + Math.sin(frame + i) * 7 + 720) % 720;
          const y = 42 + (i * 31) % 215;
          context!.fillStyle = 'rgba(255,235,201,' + (.3 + .25 * Math.sin(frame + i)) + ')';
          context!.beginPath();
          context!.arc(x, y, 1.6, 0, Math.PI * 2);
          context!.fill();
        }
        animation = requestAnimationFrame(draw);
      }
      try {
        recorder.start();
        animation = requestAnimationFrame(draw);
      } catch {
        finish();
      }
    });
  }

  onMount(() => {
    const abort = new AbortController();
    let videoUrl: string | undefined;
    const forwardLoad = () => simulatedWindow.dispatchEvent(new Event('load'));
    const realMobile = window.matchMedia('(max-width: 640px)');
    const realMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMobile = () => breakpoint.set(realMobile.matches);
    const onMotion = () => motion.set(realMotion.matches);
    const onVisibility = () => {
      simulatedDocument.visibilityState = document.visibilityState;
      simulatedDocument.dispatchEvent(new Event('visibilitychange'));
    };
    window.addEventListener('load', forwardLoad);
    realMobile.addEventListener('change', onMobile);
    realMotion.addEventListener('change', onMotion);
    document.addEventListener('visibilitychange', onVisibility);
    recordWallpaper(desktop[0], abort.signal).then((url) => {
      if (abort.signal.aborted) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      videoUrl = url;
      videoSupported = Boolean(url);
      defaults = { desktop: { poster: desktop[0], video: url }, mobile: { poster: mobile[0] } };
      preparing = false;
    }).catch(() => { videoSupported = false; preparing = false; });
    return () => {
      abort.abort();
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      window.removeEventListener('load', forwardLoad);
      realMobile.removeEventListener('change', onMobile);
      realMotion.removeEventListener('change', onMotion);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  });

  const indicators = $derived(telemetry ? [
    { label: 'Mobile', value: telemetry.isMobile },
    { label: 'Default', value: telemetry.isDefault },
    { label: 'Video active', value: telemetry.videoActive },
    { label: 'Video playing', value: telemetry.videoPlaying },
    { label: 'Reduced motion', value: telemetry.reducedMotion },
    { label: 'Save-data', value: telemetry.saveData },
    { label: 'Page visible', value: telemetry.pageVisible },
    { label: 'Busy', value: telemetry.busy },
  ] : []);
</script>

<svelte:head>
  <meta name="theme-color" content="#122637" />
</svelte:head>

<WallpaperStage defaultWallpaper={defaults} {wallpapers} {dependencies} preloadNext shade="linear-gradient(90deg, #07131dc9, #07131d40 68%, transparent)" onStateChange={(next) => telemetry = next}>
  {#snippet children({ state, nextWallpaper, selectWallpaper, restoreDefault })}
    <main class="demo">
      <header>
        <div class="signature"><span class="mark" aria-hidden="true">◈</span> svelte-wallpaper-stage</div>
        <span class="offline"><span class="dot"></span> Offline demo</span>
      </header>
      <section class="hud" aria-labelledby="title">
        <p class="eyebrow">Interactive playground</p>
        <h1 id="title">Wallpaper<br />stage</h1>
        <p class="description">Explore responsive wallpapers, decoded image transitions and adaptive video playback.</p>
        <div class="primary-actions">
          <button class="primary" onclick={nextWallpaper} disabled={preparing || state.busy}>Shuffle wallpaper <span aria-hidden="true">↝</span></button>
          <button onclick={restoreDefault} disabled={preparing}>Restore default</button>
        </div>
        <div class="divider"></div>
        <h2>Simulate conditions</h2>
        <div class="conditions">
          <button aria-pressed={state.reducedMotion} onclick={() => motion.set(!state.reducedMotion)}>Reduced motion <span>{state.reducedMotion ? 'On' : 'Off'}</span></button>
          <button aria-pressed={state.saveData} onclick={toggleData}>Save-data <span>{state.saveData ? 'On' : 'Off'}</span></button>
          <button aria-pressed={state.isMobile} onclick={() => breakpoint.set(!state.isMobile)}>Mobile breakpoint <span>{state.isMobile ? 'On' : 'Off'}</span></button>
          <button aria-pressed={!state.pageVisible} onclick={visibility}>Visibility pause <span>{!state.pageVisible ? 'On' : 'Off'}</span></button>
        </div>
        <div class="failure-actions">
          <button disabled={preparing} onclick={() => selectWallpaper('data:image/png;base64,invalid')}>Simulate image failure</button>
          <button disabled={preparing || !state.videoActive || !state.pageVisible} onclick={videoError}>Simulate video error</button>
        </div>
        <p class="notice" role="status">
          {#if preparing}Preparing local animation…
          {:else if state.error}<span class="warning">{state.error}</span>
          {:else if state.videoFailed}<span class="warning">Video failed. Static poster displayed.</span>
          {:else if !videoSupported}Video recording unavailable. Static posters are ready.
          {:else if state.busy}Decoding the next wallpaper…
          {:else} {state.isDefault ? 'Default wallpaper' : 'Custom wallpaper'} · {state.videoPlaying ? 'Video playing' : 'Static image'}
          {/if}
        </p>
      </section>
      <aside class="telemetry" aria-label="Live stage state">
        <h2>Live state <span class="dot"></span></h2>
        <dl>
          {#each indicators as indicator}
            <div><dt>{indicator.label}</dt><dd class:enabled={indicator.value}>{indicator.value ? 'true' : 'false'}</dd></div>
          {/each}
          <div><dt>Error</dt><dd class:warning={Boolean(state.error)}>{state.error ? 'present' : 'none'}</dd></div>
        </dl>
      </aside>
      <footer>Procedural landscape · {state.isMobile ? 'Portrait' : 'Landscape'} preset</footer>
    </main>
  {/snippet}
</WallpaperStage>

<style>
  :global(*) { box-sizing: border-box; }
  :global(body) { margin: 0; font-family: system-ui, sans-serif; background: #122637; color: #f0f3f5; }
  .demo { position: relative; height: 100%; overflow: auto; padding: clamp(1rem, 4vw, 3.5rem); display: grid; grid-template-columns: minmax(0, 460px) minmax(180px, 250px); grid-template-rows: auto 1fr auto; align-items: center; justify-content: space-between; gap: 1.5rem; }
  header { display: flex; align-items: center; justify-content: space-between; grid-column: 1/-1; gap: 1rem; font-size: .85rem; }
  .signature, .offline { display: flex; align-items: center; gap: .6rem; }
  .signature { font-weight: 650; letter-spacing: -.025em; }
  .mark { color: #f9cfa3; font-size: 1.7rem; }
  .offline { color: #d0e1dd; white-space: nowrap; }
  .dot { width: .55rem; height: .55rem; display: inline-block; border-radius: 50%; background: #99d7bd; box-shadow: 0 0 12px #99d7bd80; }
  .hud, .telemetry { background: #0b1a28b8; border: 1px solid #d6eafa24; border-radius: 1.4rem; padding: clamp(1.1rem, 3vw, 2rem); box-shadow: 0 22px 60px #06121b55; backdrop-filter: blur(16px); }
  .eyebrow { color: #f9cfa3; font-size: .72rem; font-weight: 650; letter-spacing: .15em; text-transform: uppercase; margin: 0; }
  h1 { font-size: clamp(2.8rem, 5vw, 4.7rem); line-height: .92; letter-spacing: -.07em; margin: 1rem 0; font-weight: 640; }
  .description { font-size: .94rem; color: #c1d0d8; line-height: 1.6; margin: 0 0 1.4rem; }
  .primary-actions, .failure-actions { display: flex; flex-wrap: wrap; gap: .55rem; }
  button { display: inline-flex; align-items: center; justify-content: space-between; gap: .6rem; font: inherit; font-size: .82rem; background: #e2edf00b; color: #f0f3f5; border: 1px solid #c1d0d83d; border-radius: .6rem; padding: .72rem .85rem; cursor: pointer; text-align: left; transition: background .15s, border-color .15s; }
  button:hover:not(:disabled) { background: #d8e4ec22; border-color: #b4c8d3; }
  button:focus-visible { outline: 2px solid #f9cfa3; outline-offset: 3px; }
  button:disabled { opacity: .42; cursor: not-allowed; }
  button.primary { background: #f9cfa3; color: #182b35; border-color: #f9cfa3; font-weight: 700; }
  button.primary:hover:not(:disabled) { background: #ffe4c9; }
  .divider { height: 1px; background: #c6d9e525; margin: 1.45rem 0 1.1rem; }
  h2 { font-size: .83rem; font-weight: 650; margin: 0 0 .8rem; }
  .conditions { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; }
  .conditions button span { font-size: .72rem; color: #afc0ca; }
  .conditions button[aria-pressed="true"] { border-color: #99d7bd; background: #99d7bd1b; }
  .conditions button[aria-pressed="true"] span { color: #99d7bd; }
  .failure-actions { margin-top: .9rem; }
  .failure-actions button { font-size: .76rem; padding: .58rem .7rem; }
  .notice { margin: 1rem 0 0; min-height: 2.2em; font-size: .8rem; color: #b5c7d0; line-height: 1.4; }
  .warning { color: #ffd0a6; }
  .telemetry { align-self: end; padding: 1.2rem; }
  .telemetry h2 { display: flex; align-items: center; justify-content: space-between; }
  dl { margin: 0; font-size: .79rem; }
  dl div { display: flex; align-items: center; justify-content: space-between; gap: .7rem; border-top: 1px solid #b5c7d020; padding: .55rem 0; }
  dt { color: #c1d0d8; }
  dd { font-family: ui-monospace, monospace; color: #9daeb9; margin: 0; }
  dd.enabled { color: #99d7bd; }
  footer { grid-column: 1/-1; font-size: .75rem; color: #c1d0d8; }
  @media (max-width: 740px) {
    .demo { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto auto auto; align-content: start; gap: 1rem; }
    .hud, .telemetry { width: 100%; }
    .telemetry dl { display: grid; grid-template-columns: 1fr 1fr; gap: 0 1rem; }
    h1 { font-size: 3.2rem; }
  }
  @media (max-width: 365px) { .conditions, .telemetry dl { grid-template-columns: 1fr; } }
  @media (prefers-reduced-motion: reduce) { button { transition: none; } }
</style>

