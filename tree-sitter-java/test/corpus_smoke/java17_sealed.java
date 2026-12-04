// Java 17: sealed classes and interfaces (JEP 409).
package demo.sealed;

sealed abstract class Vehicle permits Car, Truck, Bike {
    abstract int wheels();
}

final class Car extends Vehicle {
    @Override int wheels() { return 4; }
}

non-sealed class Truck extends Vehicle {
    @Override int wheels() { return 6; }
}

sealed class Bike extends Vehicle permits RoadBike, MountainBike {
    @Override int wheels() { return 2; }
}

final class RoadBike extends Bike {}
final class MountainBike extends Bike {}

sealed interface Result<T> permits Result.Ok, Result.Err {
    record Ok<T>(T value) implements Result<T> {}
    record Err<T>(String message) implements Result<T> {}

    default boolean isOk() {
        return this instanceof Ok<T>;
    }
}

class Garage {
    String park(Vehicle v) {
        return switch (v) {
            case Car c -> "car";
            case Truck t -> "truck";
            case Bike b -> "bike";
        };
    }
}
