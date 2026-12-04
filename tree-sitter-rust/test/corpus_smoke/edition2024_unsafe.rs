//! Edition 2024: unsafe extern blocks, unsafe attributes, raw borrows.

use core::ffi::{c_char, c_int, CStr};

unsafe extern "C" {
    /// Safe to call: no preconditions.
    pub safe fn abs(x: c_int) -> c_int;

    /// Caller must pass a valid NUL-terminated string.
    pub unsafe fn strlen(s: *const c_char) -> usize;

    fn puts(s: *const c_char) -> c_int;

    pub safe static errno_like: c_int;
    pub unsafe static mut COUNTER: c_int;
}

#[unsafe(no_mangle)]
pub extern "C" fn exported_add(a: c_int, b: c_int) -> c_int {
    a + b
}

#[unsafe(export_name = "renamed_symbol")]
pub extern "C" fn renamed() {}

#[unsafe(link_section = ".custom")]
static TABLE: [u8; 4] = [1, 2, 3, 4];

/// # Safety
/// `ptr` must be valid for reads.
pub unsafe fn read_it(ptr: *const u32) -> u32 {
    // In edition 2024 unsafe operations need an explicit block.
    unsafe { *ptr }
}

#[repr(C, packed)]
struct Packed {
    tag: u8,
    value: u32,
}

pub fn raw_borrows() -> u32 {
    let mut packed = Packed { tag: 1, value: 42 };
    let p: *const u32 = &raw const packed.value;
    let q: *mut u8 = &raw mut packed.tag;
    unsafe {
        q.write(2);
        p.read_unaligned()
    }
}

pub fn call_c() {
    let msg: &CStr = c"hello from rust";
    let n = abs(-3);
    let len = unsafe { strlen(msg.as_ptr()) };
    unsafe {
        puts(msg.as_ptr());
        COUNTER += n + len as c_int;
    }
    let _ = &TABLE;
}

#[unsafe(naked)]
pub extern "C" fn naked_entry() -> u32 {
    core::arch::naked_asm!("mov eax, 42", "ret")
}

unsafe trait Zeroable {}

unsafe impl Zeroable for u32 {}

#[expect(dead_code, reason = "kept for layout tests")]
#[diagnostic::on_unimplemented(message = "`{Self}` is not zeroable")]
trait Marker {}
