// Dart 3.13 primary constructors and abbreviated constructor heads.

/// A point with a declaring, constant primary constructor.
class const Point(final int x, final int y) {
  Point operator +(Point other) => Point(x + other.x, y + other.y);
}

/// Named primary constructor with optional and named parameters.
class Account._open(final String owner, [var double balance = 0]) {
  this : assert(owner.isNotEmpty);

  factory demo() => Account._open('demo');

  void deposit(double amount) => balance += amount;
}

abstract class const Shape({required final String label});

class Square(super.label, final double side) extends Shape {
  double get area => side * side;
}

class Logger(final String name) {
  this {
    print('logger $name ready');
  }
}

class Version {
  const new(this.major, this.minor);
  const new initial() : major = 0, minor = 1;
  new parse(String text) : this(int.parse(text.split('.').first), 0);
  const factory latest() = Version.initial;

  final int major;
  final int minor;
}

enum const Unit(final String symbol) {
  meter('m'),
  second('s');

  String describe() => '$name ($symbol)';
}

extension type const UserId(final int value) implements Object;

mixin Auditable on Logger;

class Tick;

String render(bool async) {
  final await = async ? 'await ' : '';
  return '${await}refresh()';
}
