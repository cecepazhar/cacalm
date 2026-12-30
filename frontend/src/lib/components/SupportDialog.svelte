<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '$lib/i18n/index.svelte';
  import { DONATION, SUPPORT_LINKS, openExternal } from '$lib/brand';
  import { closeSupportDialog, getSupport } from '$lib/stores/support.svelte';

  const support = getSupport();

  let copied = $state(false);
  let showQris = $state(false);

  // QRIS starts hidden every time the dialog opens.
  $effect(() => {
    if (!support.open) showQris = false;
  });

  async function copyBtc() {
    await navigator.clipboard.writeText(DONATION.btc.address);
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }

  function handleKeydown(e: KeyboardEvent) {
    if (support.open && e.key === 'Escape') {
      e.stopPropagation();
      closeSupportDialog();
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if support.open}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    class="fixed inset-0 z-[90] flex items-center justify-center bg-black/65 p-4"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) closeSupportDialog();
    }}
  >
    <div
      class="w-[min(94vw,460px)] {showQris ? 'md:w-[min(96vw,980px)]' : 'md:w-[min(96vw,740px)]'} max-h-[92vh] overflow-y-auto rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface)] shadow-2xl"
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
          onclick={closeSupportDialog}
          aria-label={t('dialogs.close')}
          class="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--ca-text-muted)] hover:text-[var(--ca-text-primary)] hover:bg-[var(--ca-surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ca-brand)]"
        >
          <Icon name="x" size={16} />
        </button>
      </div>

      <div class="p-5 grid gap-4 {showQris
          ? 'md:grid-cols-[minmax(0,1fr)_250px_230px]'
          : 'md:grid-cols-[minmax(0,1fr)_230px]'} md:items-start">
        <div class="space-y-3">
        <div class="flex items-center gap-3">
          <img
            src="/avatar.png"
            alt={DONATION.founder.name}
            width="64"
            height="64"
            class="w-16 h-16 shrink-0 rounded-full object-cover bg-white border border-[var(--ca-border)]"
          />
          <div class="min-w-0">
            <div class="text-sm font-semibold">{DONATION.founder.name}</div>
            <div class="text-xs text-[var(--ca-text-muted)]">{DONATION.founder.title}</div>
          </div>
        </div>
        <p class="text-sm text-[var(--ca-text-secondary)]">{t('support.intro')}</p>
        {#each SUPPORT_LINKS as link (link.id)}
          <button
            type="button"
            onclick={() => void openExternal(link.url)}
            class="w-full flex items-center gap-3 rounded-xl p-3 text-left border border-[var(--ca-border)] hover:border-[var(--ca-brand)]/50 hover:bg-[var(--ca-surface-subtle)]/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ca-brand)]"
          >
            <span class="w-9 h-9 shrink-0 rounded-lg flex items-center justify-center bg-[var(--ca-brand)]/12 text-[var(--ca-brand)]">
              <Icon name={link.icon} size={17} />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-sm font-semibold">{link.name}</span>
              <span class="block text-xs text-[var(--ca-text-muted)] truncate">{t(`support.${link.id}`)}</span>
            </span>
            <Icon name="external" size={15} class="text-[var(--ca-text-muted)]" />
          </button>
        {/each}
        {#if DONATION.qris.show}
          <button
            type="button"
            aria-expanded={showQris}
            onclick={() => (showQris = !showQris)}
            class="w-full flex items-center gap-3 rounded-xl p-3 text-left border border-[var(--ca-border)] hover:border-[var(--ca-brand)]/50 hover:bg-[var(--ca-surface-subtle)]/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ca-brand)]"
          >
            <span class="w-9 h-9 shrink-0 rounded-lg flex items-center justify-center bg-[var(--ca-brand)]/12 text-[var(--ca-brand)]">
              <Icon name="heart" size={17} />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-sm font-semibold">QRIS</span>
              <span class="block text-xs text-[var(--ca-text-muted)] truncate">{t('support.qris')}</span>
            </span>
            <span class="text-xs text-[var(--ca-text-muted)]">{showQris ? t('support.hide') : t('support.show')}</span>
          </button>
        {/if}
        <p class="text-xs text-[var(--ca-text-muted)]">{t('support.note')}</p>
        </div>
        {#if DONATION.qris.show && showQris}
          <figure class="rounded-xl border border-[var(--ca-border)] p-3 text-center">
            <img
              src="/qris.png"
              alt="QRIS {DONATION.qris.merchant}"
              class="mx-auto w-full max-w-[260px] rounded-lg bg-white"
            />
            <figcaption class="mt-2 text-xs text-[var(--ca-text-muted)]">{t('support.qris')}</figcaption>
          </figure>
        {/if}
        {#if DONATION.btc.show}
          <figure class="rounded-xl border border-[var(--ca-border)] p-3 text-center">
            <figcaption class="mb-2 text-xs font-semibold">{t('support.btc')}</figcaption>
            <img src="/btc.png" alt="QR {DONATION.btc.address}" class="mx-auto w-full max-w-[180px] rounded-lg bg-white" />
            <code class="mt-2 block break-all text-[11px] text-[var(--ca-text-muted)] select-all">{DONATION.btc.address}</code>
            <button
              type="button"
              onclick={() => void copyBtc()}
              class="mt-2 rounded-full px-3 py-1.5 text-xs border border-[var(--ca-border)] hover:bg-[var(--ca-surface-subtle)]/60"
            >
              {copied ? t('support.copied') : t('support.copy')}
            </button>
          </figure>
        {/if}
      </div>
    </div>
  </div>
{/if}
