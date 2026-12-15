<script lang="ts">
  import { onDestroy } from 'svelte';
  import { base } from '$app/paths';
  import Icon from './Icon.svelte';
  import { t } from '$lib/i18n/index.svelte';
  import { BRAND, openExternal } from '$lib/brand';
  import { closeSupportDialog, getSupport } from '$lib/stores/support.svelte';

  const support = getSupport();
  let copied = $state(false);
  let copyFailed = $state(false);
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;

  function close() {
    closeSupportDialog();
  }

  function handleKeydown(e: KeyboardEvent) {
    if (support.open && e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  }

  async function copyNumber() {
    const value = t('support.accountNumber');
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        ok = true;
      }
    } catch {
      // Older WebViews may block the async Clipboard API; fall back below.
    }
    if (!ok) {
      try {
        const input = document.createElement('textarea');
        input.value = value;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        ok = document.execCommand('copy');
        input.remove();
      } catch {
        ok = false;
      }
    }
    copied = ok;
    copyFailed = !ok;
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      copied = false;
      copyFailed = false;
    }, 2000);
  }

  onDestroy(() => clearTimeout(feedbackTimer));
</script>

<svelte:window onkeydown={handleKeydown} />

{#if support.open}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    class="fixed inset-0 z-[90] flex items-center justify-center bg-black/65 p-4"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) close();
    }}
  >
    <div
      class="w-[min(94vw,460px)] max-h-[92vh] overflow-y-auto rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface)] shadow-2xl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="support-title"
    >
      <div class="flex items-center justify-between gap-3 border-b border-[var(--ca-border)]/60 px-5 py-4">
        <h2 id="support-title" class="flex items-center gap-2.5 text-base font-semibold">
          <span class="w-8 h-8 rounded-xl flex items-center justify-center bg-[var(--ca-brand)]/12 text-[var(--ca-brand)]">
            <Icon name="heart" size={17} />
          </span>
          {t('support.title')}
        </h2>
        <!-- svelte-ignore a11y_autofocus -->
        <button
          type="button"
          autofocus
          onclick={close}
          aria-label={t('dialogs.close')}
          class="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--ca-text-muted)] hover:text-[var(--ca-text-primary)] hover:bg-[var(--ca-surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ca-brand)]"
        >
          <Icon name="x" size={16} />
        </button>
      </div>

      <!-- Primary option: QRIS -->
      <section class="px-5 pt-5 pb-4 space-y-2.5 text-center">
        <div class="text-[11px] font-semibold uppercase tracking-wide text-[var(--ca-brand)]">{t('support.qrisTitle')}</div>
        <p class="text-xs text-[var(--ca-text-secondary)]">{t('support.qrisCaption')}</p>
        <div class="mx-auto w-[min(100%,272px)] rounded-xl border border-[var(--ca-border)] bg-white p-2">
          <img
            src={`${base}/qris-bsi.webp`}
            alt={t('support.qrisAlt')}
            width="528"
            height="528"
            class="w-full h-auto rounded-lg"
          />
        </div>
      </section>

      <!-- Secondary option: bank transfer -->
      <section class="mx-5 mb-4 rounded-xl border border-[var(--ca-border)]/70 bg-[var(--ca-surface-subtle)]/40 p-4 space-y-3">
        <div class="flex items-center gap-2 text-sm font-semibold">
          <span class="w-8 h-8 rounded-lg flex items-center justify-center bg-[var(--ca-info)]/15 text-[var(--ca-info)]">
            <Icon name="home" size={16} />
          </span>
          {t('support.bank')}
        </div>
        <div class="space-y-1">
          <div class="calm-label">{t('support.accountLabel')}</div>
          <div class="text-lg font-mono font-semibold tracking-wide tabular-nums break-all">
            {t('support.accountNumber')}
          </div>
          <div class="text-xs text-[var(--ca-text-muted)]">
            {t('support.accountHolderPrefix')} {t('support.accountHolder')}
          </div>
        </div>
        <div class="flex items-center gap-3">
          <button
            type="button"
            onclick={copyNumber}
            class="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold bg-[var(--ca-brand)] text-white hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ca-brand)]"
          >
            <Icon name={copied ? 'check' : 'save'} size={14} />
            {copied ? t('support.copied') : t('support.copy')}
          </button>
          {#if copyFailed}
            <span class="text-[11px] text-[var(--ca-danger)]">{t('support.copyFailed')}</span>
          {/if}
        </div>
      </section>

      <!-- Tertiary option: keep the existing GitHub Sponsors link -->
      <div class="mx-5 mb-4">
        <button
          type="button"
          onclick={() => void openExternal(BRAND.supportUrl)}
          class="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-medium border border-[var(--ca-border)] text-[var(--ca-text-secondary)] hover:text-[var(--ca-text-primary)] hover:bg-[var(--ca-surface-subtle)]/60 transition-colors"
        >
          <Icon name="github" size={15} />
          {t('support.sponsorsOption')}
          <Icon name="external" size={13} />
        </button>
      </div>

      <p class="mx-5 mb-5 rounded-lg bg-[var(--ca-warning)]/10 px-3 py-2.5 text-[11px] leading-relaxed text-[var(--ca-text-secondary)]">
        {t('support.note')}
      </p>
    </div>
  </div>
{/if}
