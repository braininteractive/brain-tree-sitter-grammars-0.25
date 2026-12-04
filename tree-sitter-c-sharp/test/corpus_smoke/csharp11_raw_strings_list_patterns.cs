// C# 11: raw string literals (incl. interpolated with $$), required members,
// file-local types, list patterns, generic math, UTF-8 literals, newlines in
// interpolation holes, static abstract interface members.
namespace Demo.Eleven;

using System;
using System.Numerics;

file class Helper
{
    public static string Describe(int[] values) => values switch
    {
        [] => "empty",
        [var only] => $"one: {only}",
        [1, .., var last] => $"starts with 1, ends with {last}",
        [_, _] => "two",
        [var first, .. var rest] when rest.Length > 3 => $"{first} and many more",
        [..] => "other",
    };
}

file record struct Pair(int A, int B);

public class Config
{
    public required string Name { get; init; }
    public required int Port { get; set; }
    public string? Description { get; init; }
}

public interface IAddable<TSelf> where TSelf : IAddable<TSelf>
{
    static abstract TSelf operator +(TSelf left, TSelf right);
    static virtual TSelf Zero => throw new NotImplementedException();
}

public static class Strings
{
    public static T SumAll<T>(T[] items) where T : INumber<T>
    {
        T total = T.Zero;
        foreach (var item in items) total += item;
        return total;
    }

    public static void Run(string name, int count)
    {
        var json = """
            {
              "name": "demo",
              "quote": "a \"quoted\" value"
            }
            """;

        var single = """She said "hi" and left.""";

        var interpolated = $"""
            Hello, {name}! You have {count} new "messages".
            """;

        var doubleDollar = $$"""
            {
              "name": "{{name}}",
              "count": {{count}},
              "literal": "{braces}"
            }
            """;

        var four = """"
            Contains """ three quotes.
            """";

        ReadOnlySpan<byte> utf8 = "hello"u8;

        var multiLineHole = $"Total: {count switch
        {
            0 => "none",
            1 => "one",
            _ => "many",
        }}";

        var cfg = new Config { Name = "svc", Port = 8080 };
        Console.WriteLine(json + single + interpolated + doubleDollar + four + multiLineHole + cfg.Name + utf8.Length);
    }
}
