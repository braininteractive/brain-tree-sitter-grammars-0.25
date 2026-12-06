// Not fixed (rare): an anonymous abstract default class.
export default abstract class {}

// Not fixed (rare): `new` applied to a `new` expression with arguments; the outer `new` takes the
// call of the inner one as its constructor (`new (new C())()` in tsc).
new new Factory()();

// Not fixed (1 file in the local corpus): `namespace N` + line break + `{`. Upstream also reads a
// namespace as an expression, which an automatic semicolon ends at the line break; the braces then
// form a separate block.
namespace Shapes
{
  export const unit = 1;
}
