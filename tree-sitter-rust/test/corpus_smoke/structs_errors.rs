//! Ordinary application code: structs, impls, errors, Display, From, tests.

use std::error::Error;
use std::fmt;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug)]
pub enum ConfigError {
    Io(std::io::Error),
    Parse { line: usize, message: String },
    Missing(&'static str),
}

impl fmt::Display for ConfigError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io(e) => write!(f, "io error: {e}"),
            Self::Parse { line, message } => write!(f, "line {line}: {message}"),
            Self::Missing(key) => write!(f, "missing key `{key}`"),
        }
    }
}

impl Error for ConfigError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::Io(e) => Some(e),
            _ => None,
        }
    }
}

impl From<std::io::Error> for ConfigError {
    fn from(e: std::io::Error) -> Self {
        Self::Io(e)
    }
}

#[derive(Debug, Default, Clone)]
pub struct Settings {
    pub root: PathBuf,
    pub port: u16,
    pub tags: Vec<String>,
}

impl Settings {
    pub fn load(path: impl AsRef<Path>) -> Result<Self, ConfigError> {
        let text = fs::read_to_string(path.as_ref())?;
        let mut settings = Settings::default();
        for (n, line) in text.lines().enumerate() {
            let Some((key, value)) = line.split_once('=') else {
                continue;
            };
            match key.trim() {
                "root" => settings.root = PathBuf::from(value.trim()),
                "port" => {
                    settings.port = value.trim().parse().map_err(|e| ConfigError::Parse {
                        line: n + 1,
                        message: format!("{e}"),
                    })?;
                }
                "tag" => settings.tags.push(value.trim().to_string()),
                other => {
                    return Err(ConfigError::Parse { line: n + 1, message: format!("unknown key {other}") });
                }
            }
        }
        if settings.port == 0 {
            return Err(ConfigError::Missing("port"));
        }
        Ok(settings)
    }

    pub fn with_port(mut self, port: u16) -> Self {
        self.port = port;
        self
    }
}

pub struct Builder<'a> {
    name: &'a str,
    size: Option<usize>,
}

impl<'a> Builder<'a> {
    pub const fn new(name: &'a str) -> Self {
        Self { name, size: None }
    }

    pub fn size(self, size: usize) -> Self {
        Self { size: Some(size), ..self }
    }

    pub fn build(&self) -> String {
        format!("{}:{}", self.name, self.size.unwrap_or(0))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builder_works() {
        let b = Builder::new("x").size(3);
        assert_eq!(b.build(), "x:3");
    }

    #[test]
    #[should_panic(expected = "boom")]
    fn panics() {
        panic!("boom");
    }
}
