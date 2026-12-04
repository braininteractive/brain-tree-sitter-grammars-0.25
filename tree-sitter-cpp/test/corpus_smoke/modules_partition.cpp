// Module partitions and header units
export module geometry:shapes;

import <vector>;
import "legacy_header.h";
import std.compat;

export namespace geometry {

class shape {
public:
    virtual ~shape() = default;
    [[nodiscard]] virtual double area() const = 0;
};

class circle final : public shape {
public:
    explicit circle(double r) : radius_{r} {}
    [[nodiscard]] double area() const override { return 3.14159 * radius_ * radius_; }

private:
    double radius_;
};

std::vector<double> areas(const std::vector<const shape*>& shapes) {
    std::vector<double> out;
    out.reserve(shapes.size());
    for (const auto* s : shapes) {
        out.push_back(s->area());
    }
    return out;
}

}  // namespace geometry
