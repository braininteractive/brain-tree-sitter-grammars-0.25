// Lambdas (captures, mutable, init-capture, generic) and exception handling
#include <algorithm>
#include <functional>
#include <stdexcept>
#include <string>
#include <vector>

class parse_error : public std::runtime_error {
public:
    using std::runtime_error::runtime_error;
};

int parse_positive(const std::string& s) {
    int value = std::stoi(s);
    if (value < 0) {
        throw parse_error("negative value: " + s);
    }
    return value;
}

int safe_parse(const std::string& s) noexcept {
    try {
        return parse_positive(s);
    } catch (const parse_error& e) {
        return -1;
    } catch (const std::exception&) {
        return -2;
    } catch (...) {
        return -3;
    }
}

void lambdas(std::vector<int>& v) {
    int threshold = 3;
    int calls = 0;
    std::sort(v.begin(), v.end(), [](int a, int b) { return a > b; });
    auto count = std::count_if(v.begin(), v.end(), [threshold](int x) { return x > threshold; });
    auto counter = [&calls]() mutable { return ++calls; };
    auto owner = [ptr = std::make_unique<int>(5)]() { return *ptr; };
    auto all = [=, &calls](int x) -> int { return x + threshold + calls; };
    auto generic = [](auto&& x) { return std::forward<decltype(x)>(x); };
    auto immediate = [] { return 42; }();
    std::function<int(int)> fib = [&fib](int n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); };
    (void)count; (void)counter; (void)owner; (void)all; (void)generic; (void)immediate;
}

struct guard {
    ~guard() noexcept(false) {}
    void check() const noexcept(true) {}
};
