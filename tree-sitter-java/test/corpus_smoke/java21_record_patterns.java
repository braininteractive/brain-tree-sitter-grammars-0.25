// Java 21: record patterns (JEP 440) and pattern matching for switch
// (JEP 441), including nested patterns and `when` guards.
package demo.patterns;

sealed interface Expr permits Num, Add, Mul, Neg {}
record Num(int value) implements Expr {}
record Add(Expr left, Expr right) implements Expr {}
record Mul(Expr left, Expr right) implements Expr {}
record Neg(Expr operand) implements Expr {}

record Point(int x, int y) {}
enum Color { RED, GREEN, BLUE }
record ColoredPoint(Point p, Color c) {}
record Line(ColoredPoint start, ColoredPoint end) {}

final class Evaluator {
    static int eval(Expr e) {
        return switch (e) {
            case Num n -> n.value();
            case Add(Num(var a), Num(var b)) -> a + b;
            case Add(Expr l, Expr r) -> eval(l) + eval(r);
            case Mul(Num(int a), _) when a == 0 -> 0;
            case Mul(Expr l, Expr r) -> eval(l) * eval(r);
            case Neg(Neg(var inner)) -> eval(inner);
            case Neg n when eval(n.operand()) > 0 -> -eval(n.operand());
            case Neg(var x) -> -eval(x);
        };
    }

    static String describe(Object obj) {
        if (obj instanceof Line(ColoredPoint(Point(var x1, var y1), var c1),
                                ColoredPoint(Point(int x2, int y2), Color c2))
                && c1 == c2) {
            return "mono line from " + x1 + "," + y1 + " to " + x2 + "," + y2;
        }
        return switch (obj) {
            case null -> "null!";
            case String s when s.isEmpty() -> "empty string";
            case String s -> "string " + s.length();
            case Integer i when i > 100 -> "big int";
            case Integer i -> "int " + i;
            case Color c -> "color " + c.name();
            case int[] arr -> "ints " + arr.length;
            default -> obj.toString();
        };
    }

    static String exhaustiveEnum(Color c) {
        switch (c) {
            case RED:
                return "r";
            case GREEN, BLUE:
                return "gb";
        }
        return "?";
    }
}
