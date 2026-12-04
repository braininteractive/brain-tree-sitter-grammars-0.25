// C++23: if consteval, deducing this, auto(x), multidimensional subscript,
// [[assume]], static operator(), z/uz literals, #elifdef
#include <cstddef>
#include <utility>

#ifdef USE_FAST_PATH
#  define FAST 1
#elifdef USE_SLOW_PATH
#  define FAST 0
#elifndef NO_PATH
#  define FAST 2
#endif

constexpr int compute(int x) {
    if consteval {
        return x * 2;
    } else {
        return x + 1;
    }
}

constexpr int compute_rt(int x) {
    if !consteval {
        return x;
    }
    return 0;
}

struct widget {
    int value = 0;

    template <typename Self>
    auto&& get(this Self&& self) {
        return std::forward<Self>(self).value;
    }

    void reset(this widget& self) { self.value = 0; }
};

template <typename T>
struct matrix {
    T data[16]{};
    T& operator[](std::size_t row, std::size_t col) { return data[row * 4 + col]; }
};

struct adder {
    static int operator()(int a, int b) { return a + b; }
};

int use_matrix(matrix<int>& m, int n) {
    [[assume(n > 0)]];
    m[1, 2] = n;
    auto copy = auto(m.data[0]);
    auto sized = 42uz;
    auto signed_size = 7z;
    auto big = 10'000UZ;
    return m[1, 2] + copy + static_cast<int>(sized + signed_size + big) + adder::operator()(1, 2);
}

constexpr auto lambda_static = [](int x) static { return x * 3; };

constexpr int checked(int x) {
    if !consteval {
        return x;
    } else {
        return -x;
    }
}
