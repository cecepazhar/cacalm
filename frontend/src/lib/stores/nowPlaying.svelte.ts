// The name of what is playing: used by the player bar and the Windows media controls.
import { SOUND_BY_ID, SCENES, loc } from '$lib/audio/catalog';
import { getLocale } from '$lib/i18n/index.svelte';
import { MODES } from '$lib/modes/catalog';
import { getMixer, nameOfCustom } from '$lib/stores/mixer.svelte';

/** Empty when no sound is selected. Reactive when read inside an effect or derived. */
export function nowPlayingTitle(): string {
  const mixer = getMixer();
  if (mixer.selected.length === 0) return '';
  const named =
    SCENES.find((s) => s.id === mixer.sceneId) ?? MODES.find((m) => 'mode:' + m.id === mixer.sceneId);
  if (named) return loc(named.name, getLocale());
  const user = mixer.userMixes.find((m) => m.id === mixer.sceneId);
  if (user) return user.name;
  const names = mixer.selected.slice(0, 3).map((id) => {
    const sound = SOUND_BY_ID.get(id);
    return sound ? loc(sound.name, getLocale()) : nameOfCustom(id);
  });
  const more = mixer.selected.length - 3;
  return names.join(' · ') + (more > 0 ? ` +${more}` : '');
}
