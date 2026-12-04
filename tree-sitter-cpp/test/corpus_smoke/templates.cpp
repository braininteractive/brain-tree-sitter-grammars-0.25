// Templates: variadic, fold expressions, specialization, CTAD, SFINAE, alias templates
#include <array>
#include <tuple>
#include <type_traits>
#include <vector>

template <typename... Ts>
auto sum(Ts... values) {
    return (values + ... + 0);
}

template <typename... Ts>
bool all_true(Ts... flags) {
    return (... && flags);
}

template <typename F, typename... Args>
void for_each_arg(F&& f, Args&&... args) {
    (f(std::forward<Args>(args)), ...);
}

template <typename T>
struct type_name { static constexpr const char* value = "unknown"; };

template <>
struct type_name<int> { static constexpr const char* value = "int"; };

template <typename T, std::size_t N>
struct fixed_buffer {
    std::array<T, N> items{};
    constexpr std::size_t capacity() const noexcept { return N; }
};

template <typename T>
using vec = std::vector<T>;

template <typename T, typename = std::enable_if_t<std::is_arithmetic_v<T>>>
T twice(T x) { return x * 2; }

template <template <typename> class Container, typename T>
Container<T> make_container() { return Container<T>{}; }

template <typename T>
struct pair_like {
    T first, second;
};
template <typename T>
pair_like(T, T) -> pair_like<T>;

void ctad() {
    std::pair p{1, 2.0};
    std::tuple t{1, 'c', 3.0};
    pair_like q{1, 2};
    auto [a, b] = p;
    auto& [x, y, z] = t;
    (void)a; (void)b; (void)x; (void)y; (void)z; (void)q;
}

extern template struct fixed_buffer<int, 4>;
template struct fixed_buffer<char, 8>;
