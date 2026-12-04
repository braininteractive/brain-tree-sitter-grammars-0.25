// A compact source file (JEP 512, final in Java 25): no enclosing class,
// an instance main method, and top-level fields and methods.
import module java.base;

final String GREETING = "Hello";
static int counter = 0;
private final List<String> names = new ArrayList<>();

String greet(String name) {
    return GREETING + ", " + name + "!";
}

record Pair(String left, String right) {}

void main() {
    names.add("Ada");
    names.add("Linus");
    for (var name : names) {
        IO.println(greet(name));
        counter++;
    }
    var line = IO.readln("Your name? ");
    IO.println("Read %d names, then %s".formatted(counter, line));
}
