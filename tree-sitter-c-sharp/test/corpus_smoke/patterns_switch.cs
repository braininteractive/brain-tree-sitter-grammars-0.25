// Pattern matching: switch expressions with property, positional, relational,
// logical, type and var patterns; `is` patterns; switch statements with when.
namespace Demo.Patterns;

using System;

public record Address(string City, string Country);
public record Customer(string Name, Address Address, int Orders, decimal Balance);
public readonly record struct Point(int X, int Y);

public static class Classifier
{
    public static string Tier(Customer c) => c switch
    {
        { Orders: 0 } => "new",
        { Address.Country: "FR", Orders: > 10 } => "loyal-fr",
        { Address: { City: "Paris" or "Lyon" } } => "big-city",
        { Balance: < 0 } => "debtor",
        { Orders: >= 1 and <= 5 } => "occasional",
        { Name: var n } when n.StartsWith("A") => "a-name",
        not null => "regular",
    };

    public static string Quadrant(Point p) => p switch
    {
        (0, 0) => "origin",
        (> 0, > 0) => "first",
        (< 0, > 0) => "second",
        (< 0, < 0) => "third",
        (_, _) => "fourth-or-axis",
    };

    public static string Kind(object? o)
    {
        if (o is null) return "null";
        if (o is not string and not int) return "other";
        if (o is string { Length: > 0 } s) return $"string {s}";
        if (o is int i && i is >= 0 and < 10) return "digit";

        switch (o)
        {
            case int n when n < 0:
                return "negative";
            case int:
                return "int";
            case string { Length: 0 }:
            case null:
                return "empty";
            default:
                return o.GetType().Name;
        }
    }

    public static decimal Discount(object item) => item switch
    {
        int count and > 100 => count * 0.1m,
        decimal price => price switch
        {
            > 1000m => 0.2m,
            > 100m => 0.1m,
            _ => 0m,
        },
        (string name, int qty) => name.Length + qty,
        Point { X: var x } => x,
        _ => 0m,
    };
}
