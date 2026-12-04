// Strings and literals: raw strings, prefixes, escapes, user-defined literals,
// digit separators, binary literals, comments of every kind
#include <chrono>
#include <string>
#include <string_view>

using namespace std::literals;

/* block comment */
/**
 * Doxygen block comment.
 * @param x value
 */
/// Doxygen line comment
//! Another doc line comment

const char* plain = "tab\there \"quoted\" \\ backslash \x41 \101 é \U0001F600";
const wchar_t* wide = L"wide";
const char8_t* utf8 = u8"utf8";
const char16_t* utf16 = u"utf16";
const char32_t* utf32 = U"utf32";
const char* raw = R"(raw \n not an escape)";
const char* raw_delim = R"sql(SELECT * FROM t WHERE x = ")";)sql";
const char* raw_multi = R"json({
  "key": "value"
})json";
const char* concat = "one " "two " R"(three)";

auto s = "hello"s;
auto sv = "view"sv;
auto ms = 250ms;
auto secs = 3s;

constexpr long long operator""_km(unsigned long long v) { return static_cast<long long>(v) * 1000; }
constexpr auto distance = 42_km;

const int million = 1'000'000;
const int mask = 0b1010'1010;
const unsigned long long big = 0xFFFF'FFFFull;
const double avogadro = 6.022'140'76e23;
const float half = .5f;
const char c = 'x';
const char nl = '\n';
const char32_t emoji = U'\U0001F600';
const char8_t u8c = u8'a';
const wchar_t wc = L'w';
const bool yes = true;
const auto nothing = nullptr;
