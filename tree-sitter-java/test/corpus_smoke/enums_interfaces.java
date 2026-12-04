// Enums with fields, constructors, constant bodies and abstract methods;
// interfaces with default, static and private methods; nested types.
package demo.types;

import java.util.function.DoubleBinaryOperator;

enum Operation implements DoubleBinaryOperator {
    PLUS("+") {
        @Override
        public double applyAsDouble(double a, double b) { return a + b; }
    },
    MINUS("-") {
        @Override
        public double applyAsDouble(double a, double b) { return a - b; }
    },
    TIMES("*") {
        @Override
        public double applyAsDouble(double a, double b) { return a * b; }
    };

    private final String symbol;

    Operation(String symbol) {
        this.symbol = symbol;
    }

    public String symbol() {
        return symbol;
    }
}

enum Planet {
    MERCURY(3.303e+23, 2.4397e6),
    EARTH(5.976e+24, 6.37814e6),
    ;

    private final double mass;
    private final double radius;

    Planet(double mass, double radius) {
        this.mass = mass;
        this.radius = radius;
    }

    double surfaceGravity() {
        return 6.67300E-11 * mass / (radius * radius);
    }
}

interface Greeter {
    String PREFIX = "Hello";

    String name();

    default String greet() {
        return format(PREFIX, name());
    }

    static Greeter of(String n) {
        return () -> n;
    }

    private String format(String p, String n) {
        return p + ", " + n;
    }

    private static int helper() {
        return 1;
    }

    interface Nested {
        void run();
    }

    enum Level { LOW, HIGH }
}

abstract class Base implements Greeter, Comparable<Base> {
    protected static int instances;

    static {
        instances = 0;
    }

    {
        instances++;
    }

    public abstract int rank();

    @Override
    public final int compareTo(Base other) {
        return Integer.compare(rank(), other.rank());
    }

    public static class Inner {
        transient volatile int x;
        synchronized void bump() { x++; }
        native void nativeCall();
        strictfp double precise() { return 1.0; }
    }
}
