// Low-level and miscellaneous syntax: stackalloc, Span, unsafe/fixed,
// pointers, function pointers, checked/unchecked, ref locals and returns,
// indexers, operators, conversions, delegates, events, goto, using statements.
namespace Demo.LowLevel;

using System;
using System.Runtime.CompilerServices;

public delegate void Notify(object sender, string message);

public unsafe struct Buffer
{
    public fixed byte Data[16];
}

public class Matrix
{
    private readonly double[,] _cells;

    public Matrix(int rows, int cols) => _cells = new double[rows, cols];

    public double this[int row, int col]
    {
        get => _cells[row, col];
        set => _cells[row, col] = value;
    }

    public static Matrix operator *(Matrix a, double k)
    {
        var m = new Matrix(a._cells.GetLength(0), a._cells.GetLength(1));
        return m;
    }

    public static implicit operator double[,](Matrix m) => m._cells;
    public static explicit operator Matrix(double[,] cells) => new(cells.GetLength(0), cells.GetLength(1));

    public event Notify? Notified;

    protected virtual void OnNotified(string msg) => Notified?.Invoke(this, msg);
}

public static class Native
{
    public static unsafe int SumBytes(ReadOnlySpan<byte> input)
    {
        Span<int> scratch = stackalloc int[4];
        Span<byte> small = stackalloc byte[] { 1, 2, 3 };
        int* raw = stackalloc int[8];
        raw[0] = 1;
        fixed (byte* p = input)
        {
            byte* q = p;
            var total = 0;
            for (var i = 0; i < input.Length; i++)
            {
                total += *(q + i);
            }
            scratch[0] = total;
        }
        delegate*<int, int, int> fn = &Add;
        return fn(scratch[0], small.Length) + raw[0] + sizeof(int);
    }

    private static int Add(int a, int b) => a + b;

    public static ref int Find(int[] values, int target)
    {
        for (var i = 0; i < values.Length; i++)
        {
            ref int slot = ref values[i];
            if (slot == target) return ref slot;
        }
        throw new InvalidOperationException();
    }

    public static int Arithmetic(int a, int b)
    {
        int c = checked(a * b);
        int d = unchecked(a + int.MaxValue);
        checked
        {
            c += 1;
        }
        var e = a switch { > 0 => a >> 1, < 0 => a >>> 1, _ => ~a };
        var f = (a & b) | (a ^ b);
        var g = a is var h ? h : 0;
        object boxed = a;
        var unboxed = (int)boxed;
        var asString = boxed as string;
        var index = new[] { 1, 2, 3 }[^1];
        var range = "hello"[1..^1];
        int? maybe = null;
        maybe ??= 5;
        if (a < 0) goto done;
        c++;
    done:
        using (var scope = new System.IO.MemoryStream())
        {
            c += (int)scope.Length;
        }
        return c + d + e + f + g + unboxed + index + range.Length + (maybe ?? 0) + (asString?.Length ?? 0);
    }
}
