//! The addresses another app may use to drive CACalm. Exact matches only: no parameters,
//! and anything else is ignored.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Remote {
    Open,
    Play,
    Pause,
}

/// The scheme every remote address starts with.
pub const SCHEME: &str = "cacalm:";

pub fn parse(address: &str) -> Option<Remote> {
    match address {
        "cacalm://open" => Some(Remote::Open),
        "cacalm://play" => Some(Remote::Play),
        "cacalm://pause" => Some(Remote::Pause),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_three_addresses_do_anything() {
        assert_eq!(parse("cacalm://open"), Some(Remote::Open));
        assert_eq!(parse("cacalm://play"), Some(Remote::Play));
        assert_eq!(parse("cacalm://pause"), Some(Remote::Pause));
        for other in [
            "cacalm://play?x=1",
            "cacalm://hapus",
            "cacalm://play/../quit",
            "CACALM://PLAY",
            "cacalm://",
            "play",
        ] {
            assert_eq!(parse(other), None, "{other}");
        }
    }
}
