// Java 22: unnamed variables and patterns (JEP 456).
import java.util.*;
import java.util.function.BiFunction;

sealed interface Shape permits Circle, Square, Rect {}
record Circle(double r) implements Shape {}
record Square(double side) implements Shape {}
record Rect(double w, double h) implements Shape {}
record Point(int x, int y) {}
record Box<T>(T content) {}

class Unnamed {
    int count;

    int total(List<Object> items, Map<String, Integer> map, Object o) {
        for (var _ : items) {
            count++;
        }
        for (int i = 0, _ = sideEffect(); i < 3; i++) {
            count += i;
        }
        try {
            Integer.parseInt("42");
        } catch (NumberFormatException _) {
            count--;
        }
        map.forEach((_, v) -> System.out.println(v));
        int _ = sideEffect();
        if (o instanceof Point(int x, _)) {
            count += x;
        }
        switch (o) {
            case Point(var x, _) -> count += x;
            case Box(_) -> count = 0;
            case Circle _, Square _ -> count = 1;
            default -> { }
        }
        try (var _ = new java.io.StringReader("")) {
            count++;
        } catch (Exception _) {
        }
        BiFunction<Integer, Integer, Integer> zero = (_, _) -> 0;
        return count + zero.apply(1, 2);
    }

    static int sideEffect() { return 0; }
}
