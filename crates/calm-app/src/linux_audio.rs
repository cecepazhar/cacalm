//! Linux audio output selection for WebKitGTK.
//!
//! WebKitGTK plays Web Audio through GStreamer's `autoaudiosink`, which prefers
//! `pulsesink`. On Bluetooth outputs that sink went silent after a few seconds:
//! the stream stayed open but carried only zeros. `pipewiresink` does not, so
//! raise its rank above `pulsesink` (266). It is only a preference: where the
//! plugin or the PipeWire daemon is missing, `autoaudiosink` tries the next sink.

const RANK_VAR: &str = "GST_PLUGIN_FEATURE_RANK";
const SINK: &str = "pipewiresink";
const PREFERENCE: &str = "pipewiresink:512";

/// New value for `GST_PLUGIN_FEATURE_RANK`, or `None` when the user already
/// ranks `pipewiresink` themselves and their choice must be kept.
fn rank_with_pipewire(current: Option<&str>) -> Option<String> {
    let current = current.unwrap_or("").trim();
    if current.is_empty() {
        return Some(PREFERENCE.to_string());
    }
    let already_ranked = current
        .split(',')
        .any(|entry| entry.split(':').next().unwrap_or("").trim() == SINK);
    (!already_ranked).then(|| format!("{current},{PREFERENCE}"))
}

/// Prefer `pipewiresink`. The WebKit web process inherits the environment, so
/// this must run at the very start of `main`, before any thread is spawned.
pub fn prefer_pipewire_sink() {
    let current = std::env::var(RANK_VAR).ok();
    if let Some(value) = rank_with_pipewire(current.as_deref()) {
        // SAFETY: called first thing in `main`, while the process is single-threaded.
        unsafe { std::env::set_var(RANK_VAR, value) };
    }
}

#[cfg(test)]
mod tests {
    use super::rank_with_pipewire;

    #[test]
    fn sets_preference_when_unset() {
        assert_eq!(rank_with_pipewire(None).as_deref(), Some("pipewiresink:512"));
        assert_eq!(rank_with_pipewire(Some(" ")).as_deref(), Some("pipewiresink:512"));
    }

    #[test]
    fn keeps_other_user_ranks() {
        assert_eq!(
            rank_with_pipewire(Some("vah264dec:NONE")).as_deref(),
            Some("vah264dec:NONE,pipewiresink:512")
        );
    }

    #[test]
    fn respects_explicit_user_choice() {
        assert_eq!(rank_with_pipewire(Some("a:1, pipewiresink:NONE")), None);
    }
}
