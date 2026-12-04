// Java 16 pattern matching for instanceof (JEP 394), `var`, arrays, ternaries,
// operators, casts, labelled blocks, inner/static nested classes, `this` qualification.
package demo.misc;

import java.util.*;

class Misc {
    private int value;
    private static final int[][] GRID = {{1, 2}, {3, 4}};

    String describe(Object o) {
        if (o instanceof String s && !s.isBlank()) {
            return "string of " + s.length();
        } else if (o instanceof final Integer i) {
            return "int " + (i + 1);
        } else if (!(o instanceof Number n)) {
            return "not a number";
        } else {
            return "number " + n.doubleValue();
        }
    }

    long arithmetic(int a, int b) {
        var sum = a + b;
        var diff = a - b;
        var bits = (a & b) | (a ^ ~b);
        var shifted = a << 2 | b >>> 1;
        var cmp = a >= b && a != 0 || !(b <= 0);
        var cond = a > b ? a : b;
        long widened = (long) a * (long) b;
        double ratio = (double) sum / Math.max(1, diff);
        a += 1; b -= 1; a *= 2; b /= 2; a %= 3; a <<= 1; b >>= 1; b >>>= 1; a &= 7; a |= 8; a ^= 1;
        int[] arr = new int[] {sum, diff, bits};
        int[][] matrix = new int[3][];
        String[] strs = {"a", "b"};
        Object[] objs = new Object[2];
        return widened + arr[0] + matrix.length + strs.length + objs.length + (cmp ? 1 : 0)
            + (int) ratio + cond + shifted;
    }

    class Inner {
        int outerValue() {
            return Misc.this.value;
        }
    }

    static class Nested {
        Misc.Inner make(Misc m) {
            return m.new Inner();
        }
    }

    public static void main(String[] args) {
        var m = new Misc();
        System.out.println(m.describe("hi"));
        Class<?> cls = int[].class;
        Object casted = (Comparable<String> & java.io.Serializable) "x";
        System.out.printf("%s %s%n", cls, casted);
    }
}
