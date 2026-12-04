// C# 12 and 13: primary constructors, collection expressions, params
// collections, ref struct interfaces / allows ref struct, the \e escape,
// ref readonly parameters, alias any type, the new Lock type, implicit index
// access in object initializers.
using Point = (int X, int Y);
using Numbers = int[];
using unsafe IntPtrAlias = int*;

namespace Demo.Modern;

using System;
using System.Collections.Generic;
using System.Threading;

public class Service(ILogger logger, string name) : IDisposable
{
    private readonly string _name = name;

    public void Log(string message) => logger.Log($"[{_name}] {message}");

    public void Dispose() => logger.Log("disposed");
}

public struct Vector(double x, double y)
{
    public double X { get; } = x;
    public double Y { get; } = y;
    public double Length => Math.Sqrt(X * X + Y * Y);
}

public interface ILogger
{
    void Log(string message);
}

public sealed class ConsoleLogger : ILogger
{
    public void Log(string message) => Console.WriteLine(message);
}

public class Derived(ILogger logger) : Service(logger, "derived");

public ref struct SpanWalker : IDisposable
{
    private Span<int> _span;
    public void Dispose() { }
}

public static class Algorithms
{
    public static int Sum(params ReadOnlySpan<int> values)
    {
        var total = 0;
        foreach (var v in values) total += v;
        return total;
    }

    public static int Count<T>(params IEnumerable<T> items)
    {
        var n = 0;
        foreach (var _ in items) n++;
        return n;
    }

    public static void Use<T>(T value) where T : IDisposable, allows ref struct
    {
        value.Dispose();
    }

    public static double Measure(ref readonly Vector v) => v.Length;

    private static readonly Lock _gate = new();

    public static void Run()
    {
        int[] a = [1, 2, 3];
        List<int> b = [.. a, 4, 5];
        Span<int> c = [];
        int[][] jagged = [[1, 2], [3, 4], [.. a]];
        IEnumerable<string> words = ["one", "two"];
        Point p = (1, 2);
        Numbers ns = [7, 8];
        Console.WriteLine(Sum(1, 2, 3) + Count("x", "y") + p.X + ns.Length);
        Console.WriteLine("\e[1mBold\e[0m");

        var v = new Vector(3, 4);
        Console.WriteLine(Measure(in v));
        Console.WriteLine(Measure(ref v));

        lock (_gate)
        {
            Console.WriteLine("locked");
        }

        var countdown = new TimerRemaining
        {
            buffer =
            {
                [^1] = 0,
                [^2] = 1,
            }
        };
    }
}

public class TimerRemaining
{
    public int[] buffer = new int[10];
}
