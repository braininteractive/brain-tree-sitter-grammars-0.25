#nullable enable
#define TRACE_ENABLED
#undef LEGACY
// Attributes with target specifiers and arguments; preprocessor directives
// (#if/#elif/#else/#endif, #region, #pragma, #nullable, #warning, #line).
[assembly: System.Reflection.AssemblyVersion("1.2.3.4")]
[module: System.CLSCompliant(true)]

namespace Demo.Attributes;

using System;
using System.Diagnostics;
using System.Diagnostics.CodeAnalysis;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method | AttributeTargets.GenericParameter, AllowMultiple = true, Inherited = false)]
public sealed class TagAttribute(string name) : Attribute
{
    public string Name { get; } = name;
    public int Priority { get; set; }
}

public class GenericAttribute<T> : Attribute { }

#region Models
[Serializable]
[Tag("model", Priority = 1), Tag("entity")]
[Generic<int>]
public partial class Entity
{
    [field: NonSerialized]
    public event EventHandler? Changed;

    [property: Obsolete("use Id2")]
    [field: DebuggerBrowsable(DebuggerBrowsableState.Never)]
    public int Id { get; set; }

    [return: NotNullIfNotNull(nameof(input))]
    public static string? Echo([NotNull] string? input) => input!;

    [Conditional("DEBUG")]
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    public void Trace<[Tag("type-param")] T>(T value) => Console.WriteLine(value);

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern int MessageBox(IntPtr hWnd, string text, string caption, uint type);
}
#endregion

#if PUBLIC_API
public
#else
internal
#endif
static class Platform
{
    public static string Separator =>
#if WINDOWS
        "\\";
#else
        "/";
#endif

#if NULLABLE
    public static bool TryRead(string key, [NotNullWhen(true)] out string? value)
#else
    public static bool TryRead(string key, out string value)
#endif
    {
        value = key;
        return true;
    }

    public static string Describe()
    {
#if DEBUG && TRACE_ENABLED
        const string mode = "debug-trace";
#elif DEBUG
        const string mode = "debug";
#else
        const string mode = "release";
#endif

#pragma warning disable CS0168, CS0219
        int unused;
#pragma warning restore CS0168
#warning This is a sample warning directive
#line 200 "Generated.cs"
        var x = 1;
#line default
#line hidden
        var y = 2;
#nullable disable
        string legacy = null;
#nullable restore
        return mode + x + y + legacy;
    }
}
