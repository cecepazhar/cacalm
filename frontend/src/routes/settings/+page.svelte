<script lang="ts">
  import { onMount } from 'svelte';
  import { LanguageSwitcher, ThemeSwitcher } from '@cecepazhar/caui';
  import Icon from '$lib/components/Icon.svelte';
  import PageHeader from '$lib/components/PageHeader.svelte';
  import { getProfile, setName } from '$lib/stores/profile.svelte';
  import { exportBackup, pickBackup, restoreBackup, type Backup } from '$lib/backup';
  import { showToast } from '$lib/toast';
  import { checkNow, getUpdates, installUpdate, setAutoCheck } from '$lib/stores/updates.svelte';
  import { openExternal } from '$lib/brand';
  import { isTauri } from '$lib/env';
  import { t, getLocale, setLocale } from '$lib/i18n/index.svelte';
  import { getTimerPrefs, setChime } from '$lib/stores/timer.svelte';

  interface AppSettings {
    tray_enabled: boolean;
    shortcuts_enabled: boolean;
    minimize_to_tray: boolean;
    shortcut_timer_toggle: string;
    shortcut_open_app: string;
  }

  const prefs = getTimerPrefs();
  const profile = getProfile();
  const updates = getUpdates();
  let nameDraft = $state(profile.name);
  let pending = $state<Backup | null>(null);

  async function doExport() {
    try {
      if (await exportBackup()) showToast(t('backup.exported'), 'success');
    } catch (e) {
      console.error(e);
      showToast(t('backup.failed'), 'error');
    }
  }

  async function doPick() {
    try {
      pending = await pickBackup();
    } catch (e) {
      console.error(e);
      showToast(t('backup.invalid'), 'error');
    }
  }

  let settings = $state<AppSettings>({
    tray_enabled: true,
    shortcuts_enabled: true,
    minimize_to_tray: true,
    shortcut_timer_toggle: 'Ctrl+Alt+C',
    shortcut_open_app: 'Ctrl+Alt+L',
  });
  let isLoaded = $state(false);
  /** Null while unknown or unsupported. 'blocked' = turned off in Windows itself. */
  let autostart = $state<'on' | 'off' | 'blocked' | null>(null);

  onMount(() => {
    let unlisten: (() => void) | undefined;
    (async () => {
      if (!isTauri()) {
        isLoaded = true;
        return;
      }
      const { invoke } = await import('@tauri-apps/api/core');
      const { listen } = await import('@tauri-apps/api/event');
      try {
        settings = await invoke<AppSettings>('get_settings');
      } catch (e) {
        console.error('Failed to load settings:', e);
      } finally {
        isLoaded = true;
      }
      autostart = await invoke<typeof autostart>('autostart_status').catch(() => null);
      unlisten = await listen<{ tray_enabled: boolean; shortcuts_enabled: boolean }>('settings-updated', (event) => {
        settings.tray_enabled = event.payload.tray_enabled;
        settings.shortcuts_enabled = event.payload.shortcuts_enabled;
      });
    })();
    return () => unlisten?.();
  });

  async function saveSettings() {
    if (!isTauri()) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('update_settings', { newSettings: settings });
      showToast(t('settings.saveSuccess'), 'success');
    } catch (e) {
      console.error('Failed to save settings:', e);
      showToast(t('settings.saveFailed'), 'error');
    }
  }

  async function toggleTray() {
    settings.tray_enabled = !settings.tray_enabled;
    settings.minimize_to_tray = settings.tray_enabled;
    await saveSettings();
  }

  async function toggleAutostart() {
    const on = autostart !== 'on';
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      autostart = await invoke<typeof autostart>('set_autostart', { on });
      if (on === (autostart === 'on')) showToast(t('settings.saveSuccess'), 'success');
    } catch (e) {
      console.error('Failed to change autostart:', e);
      showToast(t('settings.saveFailed'), 'error');
    }
  }

  async function toggleShortcuts() {
    settings.shortcuts_enabled = !settings.shortcuts_enabled;
    await saveSettings();
  }

  function validateShortcut(value: string): boolean {
    const parts = value
      .split('+')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length < 2) return false;
    const mods = ['ctrl', 'control', 'alt', 'shift', 'cmd', 'cmdorcontrol', 'super', 'meta'];
    return parts.some((p) => mods.includes(p.toLowerCase())) && parts.some((p) => !mods.includes(p.toLowerCase()));
  }

  async function commitShortcut(value: string) {
    if (!validateShortcut(value)) {
      showToast(t('settings.invalidShortcut'), 'error');
      return;
    }
    await saveSettings();
  }
</script>

{#snippet toggle(on: boolean, onclick: () => void, label: string)}
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    {onclick}
    class="relative w-11 h-6 rounded-full transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ca-brand)] {on
      ? 'bg-[var(--ca-brand)]'
      : 'bg-[var(--ca-surface-subtle)]'}"
  >
    <span class="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform {on ? 'translate-x-5' : ''}"></span>
  </button>
{/snippet}

