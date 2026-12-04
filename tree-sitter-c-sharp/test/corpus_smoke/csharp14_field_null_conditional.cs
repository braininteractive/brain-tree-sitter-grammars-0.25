// C# 14: the `field` keyword, null-conditional assignment, unbound generic
// types in nameof, simple lambda parameters with modifiers, partial
// constructors and events, user-defined compound assignment operators.
namespace Demo.CSharp14;

using System;
using System.Collections.Generic;

public class Person
{
    public string Name
    {
        get => field;
        set => field = value?.Trim() ?? throw new ArgumentNullException(nameof(value));
    }

    public int Age
    {
        get;
        set
        {
            if (value < 0) throw new ArgumentOutOfRangeException(nameof(value));
            field = value;
        }
    } = 18;

    public string Nickname { get => field ??= Name; set; }
}

public class Customer
{
    public Order? Order { get; set; }
    public List<string>? Tags { get; set; }
}

public class Order
{
    public decimal Total { get; set; }
}

public delegate bool TryParse<T>(string text, out T result);
public delegate void Bump(ref int value);

public partial class Widget
{
    public partial Widget(int size);
    public partial event EventHandler? Changed;
}

public partial class Widget
{
    private EventHandler? _changed;
    public int Size { get; }

    public partial Widget(int size)
    {
        Size = size;
    }

    public partial event EventHandler? Changed
    {
        add => _changed += value;
        remove => _changed -= value;
    }
}

public struct Money
{
    public decimal Amount;

    public void operator +=(Money other) => Amount += other.Amount;

    public void operator ++() => Amount += 1m;

    public static Money operator +(Money a, Money b) => new() { Amount = a.Amount + b.Amount };
}

public static class Demo
{
    public static void Run(Customer? customer, int[]? scores)
    {
        customer?.Order = new Order();
        customer?.Order?.Total = 100m;
        customer?.Tags?[0] = "vip";
        scores?[0] = 42;
        customer?.Order?.Total += 5m;

        var name = nameof(List<>);
        var dict = nameof(Dictionary<,>);
        var full = nameof(System.Collections.Generic.List<>.Count);

        TryParse<int> parse = (text, out result) => int.TryParse(text, out result);
        Bump bump = (ref value) => value++;
        var swap = (ref int a, ref int b) => (a, b) = (b, a);

        var money = new Money { Amount = 1m };
        money += new Money { Amount = 2m };
        money++;
    }
}
