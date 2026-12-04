#!/usr/bin/env dotnet
#:package Humanizer@2.14.1
#:property LangVersion=preview
#:sdk Microsoft.NET.Sdk.Web
// C# 9 top-level statements in a C# 14 file-based app (`dotnet run app.cs`),
// with `#:` directives, local functions and a type declared after the code.
using System;
using System.Linq;

var greeting = args.Length > 0 ? args[0] : "world";
Console.WriteLine($"Hello, {greeting}!");

var squares = Enumerable.Range(1, 5).Select(Square).ToArray();
Console.WriteLine(string.Join(", ", squares));

try
{
    var parsed = int.Parse("not a number");
}
catch (FormatException ex) when (ex.Message.Length > 0)
{
    Console.Error.WriteLine("bad input");
}
finally
{
    Console.WriteLine("finished");
}

foreach (var shape in new Shape[] { new Circle(1), new Square(2) })
{
    Console.WriteLine($"{shape.GetType().Name}: {shape.Area():0.00}");
}

return 0;

static int Square(int x) => x * x;

abstract record Shape
{
    public abstract double Area();
}

sealed record Circle(double R) : Shape
{
    public override double Area() => Math.PI * R * R;
}

sealed record Square(double Side) : Shape
{
    public override double Area() => Side * Side;
}
