// The first branch of a block is read when no structural reading fits, so a
// first branch that is not valid C# (dead code under `#if false`, or a
// configuration nobody builds) is an error, though the compiler skips it.
class Legacy
{
#if false
    union { int a; float b; };
#endif
    int Value() => 1;
}
