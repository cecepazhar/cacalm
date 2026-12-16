// Drives the boot splash. The native CAFramework-style splash window is built in
// crates/calm-app/src/splash.rs; the in-page splash in app.html remains as the
// fallback/overlay (browser preview, or if the native window cannot be created).
//
// - Desktop, mode "window": steps are forwarded to the native card via
//   splash_step; when warm-up finishes we call splash_ready and Rust shows the
//   main window after the splash's min_ms (never later than max_ms).
// - Overlay mode: the existing in-page splash is driven directly, including the
//   audio warm-up steps, with its own min/max timing.

import { invoke } from '@tauri-apps/api/core';
import { engine } from '$lib/audio/engine';
import { getMixer } from '$lib/stores/mixer.svelte';
import { t } from '$lib/i18n/index.svelte';

const MIN_MS = 900;
const MAX_MS = 3500;

type SplashMode = 'window' | 'overlay';
type SplashConfig = { mode: SplashMode; minMs: number; maxMs: number; enabled: boolean };
type BootApi = {
  start: number;
  config?: SplashConfig;
  step: (text: string, pct?: number) => void;
  done: () => void;
};
const api = (): BootApi | undefined =>
  typeof window !== 'undefined' ? (window as unknown as { __cacalmBoot?: BootApi }).__cacalmBoot : undefined;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
// rAF never fires while the window is still hidden, so cap the wait.
const frame = () =>
  Promise.race([
    new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    sleep(120),
  ]);

const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const call = (cmd: string, args?: Record<string, unknown>) =>
  isTauri() ? invoke(cmd, args).catch(() => undefined) : Promise.resolve();

async function warmUp(step: BootApi['step']) {
  step(t('boot.prefs'), 25);
  await frame();

  // Render the restored mix now, so pressing Play is instant.
  const mixer = getMixer();
  const ids = mixer.selected.slice(0, 4);
  if (ids.length) {
    step(t('boot.sounds'), 45);
    let done = 0;
    await Promise.all(
      ids.map((id) =>
        engine.warm([id]).then(() => {
          done += 1;
          step(t('boot.sounds'), 45 + Math.round((40 * done) / ids.length));
        })
      )
    );
  }

  step(t('boot.fonts'), 88);
  if (document.fonts?.ready) await Promise.race([document.fonts.ready.then(() => undefined), sleep(300)]);

  step(t('boot.ready'), 96);
  await frame(); // let the real UI paint underneath before the splash fades
}

let finished = false;

export async function finishBoot(): Promise<void> {
  const boot = api();
  if (!boot || finished) return;
  finished = true;

  const cfg = boot.config ?? { mode: 'overlay' as SplashMode, minMs: MIN_MS, maxMs: MAX_MS, enabled: true };
  const windowMode = cfg.mode === 'window';
  // Keep native steps sequential so labels never arrive out of order.
  let chain: Promise<unknown> = Promise.resolve();
  const step: BootApi['step'] = (text, pct) => {
    if (windowMode) chain = chain.then(() => call('splash_step', { text, pct }));
    else boot.step(text, pct);
  };

  await Promise.race([warmUp(step), sleep(cfg.maxMs)]);

  if (windowMode) {
    boot.done();
    await chain;
    // Rust holds the splash until min_ms, then shows the main window.
    await call('splash_ready');
    return;
  }
  if (cfg.enabled) {
    const elapsed = performance.now() - boot.start;
    if (elapsed < cfg.minMs) await sleep(cfg.minMs - elapsed);
  }
  boot.done();
}
