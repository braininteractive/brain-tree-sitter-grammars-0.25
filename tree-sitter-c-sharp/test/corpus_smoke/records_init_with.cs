// C# 9/10: records, record structs, init-only setters, `with` expressions,
// file-scoped namespaces, global usings, target-typed new, positional records.
global using System;
global using static System.Math;
global using Json = System.Text.Json.JsonSerializer;

namespace Demo.Records;

public record Person(string FirstName, string LastName)
{
    public string FullName => $"{FirstName} {LastName}";
    public int Age { get; init; }
}

public record Employee(string FirstName, string LastName, string Company) : Person(FirstName, LastName);

public sealed record class Point3(double X, double Y, double Z)
{
    public static Point3 Origin { get; } = new(0, 0, 0);
    public double Magnitude => Sqrt(X * X + Y * Y + Z * Z);
}

public readonly record struct Temperature(double Celsius)
{
    public double Fahrenheit => Celsius * 9 / 5 + 32;
}

public record struct MutablePoint
{
    public int X { get; set; }
    public int Y { get; init; }
}

public abstract record Shape
{
    public abstract double Area { get; }
}

public record Circle(double Radius) : Shape
{
    public override double Area => PI * Radius * Radius;
}

public static class RecordDemo
{
    public static void Run()
    {
        var alice = new Person("Alice", "Smith") { Age = 30 };
        var older = alice with { Age = 31 };
        var renamed = older with { FirstName = "Alicia", LastName = "Jones" };
        Point3 origin = new(0, 0, 0);
        var moved = origin with { X = 1 };
        var t = new Temperature(21.5) with { Celsius = 22 };
        var (first, last) = alice;
        Console.WriteLine(Json.Serialize(renamed) + moved + t + first + last);
        Console.WriteLine(alice == older ? "same" : "different");
    }
}
