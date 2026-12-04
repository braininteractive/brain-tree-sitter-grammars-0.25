// C++20 coroutines: co_await, co_yield, co_return
#include <coroutine>
#include <exception>
#include <utility>

template <typename T>
struct generator {
    struct promise_type {
        T current{};
        generator get_return_object() {
            return generator{std::coroutine_handle<promise_type>::from_promise(*this)};
        }
        std::suspend_always initial_suspend() noexcept { return {}; }
        std::suspend_always final_suspend() noexcept { return {}; }
        std::suspend_always yield_value(T value) {
            current = std::move(value);
            return {};
        }
        void return_void() {}
        void unhandled_exception() { std::terminate(); }
    };

    explicit generator(std::coroutine_handle<promise_type> h) : handle{h} {}
    generator(generator&& other) noexcept : handle{std::exchange(other.handle, {})} {}
    ~generator() { if (handle) handle.destroy(); }

    std::coroutine_handle<promise_type> handle;
};

generator<int> counter(int limit) {
    for (int i = 0; i < limit; ++i) {
        co_yield i;
    }
    co_return;
}

struct task {
    struct promise_type;
};

template <typename Awaitable>
auto run(Awaitable aw) -> task {
    auto value = co_await aw;
    co_await std::suspend_never{};
    (void)value;
    co_return;
}
