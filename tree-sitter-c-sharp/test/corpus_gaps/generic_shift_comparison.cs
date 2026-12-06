// `a < b >> c` compares `a` with `b >> c` (C# spec, grammar ambiguities: `>` after a
// possible type argument list is not one of the tokens that keep it). It is read as
// the generic name `a<b>` followed by `> c`: no ERROR, a wrong tree.
class Bits
{
    bool Fits(int index, int length) => index < length >> 3;
}
