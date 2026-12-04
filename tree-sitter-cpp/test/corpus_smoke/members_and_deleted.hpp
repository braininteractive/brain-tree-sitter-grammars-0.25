// Header: include guard, pointer-to-member access, deleted functions,
// explicit instantiation, attributes on enums, decay-copy, escapes
#ifndef MEMBERS_AND_DELETED_HPP
#define MEMBERS_AND_DELETED_HPP

#include <cstddef>
#include <string_view>
#include <vector>

struct record {
    int id = 0;
    double score = 0.0;
    void bump(int by) { id += by; }
};

inline int read_field(const record* r, int record::* field) {
    return r->*field;
}

inline void call_member(record* r, void (record::*fn)(int), int arg) {
    (r->*fn)(arg);
    record copy = *r;
    (copy.*fn)(arg);
}

void accept(double value);
void accept(int value) = delete;
void accept(const char*) = delete;

template <typename T>
void only_double(T) = delete;

enum class [[nodiscard]] error_code : int { none = 0, invalid = 1 };
enum [[deprecated("use error_code")]] legacy_error { legacy_none };

template <typename T>
class ring {
public:
    explicit ring(std::size_t n) : items_(n) {}
    std::size_t size() const noexcept { return items_.size(); }

private:
    std::vector<T> items_;
};

extern template class ring<int>;
extern template class std::vector<record>;

inline void consume(std::vector<int> v) { (void)v; }

inline void forward_copy(const std::vector<int>& source) {
    consume(auto(source));
    consume(auto{source});
}

inline constexpr std::string_view escapes = "\x{41}\u{1F600}\o{101}\N{LATIN SMALL LETTER A}\t\n";

#endif  // MEMBERS_AND_DELETED_HPP
