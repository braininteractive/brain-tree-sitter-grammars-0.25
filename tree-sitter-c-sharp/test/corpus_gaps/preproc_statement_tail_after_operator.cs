// A block whose branches end the statement (`x; #else y;`) right after a binary
// operator. `return`, `=`, `=>` and `? :` before the block are supported.
class Chain
{
    Task Next(Task? previous)
    {
        return previous ??
#if MODERN
            Task.CompletedTask;
#else
            Task.FromResult(0);
#endif
    }
}
