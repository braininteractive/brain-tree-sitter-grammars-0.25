// C++20: consteval/constinit, designated initializers, <=>, using enum,
// template lambdas, [[likely]], char8_t
#include <compare>
#include <string_view>

consteval int cube(int n) { return n * n * n; }
constinit int global_counter = cube(3);

struct config {
    std::string_view name;
    int port = 80;
    bool secure = false;
};

const config defaults{.name = "server", .port = 8080, .secure = true};

struct version {
    int major, minor, patch;
    auto operator<=>(const version&) const = default;
    bool operator==(const version&) const = default;
};

enum class color { red, green, blue };

std::string_view to_string(color c) {
    switch (c) {
        using enum color;
        case red: return "red";
        case green: return "green";
        case blue: return "blue";
    }
    return "unknown";
}

auto generic_add = []<typename T>(T a, T b) { return a + b; };
auto sized = []<typename T, std::size_t N>(const T (&arr)[N]) { return N; };

int branchy(int x) {
    if (x > 0) [[likely]] {
        return x;
    } else [[unlikely]] {
        return -x;
    }
}

const char8_t* utf8 = u8"café";
bool newer(version a, version b) { return (a <=> b) > 0; }
