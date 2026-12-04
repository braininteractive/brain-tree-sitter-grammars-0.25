// C++20/23 modules: a primary module interface unit with partitions
module;

#include <cassert>

export module geometry;

export import :shapes;
import :detail;
import std;

export namespace geometry {

export struct point {
    double x{};
    double y{};
    auto operator<=>(const point&) const = default;
};

export double distance(point a, point b) {
    const auto dx = a.x - b.x;
    const auto dy = a.y - b.y;
    return std::sqrt(dx * dx + dy * dy);
}

}  // namespace geometry

export {
    int version() { return 23; }
    constexpr int major_version = 2;
}

module :private;

namespace geometry::detail {
int helper_count = 0;
}
