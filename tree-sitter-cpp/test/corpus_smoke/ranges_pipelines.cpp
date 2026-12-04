// C++20/23 ranges pipelines, views, algorithms, std::format, std::expected
#include <algorithm>
#include <expected>
#include <format>
#include <map>
#include <optional>
#include <print>
#include <ranges>
#include <string>
#include <vector>

namespace views = std::views;
namespace rng = std::ranges;

std::expected<int, std::string> parse(std::string_view s) {
    if (s.empty()) return std::unexpected("empty");
    return static_cast<int>(s.size());
}

std::optional<int> find_even(const std::vector<int>& v) {
    auto it = rng::find_if(v, [](int x) { return x % 2 == 0; });
    if (it == v.end()) return std::nullopt;
    return *it;
}

void pipelines() {
    std::vector<int> numbers{1, 2, 3, 4, 5, 6, 7, 8, 9, 10};
    auto evens_squared = numbers
        | views::filter([](int n) { return n % 2 == 0; })
        | views::transform([](int n) { return n * n; })
        | views::take(3);
    for (int n : evens_squared) {
        std::print("{} ", n);
    }
    auto collected = numbers | views::reverse | rng::to<std::vector>();
    std::map<std::string, int> counts{{"a", 1}, {"b", 2}};
    for (const auto& [key, value] : counts) {
        std::println("{}={}", key, value);
    }
    for (auto [i, n] : views::enumerate(numbers)) {
        (void)i; (void)n;
    }
    auto label = std::format("{:>8}|{:08.3f}", "x", 3.14159);
    rng::sort(collected, rng::greater{});
    auto result = parse("abc").value_or(0);
    (void)label; (void)result;
}
