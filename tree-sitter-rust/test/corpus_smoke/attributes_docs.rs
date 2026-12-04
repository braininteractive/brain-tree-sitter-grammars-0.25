//! Crate-level inner doc comment.
//! Second line of the inner doc comment.
#![allow(clippy::needless_return)]
#![warn(missing_docs, unsafe_op_in_unsafe_fn)]
#![cfg_attr(not(test), no_std)]

/*! Inner block doc comment. */

/// Outer line doc comment on a struct.
///
/// # Examples
///
/// ```
/// let c = Config::default();
/// ```
#[derive(Debug, Clone, Default, PartialEq, Eq, Hash)]
#[non_exhaustive]
pub struct Config {
    /// Field doc.
    pub name: String,
    #[cfg(feature = "verbose")]
    pub verbose: bool,
    // A plain line comment.
    pub retries: u8,
}

/** Outer block doc comment on a function. */
#[inline(always)]
#[must_use = "the result should be used"]
#[deprecated(since = "1.2.0", note = "use `run_v2` instead")]
pub fn run(config: &Config) -> bool {
    /* A plain block comment /* with a nested block comment */ inside. */
    !config.name.is_empty()
}

#[cfg(all(target_os = "linux", any(target_arch = "x86_64", target_arch = "aarch64")))]
mod linux_only {
    #![allow(dead_code)]

    #[test]
    #[ignore = "slow"]
    fn slow_test() {}
}

#[doc = "Doc via attribute."]
#[doc(hidden)]
#[derive(Default)]
pub enum Mode {
    #[default]
    Fast,
    Slow = 10,
}

#[cfg_attr(feature = "serde", derive(serde::Serialize), serde(rename_all = "camelCase"))]
pub struct Wire {
    #[cfg_attr(feature = "serde", serde(default))]
    pub id: u64,
}

#[repr(u8)]
#[allow(non_camel_case_types)]
pub enum Small {
    a = 1,
    b = 2,
}
