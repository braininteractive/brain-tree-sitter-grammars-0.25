/* Block comment header.
 * Copyright notice goes here.
 */
namespace Demo.Docs;

using System;
using System.Text;

/// <summary>
/// Formats values. Supports <see cref="string"/> and <see cref="int"/>.
/// </summary>
/// <typeparam name="T">The value type.</typeparam>
/// <remarks>
/// <para>Use <c>Format</c> for one value.</para>
/// <code>
/// var f = new Formatter&lt;int&gt;();
/// </code>
/// </remarks>
public class Formatter<T>
{
    /// <summary>Formats a single value.</summary>
    /// <param name="value">The value.</param>
    /// <returns>The formatted text.</returns>
    /// <exception cref="ArgumentNullException">If <paramref name="value"/> is null.</exception>
    public string Format(T value)
    {
        // Single line comment.
        var s = value?.ToString() ?? throw new ArgumentNullException(nameof(value)); // trailing comment
        return /* inline */ s;
    }

    /** <summary>Delimited XML doc comment.</summary> */
    public static string Samples(string name, int count, double ratio)
    {
        var regular = "tab\t newline\n quote\" backslash\\ null\0 unicode\u00e9 \U0001F600 hex\x41";
        var verbatim = @"C:\temp\new folder\file.txt with ""quotes""";
        var multiline = @"line one
line two";
        var interpolated = $"Hello {name}, count={count,5}, ratio={ratio:F2}, braces={{literal}}";
        var verbatimInterpolated = $@"Path: C:\Users\{name}\{count}";
        var interpolatedVerbatim = @$"Also valid: {name} ""quoted""";
        var nested = $"Outer {(count > 0 ? $"inner {count}" : "none")}";
        var format = $"{DateTime.Now:yyyy-MM-dd HH:mm} {count:X8} {ratio,-10:0.00}";
        char c = 'x', esc = '\n', quote = '\'', uni = '\u0041', hex = '\x7F';
        var builder = new StringBuilder();
        if (count > 0) { builder.Append('#'); }
        $"{name}:{count}".ToString();
        if (count > 1) builder.Append('+');
        $@"{name}\{count}".ToString();
        builder.Append(regular).Append(verbatim).Append(multiline).Append(interpolated)
               .Append(verbatimInterpolated).Append(interpolatedVerbatim).Append(nested)
               .Append(format).Append(c).Append(esc).Append(quote).Append(uni).Append(hex);
        var numbers = (1_000_000, 0xFF_FF, 0b1010_1010, 1.5e-3, 2.5f, 3.5m, 10L, 10UL, 7u);
        return builder.ToString() + numbers;
    }
}
