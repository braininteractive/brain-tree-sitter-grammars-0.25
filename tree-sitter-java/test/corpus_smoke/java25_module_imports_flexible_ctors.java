// Java 25: module import declarations (JEP 511) and flexible constructor
// bodies (JEP 513).
package com.example.numbers;

import module java.base;
import module java.sql;
import java.util.function.Supplier;
import static java.util.Objects.requireNonNull;

class PositiveBigInteger extends BigInteger {

    private final String label;

    public PositiveBigInteger(long value) {
        if (value <= 0) {
            throw new IllegalArgumentException("non-positive: " + value);
        }
        String digits = String.valueOf(value);
        super(digits);
        this.label = "n=" + digits;
    }

    public PositiveBigInteger(String digits, String label) {
        requireNonNull(digits);
        var trimmed = digits.strip();
        this(Long.parseLong(trimmed));
    }

    PositiveBigInteger() {
        this(1L);
    }

    static class Sub extends PositiveBigInteger {
        private final int extra;

        Sub(int extra) {
            this.extra = extra;          // allowed: field init in the prologue
            Supplier<String> s = () -> "x";
            super(String.valueOf(extra), s.get());
        }
    }
}
