// Opt-in "new version available" check, and installing it on request. Off by default: CACalm stays offline unless
// the user turns this on or presses "Check now" (see crates/calm-app/src/updates.rs).
import { isTauri } from '$lib/env';

const AUTO_KEY = 'cacalm_update_check';
const LAST_KEY = 'cacalm_update_last';
const DAY = 24 * 60 * 60 * 1000;

export interface UpdateInfo {
  version: string;
  url: string;
  /** This copy can install the release itself; otherwise `url` is opened. */
  installable: boolean;
}

const state = $state({
  /** False in the browser, on mobile and in the Microsoft Store version. */
  supported: false,
  auto: false,
  status: 'idle' as 'idle' | 'checking' | 'current' | 'failed',
  available: null as UpdateInfo | null,
  installing: false,
  /** Download progress 0-100, or null when the size is unknown. */
  percent: null as number | null,
  installFailed: false,
});

export function getUpdates() {
  return state;
}

async function invoke<T>(cmd: string): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd);
}

export async function checkNow(): Promise<void> {
  if (!state.supported || state.status === 'checking' || state.installing) return;
  state.status = 'checking';
  try {
    state.available = await invoke<UpdateInfo | null>('check_for_update');
    state.status = 'current';
    localStorage.setItem(LAST_KEY, String(Date.now()));
  } catch (e) {
    console.warn('update check failed', e);
    state.status = 'failed';
  }
}

/** Downloads, verifies and installs the release, then CACalm restarts itself. */
export async function installUpdate(): Promise<void> {
  if (!state.available?.installable || state.installing) return;
  state.installing = true;
  state.installFailed = false;
  state.percent = null;
  try {
    const { invoke, Channel } = await import('@tauri-apps/api/core');
    const onProgress = new Channel<{ downloaded: number; total: number | null }>();
    onProgress.onmessage = ({ downloaded, total }) => {
      state.percent = total ? Math.min(100, Math.floor((downloaded / total) * 100)) : null;
    };
    await invoke('install_update', { onProgress });
  } catch (e) {
    console.warn('update install failed', e);
    state.installFailed = true;
    state.installing = false;
  }
}

export function setAutoCheck(on: boolean) {
  state.auto = on;
  try {
    localStorage.setItem(AUTO_KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (on) void checkNow();
}

/** Called once at startup; contacts GitHub at most once a day, and only if opted in. */
export async function initUpdates() {
  if (!isTauri()) return;
  state.supported = await invoke<boolean>('update_check_supported').catch(() => false);
  try {
    state.auto = localStorage.getItem(AUTO_KEY) === '1';
    const last = Number(localStorage.getItem(LAST_KEY)) || 0;
    if (state.auto && Math.abs(Date.now() - last) > DAY) void checkNow();
  } catch {
    /* ignore */
  }
}
