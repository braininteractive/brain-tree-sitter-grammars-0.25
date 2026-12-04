// C# 14: simple lambda parameters with modifiers (no type).
// Parses WITHOUT error, but `scoped` is read as the parameter TYPE and `text`
// as its name, i.e. (parameter_list (parameter type: (identifier) name: (identifier)))
// instead of an implicit parameter carrying a `scoped` modifier. The other
// modifiers (`ref`, `out`, `in`, `ref readonly`) are read correctly.
public delegate int SpanLength(scoped ReadOnlySpan<char> text);

public static class Gap
{
    public static void Run()
    {
        SpanLength length = (scoped text) => text.Length;
        SpanLength length2 = (scoped s) => s.Length + 1;
    }
}
