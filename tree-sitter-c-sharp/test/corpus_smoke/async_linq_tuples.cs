// Async/await, async streams (`await foreach`, `await using`), iterators,
// LINQ query syntax, tuples and deconstruction, local functions.
namespace Demo.Async;

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.CompilerServices;
using System.Threading;
using System.Threading.Tasks;

public sealed class Pipeline
{
    public static async IAsyncEnumerable<int> CountAsync(int to, [EnumeratorCancellation] CancellationToken ct = default)
    {
        for (var i = 0; i < to; i++)
        {
            await Task.Delay(10, ct).ConfigureAwait(false);
            yield return i;
        }
    }

    public static IEnumerable<int> Evens(int max)
    {
        for (var i = 0; ; i += 2)
        {
            if (i > max) yield break;
            yield return i;
        }
    }

    public async Task<(int Count, double Average)> RunAsync(string path, CancellationToken ct)
    {
        await using var stream = File.OpenRead(path);
        using (var reader = new StreamReader(stream))
        {
            _ = await reader.ReadToEndAsync(ct);
        }

        await using (var writer = new StreamWriter(Stream.Null))
        {
            await writer.WriteLineAsync("log");
        }

        var values = new List<int>();
        await foreach (var n in CountAsync(5, ct).WithCancellation(ct))
        {
            values.Add(n);
        }

        await foreach (var (index, item) in Indexed(values))
        {
            Console.WriteLine($"{index}: {item}");
        }

        var results = await Task.WhenAll(values.Select(async v => await Square(v)));
        return (results.Length, results.Average());

        static Task<int> Square(int x) => Task.FromResult(x * x);

        async IAsyncEnumerable<(int, int)> Indexed(IEnumerable<int> source)
        {
            var i = 0;
            foreach (var s in source)
            {
                await Task.Yield();
                yield return (i++, s);
            }
        }
    }

    public static void Linq(IEnumerable<string> words, IEnumerable<(string Name, int Dept)> people)
    {
        var query =
            from w in words
            where w.Length > 2
            let upper = w.ToUpperInvariant()
            orderby upper.Length descending, upper
            group upper by upper[0] into g
            select new { Letter = g.Key, Count = g.Count() };

        var joined =
            from p in people
            join d in new[] { (Id: 1, Title: "Eng"), (Id: 2, Title: "Ops") } on p.Dept equals d.Id
            join w in words on p.Name equals w into matches
            from m in matches.DefaultIfEmpty()
            select (p.Name, d.Title, Match: m);

        var nested = from a in Enumerable.Range(1, 3)
                     from b in Enumerable.Range(1, a)
                     select a * b;

        (int x, string y) tuple = (1, "one");
        var (count, avg) = (query.Count(), nested.Average());
        (var left, _) = tuple;
        var named = (Sum: 1 + 2, Product: 2 * 3);
        Console.WriteLine($"{tuple.x} {tuple.y} {count} {avg} {left} {named.Sum} {joined.Count()}");
    }
}
