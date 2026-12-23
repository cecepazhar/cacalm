// Small bridges to the desktop shell (with browser fallbacks) shared by the
// full-screen modes.
import { isTauri } from '$lib/env';

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

/** Full screen on/off. Failures are ignored: the mode still works in a window. */
export async function setFullscreen(on: boolean): Promise<void> {
  try {
    if (isTauri()) await invoke('window_set_fullscreen', { fullscreen: on });
    else if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen?.();
    else if (!on && document.fullscreenElement) await document.exitFullscreen?.();
  } catch {
    /* not supported */
  }
}

let wanted = false;
let lock: WakeLockSentinel | null = null;

async function applyWebLock() {
  try {
    if (wanted && !lock && document.visibilityState === 'visible') {
      const got = await navigator.wakeLock.request('screen');
      if (!wanted) return void got.release();
      lock = got;
      got.addEventListener('release', () => {
        if (lock === got) lock = null;
      });
    } else if (!wanted && lock) {
      const held = lock;
      lock = null;
      await held.release();
    }
  } catch {
    /* not supported or refused (e.g. battery saver) */
  }
}

// The browser drops a wake lock whenever the page is hidden; take it again after.
const onVisible = () => void applyWebLock();

/** Keeps the screen on (or lets it sleep normally again). Safe to call repeatedly. */
export async function setKeepAwake(on: boolean): Promise<void> {
  if (wanted === on) return;
  wanted = on;
  if (isTauri()) {
    const native = await invoke<boolean>('set_keep_awake', { awake: on }).catch(() => false);
    if (native) return;
  }
  if (on) document.addEventListener('visibilitychange', onVisible);
  else document.removeEventListener('visibilitychange', onVisible);
  await applyWebLock();
}
