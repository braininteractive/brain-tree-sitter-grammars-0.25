// Generics: constraints incl. notnull, unmanaged, class?, struct, new(),
// default, base types; variance; generic methods; static abstract members.
namespace Demo.Generics;

using System;
using System.Collections.Generic;

public interface IRepository<in TKey, out TValue>
    where TKey : notnull
{
    TValue Get(TKey key);
}

public interface IShape
{
    static abstract string Name { get; }
    double Area();
}

public class Cache<TKey, TValue> : Dictionary<TKey, TValue>
    where TKey : notnull
    where TValue : class?, new()
{
    public TValue GetOrCreate(TKey key)
    {
        if (!TryGetValue(key, out var value))
        {
            value = new TValue();
            this[key] = value;
        }
        return value;
    }
}

public static class Memory
{
    public static unsafe int SizeOf<T>() where T : unmanaged => sizeof(T);

    public static T Max<T>(T a, T b) where T : struct, IComparable<T> =>
        a.CompareTo(b) >= 0 ? a : b;

    public static TBase Upcast<TBase, TDerived>(TDerived d)
        where TDerived : TBase
        where TBase : class
        => d;

    public static void Describe<TShape>() where TShape : IShape
        => Console.WriteLine(TShape.Name);

    public static T? FirstOrDefault<T>(IEnumerable<T> items, Func<T, bool> predicate)
    {
        foreach (var item in items)
        {
            if (predicate(item)) return item;
        }
        return default;
    }

    public static void Run()
    {
        var cache = new Cache<string, List<int>>();
        cache.GetOrCreate("a").Add(1);
        Dictionary<string, List<(int, string)>> nested = new();
        Func<int, Func<int, int>> adder = x => y => x + y;
        var max = Max<int>(3, 4);
        var size = SizeOf<long>();
        Action<string> print = Console.WriteLine;
        Console.WriteLine($"{max} {size} {nested.Count} {adder(1)(2)}");
        print(typeof(List<>).Name + typeof(Dictionary<,>).Name);
    }
}
