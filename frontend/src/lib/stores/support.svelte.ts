// Shared open state for the support/donation dialog. The sidebar and the
// About page both open the same dialog instance mounted in +layout.svelte.
const state = $state<{ open: boolean }>({ open: false });

export function getSupport() {
  return state;
}

export function openSupportDialog() {
  state.open = true;
}

export function closeSupportDialog() {
  state.open = false;
}
