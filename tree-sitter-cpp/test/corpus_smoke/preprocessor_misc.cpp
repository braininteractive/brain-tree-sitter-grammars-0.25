// Preprocessor, attributes and miscellaneous declarations
#pragma once
#include <cstdint>
#include "config.h"

#if __has_include(<version>)
#  include <version>
#endif

#if defined(_WIN32) && !defined(NOMINMAX)
#  define NOMINMAX
#elif __cplusplus >= 202302L
#  define HAS_CPP23 1
#else
#  warning "old standard"
#endif

#define STRINGIFY(x) #x
#define CONCAT(a, b) a##b
#define LOG(fmt, ...) std::printf(fmt __VA_OPT__(,) __VA_ARGS__)

namespace net {

enum class status : std::uint8_t { ok = 0, retry = 1, failed = 2 };

enum legacy_flags : unsigned { none = 0, read = 1u << 0, write = 1u << 1 };

struct [[nodiscard]] result {
    status code;
    [[no_unique_address]] struct {} empty;
};

[[nodiscard("check the result")]] result send(const void* data, std::size_t len);
[[deprecated("use send")]] void legacy_send(const void* data);
[[noreturn]] void fatal(const char* message);

extern "C" {
int c_api_call(int value);
}

extern "C" int another_c_call(void);

static_assert(sizeof(status) == 1, "status must be one byte");
static_assert(alignof(result) >= 1);

thread_local int request_count = 0;
alignas(64) inline std::uint64_t cache_line[8]{};

inline constexpr int max_retries = 3;

typedef void (*callback_t)(int);
using handler = void (*)(status, int);

}  // namespace net
