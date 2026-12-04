// C++20 concepts, requires-clauses and requires-expressions
#include <concepts>
#include <iterator>
#include <ranges>
#include <type_traits>

template <typename T>
concept Numeric = std::integral<T> || std::floating_point<T>;

template <typename T>
concept Hashable = requires(T a) {
    { std::hash<T>{}(a) } -> std::convertible_to<std::size_t>;
};

template <typename C>
concept Container = requires(C c) {
    typename C::value_type;
    c.begin();
    c.end();
    { c.size() } noexcept -> std::same_as<typename C::size_type>;
    requires std::is_default_constructible_v<C>;
};

template <Numeric T>
constexpr T square(T x) { return x * x; }

template <typename T>
    requires Hashable<T> && std::copyable<T>
std::size_t hash_of(const T& value) {
    return std::hash<T>{}(value);
}

auto add(std::integral auto a, std::integral auto b) { return a + b; }

template <typename T>
void print_all(const T& c) requires Container<T> {
    for (const auto& x : c) {
        (void)x;
    }
}

template <std::ranges::range R>
auto first_or_default(R&& r) -> std::ranges::range_value_t<R> {
    if (std::ranges::empty(r)) return {};
    return *std::ranges::begin(r);
}
