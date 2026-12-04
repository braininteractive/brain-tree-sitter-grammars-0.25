// C23 literals: binary, digit separators, u8 char literals, string prefixes
#include <uchar.h>

const int million = 1'000'000;
const unsigned bits = 0b1010'1010;
const unsigned long long big = 0xFFFF'FFFF'FFFF'FFFFull;
const double avogadro = 6.022'140'76e23;
const int octal = 0'777;
const unsigned bin = 0B1111u;
const float hexfloat = 0x1.8p3f;
const long long ll = 123456789LL;
const _BitInt(32) wb = 42wb;
const unsigned _BitInt(32) uwb = 42uwb;

const char c1 = 'a';
const char8_t c2 = u8'b';
const char16_t c3 = u'c';
const char32_t c4 = U'd';
const wchar_t c5 = L'e';
const char esc = '\n';
const char quote = '\'';
const char hex = '\x41';
const char oct = '\101';

const char *s1 = "plain string";
const char8_t *s2 = u8"utf-8 string";
const char16_t *s3 = u"utf-16 string";
const char32_t *s4 = U"utf-32 string";
const wchar_t *s5 = L"wide string";
const char *escapes = "tab\tnewline\nquote\"backslash\\ unicodeé \U0001F600 hex\x7f";
const char *concat = "first " "second "
                     "third";
