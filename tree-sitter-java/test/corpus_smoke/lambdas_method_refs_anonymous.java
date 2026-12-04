// Lambdas, method references, anonymous classes, streams and functional
// interfaces.
package demo.functional;

import java.util.*;
import java.util.function.*;
import java.util.stream.*;

class Functional {

    @FunctionalInterface
    interface TriFunction<A, B, C, R> {
        R apply(A a, B b, C c);
    }

    record Person(String name, int age) {}

    static Map<Integer, List<String>> group(List<Person> people) {
        return people.stream()
            .filter(p -> p.age() >= 18)
            .sorted(Comparator.comparing(Person::age).thenComparing(Person::name))
            .collect(Collectors.groupingBy(
                Person::age,
                TreeMap::new,
                Collectors.mapping(Person::name, Collectors.toList())));
    }

    void examples() {
        Runnable r = () -> System.out.println("run");
        Supplier<List<String>> s = ArrayList::new;
        Function<String, Integer> len = String::length;
        BiFunction<Integer, Integer, Integer> add = (a, b) -> a + b;
        BinaryOperator<Integer> mul = (Integer a, Integer b) -> { return a * b; };
        TriFunction<Integer, Integer, Integer, Integer> sum3 = (var a, var b, var c) -> a + b + c;
        IntFunction<int[]> arrMaker = int[]::new;
        Consumer<Object> printer = System.out::println;
        Function<Integer, Function<Integer, Integer>> curried = x -> y -> x + y;
        Predicate<String> notEmpty = Predicate.not(String::isEmpty);
        Supplier<String> superRef = super::toString;
        Supplier<String> thisRef = this::toString;
        Function<List<String>, Stream<String>> generic = List<String>::stream;

        Comparator<String> byLength = new Comparator<>() {
            private int calls = 0;

            @Override
            public int compare(String a, String b) {
                calls++;
                return Integer.compare(a.length(), b.length());
            }
        };

        Thread t = new Thread(new Runnable() {
            @Override
            public void run() {
                System.out.println("anonymous");
            }
        });
        t.start();

        int total = IntStream.rangeClosed(1, 10)
            .map(i -> i * i)
            .reduce(0, Integer::sum);

        List<String> words = Stream.of("a", "bb", "ccc")
            .flatMap(w -> Stream.of(w, w.toUpperCase()))
            .distinct()
            .toList();

        Optional.ofNullable(System.getenv("HOME"))
            .map(String::trim)
            .ifPresentOrElse(System.out::println, () -> System.err.println("no home"));
    }
}
