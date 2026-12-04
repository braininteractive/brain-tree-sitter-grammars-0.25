// Classes, interfaces (default and static members), enums, structs,
// properties, indexers, events, constructors, destructors, static classes,
// nested types, inheritance, access modifiers, const/readonly/volatile.
namespace Demo.Types
{
    using System;
    using System.Collections;
    using System.Collections.Generic;

    [Flags]
    public enum Permissions : byte
    {
        None = 0,
        Read = 1 << 0,
        Write = 1 << 1,
        Execute = 1 << 2,
        All = Read | Write | Execute,
    }

    public interface IGreeter
    {
        string Name { get; }
        string Greet() => $"Hello, {Name}";
        static IGreeter Create(string name) => new SimpleGreeter(name);
        protected static int Count;
    }

    internal sealed class SimpleGreeter : IGreeter
    {
        public SimpleGreeter(string name) { Name = name; }
        public string Name { get; }
    }

    public abstract class Animal : IComparable<Animal>
    {
        private static int _count;
        protected const int MaxAge = 100;
        protected readonly string _species;
        private volatile bool _alive = true;

        static Animal() { _count = 0; }

        protected Animal(string species)
        {
            _species = species;
            _count++;
        }

        ~Animal() { _count--; }

        public abstract string Sound { get; }
        public virtual int Legs => 4;
        public bool IsAlive { get => _alive; private set => _alive = value; }
        public string this[int index] => _species[index].ToString();

        public int CompareTo(Animal? other) => string.Compare(_species, other?._species, StringComparison.Ordinal);

        public override string ToString() => $"{_species} says {Sound}";

        public class Registry : IEnumerable<Animal>
        {
            private readonly List<Animal> _items = new();
            public void Add(Animal a) => _items.Add(a);
            public IEnumerator<Animal> GetEnumerator() => _items.GetEnumerator();
            IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
        }
    }

    public class Dog : Animal
    {
        public Dog() : base("dog") { }
        public Dog(string name) : this() { Name = name; }
        public string? Name { get; init; }
        public override string Sound => "woof";
        public new int Legs => base.Legs;
    }

    public struct Coord : IEquatable<Coord>
    {
        public int X, Y;
        public Coord(int x, int y) { X = x; Y = y; }
        public readonly bool Equals(Coord other) => X == other.X && Y == other.Y;
        public override readonly bool Equals(object? obj) => obj is Coord c && Equals(c);
        public override readonly int GetHashCode() => HashCode.Combine(X, Y);
        public static bool operator ==(Coord l, Coord r) => l.Equals(r);
        public static bool operator !=(Coord l, Coord r) => !l.Equals(r);
    }

    public static class Program
    {
        public static void Main(string[] args)
        {
            var registry = new Animal.Registry { new Dog("Rex"), new Dog { Name = "Fido" } };
            foreach (var animal in registry)
            {
                Console.WriteLine(animal);
            }
            var perms = Permissions.Read | Permissions.Write;
            if ((perms & Permissions.Write) != 0)
            {
                Console.WriteLine(perms.HasFlag(Permissions.Read));
            }
            var anon = new { Id = 1, Label = "x" };
            int[] arr = { 1, 2, 3 };
            var list = new List<int>(arr) { 4 };
            var dict = new Dictionary<string, int> { ["a"] = 1, ["b"] = 2 };
            var pairs = new Dictionary<string, int> { { "c", 3 }, { "d", 4 } };
            Console.WriteLine(anon.Label + list.Count + dict["a"] + pairs["c"] + IGreeter.Create("x").Greet());
        }
    }
}