{#snippet header(icon: string, title: string, desc: string)}
  <div class="flex items-center gap-3">
    <span class="w-10 h-10 rounded-xl flex items-center justify-center bg-[var(--ca-brand)]/10 text-[var(--ca-brand)]">
      <Icon name={icon} size={18} />
    </span>
    <div>
      <h2 class="text-sm font-semibold">{title}</h2>
      <p class="text-xs text-[var(--ca-text-muted)]">{desc}</p>
    </div>
  </div>
{/snippet}

<div class="calm-page">
  <PageHeader icon="settings" title={t('settings.title')} subtitle={t('settings.subtitle')} />

  <div class="grid gap-5 xl:grid-cols-2 items-start">

  <!-- Profile -->
  <section class="calm-card p-5 space-y-4">
    {@render header('heart', t('profile.title'), t('profile.desc'))}
    <form
      class="flex gap-2"
      onsubmit={(e) => {
        e.preventDefault();
        setName(nameDraft);
        showToast(t('settings.saveSuccess'), 'success');
      }}
    >
      <input
        type="text"
        bind:value={nameDraft}
        maxlength="40"
        placeholder={t('profile.placeholder')}
        aria-label={t('profile.name')}
        class="flex-1 rounded-xl bg-[var(--ca-surface-subtle)]/50 border border-[var(--ca-border)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--ca-brand)] select-text"
      />
      <button type="submit" class="rounded-xl px-4 py-2 text-sm font-semibold bg-[var(--ca-brand)] text-white hover:brightness-110">{t('dialogs.save')}</button>
    </form>
    <p class="text-xs text-[var(--ca-text-muted)]">{t('profile.preview', { greeting: t('greeting.morning') + (nameDraft.trim() ? ', ' + nameDraft.trim() + '!' : '') })}</p>
  </section>

  <!-- Appearance -->
  <section class="calm-card p-5 space-y-4">
    {@render header('sparkles', t('settings.appearanceTitle'), t('settings.appearanceDesc'))}
    <div class="grid sm:grid-cols-2 gap-3">
      <div class="flex items-center justify-between rounded-xl bg-[var(--ca-surface-subtle)]/50 px-4 py-3">
        <span class="text-sm">{t('settings.theme')}</span>
        <ThemeSwitcher showAccentPicker={false} size="sm" />
      </div>
      <div class="flex items-center justify-between rounded-xl bg-[var(--ca-surface-subtle)]/50 px-4 py-3">
        <span class="text-sm">{t('settings.language')}</span>
        <LanguageSwitcher compact value={getLocale()} onchange={(code) => setLocale(code as 'en' | 'id')} size="sm" />
      </div>
    </div>
  </section>

  <!-- Sound -->
  <section class="calm-card p-5 space-y-4">
    {@render header('bell', t('settings.soundTitle'), t('settings.soundDesc'))}
    <div class="flex items-center justify-between gap-4 rounded-xl bg-[var(--ca-surface-subtle)]/50 px-4 py-3">
      <span class="text-sm">{t('settings.chime')}</span>
      {@render toggle(prefs.chime, () => setChime(!prefs.chime), t('settings.chime'))}
    </div>
  </section>

  <!-- Backup & import -->
  <section class="calm-card p-5 space-y-4">
    {@render header('save', t('backup.title'), t('backup.desc'))}
    <div class="flex flex-wrap gap-2">
      <button type="button" onclick={doExport} class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold bg-[var(--ca-brand)] text-white hover:brightness-110">
        <Icon name="download" size={15} />
        {t('backup.export')}
      </button>
      <button type="button" onclick={doPick} class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold border border-[var(--ca-border)] hover:bg-[var(--ca-surface-subtle)]/60">
        <Icon name="upload" size={15} />
        {t('backup.import')}
      </button>
    </div>
    <p class="text-xs text-[var(--ca-text-muted)]">{t('backup.note')}</p>
    {#if pending}
      <div class="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3" role="alert">
        <p class="text-sm">{t('backup.confirm', { date: new Date(pending.exportedAt).toLocaleString(), version: pending.appVersion, count: Object.keys(pending.local).length })}</p>
        <div class="flex gap-2">
          <button type="button" onclick={() => pending && restoreBackup(pending)} class="rounded-xl px-4 py-2 text-sm font-semibold bg-amber-500 text-black hover:brightness-110">{t('backup.restore')}</button>
          <button type="button" onclick={() => (pending = null)} class="rounded-xl px-4 py-2 text-sm border border-[var(--ca-border)]">{t('dialogs.cancel')}</button>
        </div>
      </div>
    {/if}
  </section>

  {#if isTauri()}
    <!-- Background playback -->
    <section class="calm-card p-5 space-y-4">
      <div class="flex items-center justify-between gap-4">
        {@render header('moon', t('settings.trayTitle'), t('settings.trayDesc'))}
        {@render toggle(settings.tray_enabled, toggleTray, t('settings.enableTray'))}
      </div>
      <p class="text-xs text-[var(--ca-text-secondary)]">
        {settings.tray_enabled ? t('settings.trayOn') : t('settings.trayOff')}
      </p>
    </section>

    {#if autostart}
      <!-- Start with the computer -->
      <section class="calm-card p-5 space-y-4">
        <div class="flex items-center justify-between gap-4">
          {@render header('power', t('autostart.title'), t('autostart.desc'))}
          {@render toggle(autostart === 'on', toggleAutostart, t('autostart.title'))}
        </div>
        <p class="text-xs text-[var(--ca-text-secondary)]" aria-live="polite">
          {#if autostart === 'blocked'}
            {t('autostart.blocked')}
          {:else if autostart === 'off'}
            {t('autostart.off')}
          {:else}
            {settings.tray_enabled ? t('autostart.onTray') : t('autostart.onWindow')}
          {/if}
        </p>
      </section>
    {/if}

    <!-- Shortcuts -->
    <section class="calm-card p-5 space-y-4">
      <div class="flex items-center justify-between gap-4">
        {@render header('keyboard', t('settings.shortcutsTitle'), t('settings.shortcutsDesc'))}
        {@render toggle(settings.shortcuts_enabled, toggleShortcuts, t('settings.enableShortcuts'))}
      </div>
      {#if settings.shortcuts_enabled && isLoaded}
        <div class="grid sm:grid-cols-2 gap-3">
          <label class="space-y-1.5 block">
            <span class="text-xs text-[var(--ca-text-secondary)]">{t('settings.timerToggleShortcut')}</span>
            <input
              type="text"
              bind:value={settings.shortcut_timer_toggle}
              onblur={() => commitShortcut(settings.shortcut_timer_toggle)}
              class="w-full rounded-xl bg-[var(--ca-surface-subtle)]/50 border border-[var(--ca-border)] px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[var(--ca-brand)] select-text"
              placeholder="Ctrl+Alt+C"
            />
          </label>
          <label class="space-y-1.5 block">
            <span class="text-xs text-[var(--ca-text-secondary)]">{t('settings.openAppShortcut')}</span>
            <input
              type="text"
              bind:value={settings.shortcut_open_app}
              onblur={() => commitShortcut(settings.shortcut_open_app)}
              class="w-full rounded-xl bg-[var(--ca-surface-subtle)]/50 border border-[var(--ca-border)] px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[var(--ca-brand)] select-text"
              placeholder="Ctrl+Alt+L"
            />
          </label>
        </div>
        <p class="text-[11px] text-[var(--ca-text-muted)]">{t('settings.shortcutExample')}</p>
      {/if}
    </section>
  {/if}

  {#if updates.supported}
    <!-- New versions (opt-in, the only feature that uses the internet) -->
    <section id="updates" class="calm-card p-5 space-y-4">
      {@render header('download', t('updates.title'), t('updates.desc'))}
      <div class="flex items-center justify-between gap-4 rounded-xl bg-[var(--ca-surface-subtle)]/50 px-4 py-3">
        <span class="text-sm">{t('updates.auto')}</span>
        {@render toggle(updates.auto, () => setAutoCheck(!updates.auto), t('updates.auto'))}
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <button type="button" onclick={() => void checkNow()} disabled={updates.status === 'checking' || updates.installing} class="rounded-xl px-4 py-2 text-sm font-semibold border border-[var(--ca-border)] hover:bg-[var(--ca-surface-subtle)]/60 disabled:opacity-50">
          {updates.status === 'checking' ? t('updates.checking') : t('updates.now')}
        </button>
        <span class="text-sm text-[var(--ca-text-secondary)]" aria-live="polite">
          {#if updates.available}
            {t('updates.available', { version: updates.available.version })}
            {#if updates.installing}
              {updates.percent === null ? t('updates.preparing') : updates.percent < 100 ? t('updates.downloading', { percent: updates.percent }) : t('updates.installing')}
            {:else if updates.available.installable}
              <button type="button" class="ml-1 font-semibold text-[var(--ca-brand)] hover:underline" onclick={() => void installUpdate()}>{t('updates.install')}</button>
            {/if}
            <button type="button" class="ml-1 font-semibold text-[var(--ca-brand)] hover:underline" onclick={() => updates.available && void openExternal(updates.available.url)}>{t('updates.open')}</button>
          {:else if updates.status === 'current'}
            {t('updates.current')}
          {:else if updates.status === 'failed'}
            {t('updates.failed')}
          {/if}
        </span>
      </div>
      {#if updates.installFailed}
        <p class="text-xs text-[var(--ca-danger)]" role="alert">{t('updates.installFailed')}</p>
      {/if}
      <p class="text-xs text-[var(--ca-text-muted)]">{t('updates.note')}</p>
    </section>
  {/if}
  </div>
</div>
