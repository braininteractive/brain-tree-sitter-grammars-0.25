// Java 16: records (JEP 395), compact canonical constructors, static members,
// nested and local records, generic records.
package demo.records;

import java.util.List;
import java.util.Objects;

record Range(int lo, int hi) implements Comparable<Range> {
    public static final Range EMPTY = new Range(0, 0);

    public Range {
        if (lo > hi) {
            throw new IllegalArgumentException("lo > hi: %d > %d".formatted(lo, hi));
        }
    }

    public Range(int single) {
        this(single, single);
    }

    public int length() {
        return hi - lo;
    }

    static Range of(int a, int b) {
        return new Range(Math.min(a, b), Math.max(a, b));
    }

    @Override
    public int compareTo(Range other) {
        return Integer.compare(lo, other.lo);
    }
}

record Named<T extends Comparable<T>>(String name, T value) {
    Named {
        Objects.requireNonNull(name);
    }
}

record Matrix(double[][] cells, List<String>... tags) {}

class Usage {
    static double total(List<Range> ranges) {
        record Acc(double sum, int n) {
            Acc add(Range r) { return new Acc(sum + r.length(), n + 1); }
        }
        var acc = new Acc(0, 0);
        for (Range r : ranges) {
            acc = acc.add(r);
        }
        return acc.n() == 0 ? 0 : acc.sum() / acc.n();
    }
}
