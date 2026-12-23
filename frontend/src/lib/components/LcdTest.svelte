<script lang="ts">
  // Full-screen screen & sound test. The canvas has exactly one canvas pixel per
  // physical screen pixel (unlike ImmersiveMode, which renders smaller and upscales).
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import { t, getLocale } from '$lib/i18n/index.svelte';
  import { loc } from '$lib/audio/catalog';
  import { SCREEN_TESTS } from '$lib/lcd/tests';
  import { startTestSound, type TestAudio } from '$lib/lcd/audio';
  import { closeMode } from '$lib/stores/modes.svelte';
  import { getMixer, setMaster, beginModeSession, endModeSession } from '$lib/stores/mixer.svelte';
  import { setFullscreen, setKeepAwake } from '$lib/system';

  const mixer = getMixer();

  let canvasEl: HTMLCanvasElement;
  let index = $state(0);
  let variant = $state(0);
  let soundOn = $state(true);
  let controlsVisible = $state(true);
  let resolution = $state('');
  let fps = $state(0);

  const test = $derived(SCREEN_TESTS[index]);

  let audio: TestAudio | null = null;
  let startedAt = 0;
  let dirty = true;

  /** (Re)starts the current test: clock, sound and picture together. */
  function start() {
    audio?.stop();
    audio = test.sound && soundOn ? startTestSound(test.sound, variant) : null;
    startedAt = performance.now();
    dirty = true;
  }

  function select(i: number) {
    index = (i + SCREEN_TESTS.length) % SCREEN_TESTS.length;
    variant = 0;
    start();
    poke();
  }

  function selectVariant(v: number) {
    const n = test.variants.length;
    variant = (v + n) % n;
    start();
  }

  function toggleSound() {
    soundOn = !soundOn;
    start();
  }

  function exit() {
    void setFullscreen(false);
    closeMode();
  }

  // Hide the controls after 3 s: they would cover part of the screen under test.
  let hideTimer: ReturnType<typeof setTimeout> | null = null;
  function poke() {
    controlsVisible = true;
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => (controlsVisible = false), 3000);
  }

  function hideNow() {
    if (hideTimer) clearTimeout(hideTimer);
    controlsVisible = false;
  }

  function onKey(e: KeyboardEvent) {
    // A running shutdown countdown keeps its own keys.
    if (mixer.powerCountdown !== null) return;
    const onSlider = (e.target as HTMLElement | null)?.closest?.('input[type="range"]');
    const onButton = (e.target as HTMLElement | null)?.closest?.('button');
    const actions: Record<string, () => void> = {
      Escape: exit,
      ArrowRight: () => select(index + 1),
      ArrowLeft: () => select(index - 1),
      ArrowDown: () => selectVariant(variant + 1),
      ArrowUp: () => selectVariant(variant - 1),
      ' ': toggleSound,
      h: () => (controlsVisible ? hideNow() : poke()),
    };
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const act = actions[key];
    if (!act || e.ctrlKey || e.metaKey || e.altKey) return;
    if (onSlider && key.startsWith('Arrow')) return;
    if (onButton && key === ' ') return void e.stopImmediatePropagation();
    // The app's own shortcuts (Space = play the mix) must not run underneath.
    e.preventDefault();
    e.stopImmediatePropagation();
    act();
  }

  onMount(() => {
    void setFullscreen(true);
    void setKeepAwake(true);
    beginModeSession(true);
    window.addEventListener('keydown', onKey, true);

    const c = canvasEl.getContext('2d', { alpha: false })!;
    const observer = new ResizeObserver(([entry]) => {
      const dpr = window.devicePixelRatio || 1;
      const box = entry.devicePixelContentBoxSize?.[0];
      const w = box ? box.inlineSize : Math.round(entry.contentRect.width * dpr);
      const h = box ? box.blockSize : Math.round(entry.contentRect.height * dpr);
      if (!w || !h || (canvasEl.width === w && canvasEl.height === h)) return;
      canvasEl.width = w;
      canvasEl.height = h;
      resolution = `${w} × ${h}`;
      dirty = true;
    });
    try {
      observer.observe(canvasEl, { box: 'device-pixel-content-box' });
    } catch {
      observer.observe(canvasEl); // older WebKit
    }

    let raf = 0;
    let frames = 0;
    let fpsSince = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      frames++;
      if (now - fpsSince >= 1000) {
        fps = Math.round((frames * 1000) / (now - fpsSince));
        frames = 0;
        fpsSince = now;
      }
      if (!dirty && !test.animated) return;
      dirty = false;
      const wall = (performance.now() - startedAt) / 1000;
      // Follow the sound; without a working audio device its clock never starts.
      const heard = audio ? audio.time() : wall;
      test.draw(c, canvasEl.width, canvasEl.height, variant, wall, {
        time: heard <= 0 && wall > 2 ? wall : heard,
        notes: audio?.notes ?? [],
        dpr: window.devicePixelRatio || 1,
      });
    };
    raf = requestAnimationFrame(loop);
    start();
    poke();

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('keydown', onKey, true);
      if (hideTimer) clearTimeout(hideTimer);
      audio?.stop();
      audio = null;
      void setKeepAwake(false);
      endModeSession(true);
    };
  });

  const pill = 'flex items-center gap-2 rounded-full bg-black/70 border border-white/15 px-3 py-2 text-xs text-white/90';
  const iconBtn =
    'w-10 h-10 shrink-0 rounded-full flex items-center justify-center bg-black/70 border border-white/15 text-white/90 hover:text-white hover:bg-black/85 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ca-brand)]';
  const chip = (on: boolean) =>
    `rounded-full px-3 py-1.5 text-xs whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ca-brand)] ${
      on ? 'bg-[var(--ca-brand)] text-white font-semibold' : 'text-white/80 hover:bg-white/10 hover:text-white'
    }`;
  const fade = $derived(controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none');
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<div
  tabindex="-1"
  class="fixed inset-0 z-[70] bg-black select-none"
  style:cursor={controlsVisible ? 'default' : 'none'}
  onmousemove={poke}
  onclick={poke}
  ontouchstart={poke}
  role="dialog"
  aria-modal="true"
  aria-label={t('lcd.title')}
>
  <canvas bind:this={canvasEl} class="absolute inset-0 w-full h-full"></canvas>

  <div class="absolute top-0 inset-x-0 p-5 flex items-start justify-between gap-3 transition-opacity duration-300 {fade}">
    <div class="{pill} !px-4">
      <Icon name="monitor" size={15} />
      <span class="font-semibold">{t('lcd.title')}</span>
      <span class="font-mono tabular-nums text-white/70">{resolution} · {fps} fps</span>
    </div>
    <button type="button" class={iconBtn} onclick={exit} title="{t('mode.exit')} (Esc)" aria-label={t('mode.exit')}>
      <Icon name="x" size={17} />
    </button>
  </div>

  <div class="absolute bottom-0 inset-x-0 p-5 flex flex-col items-center gap-2.5 transition-opacity duration-300 {fade}">
    <p class="{pill} !px-4 text-center" aria-live="polite">{loc(test.hint, getLocale())}</p>

    {#if test.variants.length > 1}
      <div class="{pill} !p-1 max-w-full flex-wrap justify-center !rounded-3xl">
        {#each test.variants as v, i (i)}
          <button type="button" class={chip(i === variant)} aria-pressed={i === variant} onclick={() => selectVariant(i)}>{loc(v, getLocale())}</button>
        {/each}
      </div>
    {/if}

    <div class="flex flex-wrap items-center justify-center gap-2.5 max-w-full">
      <div class="{pill} !p-1 flex-wrap justify-center !rounded-3xl">
        {#each SCREEN_TESTS as s, i (s.id)}
          <button type="button" class="{chip(i === index)} flex items-center gap-1.5" aria-pressed={i === index} onclick={() => select(i)}>
            <Icon name={s.icon} size={13} />
            {loc(s.name, getLocale())}
          </button>
        {/each}
      </div>
      <div class="{pill} w-48">
        <button type="button" onclick={toggleSound} aria-pressed={soundOn} aria-label={t('lcd.sound')} title={t('lcd.sound')}>
          <Icon name={soundOn ? 'volume' : 'volume-x'} size={15} />
        </button>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={mixer.master}
          oninput={(e) => setMaster(Number((e.target as HTMLInputElement).value))}
          class="calm-range"
          style="--val:{Math.round(mixer.master * 100)}"
          aria-label={t('master.volume')}
        />
      </div>
    </div>
    <p class="text-[11px] text-white/80 bg-black/60 rounded-full px-3 py-1">{t('lcd.keys')}</p>
  </div>
</div>
