// Pre-existing upstream gap: inside `@( ... )` only identifiers, member accesses and calls are
// accepted (the upstream corpus pins `@(super.decorate)` to that shape). Arbitrary expressions,
// which the decorators proposal allows, do not parse.
const decorators = [(value: unknown) => value];
class C {
  @(decorators[0]) a() {}
  @(decorators[0] as any) b() {}
}
