// C# 14: extension members (extension blocks with properties, methods and
// static members).
namespace Demo.Extensions;

using System;
using System.Collections.Generic;
using System.Linq;

public static class StringExtensions
{
    extension(string s)
    {
        public bool IsBlank => string.IsNullOrWhiteSpace(s);

        public string Shout() => s.ToUpperInvariant() + "!";

#if NET10_0_OR_GREATER
        public bool IsAscii => System.Text.Ascii.IsValid(s);
#else
        public bool IsAscii => false;
#endif

        public static string Make() => "";

        public static string operator *(string left, int count) => string.Concat(Enumerable.Repeat(left, count));
    }

    extension<T>(IEnumerable<T> source) where T : IComparable<T>
    {
        public bool IsEmpty => !source.Any();

        public T? MaxOrDefault()
        {
            T? best = default;
            foreach (var item in source)
            {
                if (best is null || item.CompareTo(best) > 0)
                {
                    best = item;
                }
            }
            return best;
        }

        public static IEnumerable<T> Empty => [];
    }

    extension(ref int number)
    {
        public void Increment() => number++;
    }

    // Classic C# 3 extension method next to the new blocks.
    public static int WordCount(this string text) =>
        text.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length;
}

public static class Usage
{
    public static void Run()
    {
        var blank = "  ".IsBlank;
        var loud = "hi".Shout();
        var empty = string.Make();
        var numbers = new List<int> { 3, 1, 2 };
        var max = numbers.MaxOrDefault();
        Console.WriteLine($"{blank} {loud} {empty} {max}");
    }
}
