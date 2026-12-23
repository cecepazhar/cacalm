// Opt-in "new version available" check. Off by default: CACalm stays offline unless
// the user turns this on or presses "Check now" (see crates/calm-app/src/updates.rs).
import { isTauri } from '$lib/env';

const AUTO_KEY = 'cacalm_update_check';
const LAST_KEY = 'cacalm_update_last';
const DAY = 24 * 60 * 60 * 1000;

export interface UpdateInfo {
  version: string;
  url: string;
}

const state = $state({
  /** False in the browser, on mobile and in the Microsoft Store version. */
  supported: false,
  auto: false,
  status: 'idle' as 'idle' | 'checking' | 'current' | 'failed',
  available: null as UpdateInfo | null,
});

export function getUpdates() {
  return state;
}

async function invoke<T>(cmd: string): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd);
}

export async function checkNow(): Promise<void> {
  if (!state.supported || state.status === 'checking') return;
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
