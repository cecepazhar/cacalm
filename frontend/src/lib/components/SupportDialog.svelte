<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '$lib/i18n/index.svelte';
  import { SUPPORT_LINKS, openExternal } from '$lib/brand';
  import { closeSupportDialog, getSupport } from '$lib/stores/support.svelte';

  const support = getSupport();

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
          onclick={closeSupportDialog}
          aria-label={t('dialogs.close')}
          class="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--ca-text-muted)] hover:text-[var(--ca-text-primary)] hover:bg-[var(--ca-surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ca-brand)]"
        >
          <Icon name="x" size={16} />
        </button>
      </div>

      <div class="p-5 space-y-3">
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
        <p class="text-xs text-[var(--ca-text-muted)]">{t('support.note')}</p>
      </div>
    </div>
  </div>
{/if}
