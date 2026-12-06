// Not fixed (read differently from tsc; seen only in parser test fixtures): a modifier or a
// contextual keyword followed by a line break. tsc reads `declare`, `namespace` and `abstract` as
// identifiers here (each an expression statement), `static` + line break + a name as one static
// member, and `get` + line break + a method signature as an accessor; this grammar reads a namespace
// and a class declaration, two class fields, and a property and a method signature.
declare namespace
Shapes
{}

declare abstract
class Base {}

class Counter {
  static
  count = 0
}

interface Box {
  get
  size(): number;
}
