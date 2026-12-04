//! Items: extern crate, visibility, unions, enums, statics, modules, use trees.

extern crate alloc;
extern crate core as my_core;

use std::collections::{BTreeMap, HashMap as Map, hash_map::Entry};
use std::io::{self, prelude::*};
use std::sync::{Arc, Mutex, atomic::{AtomicUsize, Ordering}};
pub use self::shapes::*;

pub(crate) static COUNTER: AtomicUsize = AtomicUsize::new(0);
static mut LEGACY: u32 = 0;
pub const LIMIT: usize = 1 << 10;

pub(crate) mod shapes {
    pub(super) fn helper() {}

    pub(in crate::shapes) struct Hidden;

    pub struct Square(pub f64);
}

mod empty;

#[repr(C)]
pub union IntOrFloat {
    pub i: u32,
    pub f: f32,
}

pub enum Message {
    Quit,
    Move { x: i32, y: i32 },
    Write(String),
    Color(u8, u8, u8),
}

pub type Shared<T> = Arc<Mutex<T>>;
pub type Callback = Box<dyn Fn(&str) -> io::Result<()> + Send>;

pub struct Registry {
    names: BTreeMap<String, usize>,
    cache: Map<u64, Vec<u8>>,
}

unsafe impl Send for Registry {}
unsafe impl Sync for Registry {}

impl Registry {
    pub fn insert(&mut self, key: u64, bytes: Vec<u8>) {
        match self.cache.entry(key) {
            Entry::Occupied(mut e) => e.get_mut().extend(bytes),
            Entry::Vacant(e) => {
                e.insert(bytes);
            }
        }
        COUNTER.fetch_add(1, Ordering::Relaxed);
    }
}

pub fn union_read(u: IntOrFloat) -> u32 {
    unsafe { u.i }
}

pub fn write_out(out: &mut impl Write) -> io::Result<()> {
    writeln!(out, "limit={LIMIT}")?;
    unsafe {
        LEGACY += 1;
    }
    Ok(())
}

extern "C" fn callback(_x: i32) {}

impl From<&str> for Message {
    fn from(s: &str) -> Self {
        Message::Write(s.to_owned())
    }
}

struct Wrapper<T>(*const T);

impl<T> Clone for Wrapper<T> {
    fn clone(&self) -> Self {
        Wrapper(self.0)
    }
}

trait Visitor {
    fn visit(&mut self, msg: &Message);
}
