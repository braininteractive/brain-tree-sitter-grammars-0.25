// C++17: if constexpr, inline variables, nested namespaces, std::variant + overloaded visitor,
// using-declaration packs and lists, template<auto>, class template argument deduction
#if __has_include(<variant>)
#  include <variant>
#endif
#include <optional>
#include <string>
#include <type_traits>

namespace app::util {

inline constexpr int default_port = 8080;

template <class... Ts>
struct overloaded : Ts... {
    using Ts::operator()...;
};

template <class... Ts>
overloaded(Ts...) -> overloaded<Ts...>;

template <auto Value>
struct constant {
    static constexpr auto value = Value;
};

template <typename T>
std::string describe(const T& value) {
    if constexpr (std::is_integral_v<T>) {
        return "integer " + std::to_string(value);
    } else if constexpr (std::is_floating_point_v<T>) {
        return "float";
    } else {
        return "other";
    }
}

std::string visit_value(const std::variant<int, double, std::string>& v) {
    return std::visit(overloaded{
        [](int i) { return std::to_string(i); },
        [](double d) { return std::to_string(d); },
        [](const std::string& s) { return s; },
    }, v);
}

[[maybe_unused]] static std::optional<int> parse_int(const std::string& s) {
    if (s.empty()) return std::nullopt;
    return std::stoi(s);
}

void lookup() {
    using std::to_string, std::stoi;
    if (auto parsed = parse_int("42"); parsed.has_value()) {
        (void)to_string(*parsed);
    }
    switch (int code = stoi("1"); code) {
    case 1:
        [[fallthrough]];
    default:
        break;
    }
}

}  // namespace app::util
