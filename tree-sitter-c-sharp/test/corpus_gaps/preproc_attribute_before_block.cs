// An attribute list right before a block of whole declarations: the block is
// read as attribute lists, which its branches are not (`MISSING #endif`).
class Runtime
{
    [Guard("browser")]
#if MODERN
    public static readonly bool IsWasm = Detect();
#else
    public static readonly bool IsWasm = false;
#endif
}
