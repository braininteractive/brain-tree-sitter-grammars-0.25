// Java 14: switch expressions (JEP 361) with arrow labels, multiple labels
// and `yield`; Java 10 local-variable type inference with `var`.
import java.util.*;

class Calendar {
    enum Day { MONDAY, TUESDAY, WEDNESDAY, THURSDAY, FRIDAY, SATURDAY, SUNDAY }

    static int letters(Day day) {
        return switch (day) {
            case MONDAY, FRIDAY, SUNDAY -> 6;
            case TUESDAY -> 7;
            case THURSDAY, SATURDAY -> 8;
            case WEDNESDAY -> 9;
        };
    }

    static String kind(int code) {
        String label = switch (code) {
            case 1, 2, 3 -> "low";
            case 4 -> {
                var tmp = "mid";
                yield tmp.toUpperCase();
            }
            default -> {
                if (code < 0) {
                    throw new IllegalStateException("negative");
                }
                yield "high";
            }
        };
        return label;
    }

    static int oldStyle(String s) {
        int result = switch (s) {
            case "a":
            case "b":
                yield 1;
            case "c":
                yield 2;
            default:
                System.out.println("other");
                yield 0;
        };
        return result;
    }

    static void inference() {
        var list = new ArrayList<Map<String, List<Integer>>>();
        var map = Map.of("k", List.of(1, 2, 3));
        list.add(map);
        for (var entry : map.entrySet()) {
            var key = entry.getKey();
            System.out.println(key);
        }
        var counter = new int[] {1, 2, 3};
        var lambdaHolder = (Runnable) () -> System.out.println("run");
        lambdaHolder.run();
    }
}
