// Classes: inheritance, virtual functions, operator overloading, friends, rule of five
#include <iostream>
#include <memory>
#include <string>
#include <utility>

namespace shapes {

class base {
public:
    base() = default;
    base(const base&) = delete;
    base& operator=(const base&) = delete;
    base(base&&) noexcept = default;
    base& operator=(base&&) noexcept = default;
    virtual ~base() = default;

    virtual std::string name() const = 0;

protected:
    int id_ = 0;
};

class vec2 {
public:
    constexpr vec2() noexcept = default;
    constexpr vec2(double x, double y) noexcept : x_(x), y_(y) {}

    vec2 operator+(const vec2& o) const { return {x_ + o.x_, y_ + o.y_}; }
    vec2& operator+=(const vec2& o) { x_ += o.x_; y_ += o.y_; return *this; }
    bool operator==(const vec2&) const = default;
    explicit operator bool() const { return x_ != 0 || y_ != 0; }
    double operator[](int i) const { return i == 0 ? x_ : y_; }

    friend std::ostream& operator<<(std::ostream& os, const vec2& v) {
        return os << '(' << v.x_ << ", " << v.y_ << ')';
    }

private:
    double x_ = 0.0;
    double y_ = 0.0;
};

class square : public base {
public:
    explicit square(double side) : side_{side} {}
    std::string name() const override { return "square"; }
    double side() const noexcept { return side_; }

private:
    double side_;
    mutable int cache_hits_ = 0;
    static inline int instances_ = 0;
};

}  // namespace shapes

namespace app::detail {
inline namespace stable {
struct tag {};
}
}  // namespace app::detail

namespace sh = shapes;

int main() {
    auto sq = std::make_unique<sh::square>(2.0);
    std::shared_ptr<sh::base> shared = std::make_shared<sh::square>(3.0);
    std::weak_ptr<sh::base> weak = shared;
    sh::vec2 v{1.0, 2.0};
    v += sh::vec2{0.5, 0.5};
    std::cout << v << " " << sq->name() << '\n';
    if (auto locked = weak.lock()) {
        std::cout << locked->name() << std::endl;
    }
    return 0;
}
