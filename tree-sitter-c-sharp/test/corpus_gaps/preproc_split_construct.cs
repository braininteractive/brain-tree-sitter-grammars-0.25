// A conditional group whose branches split a construct is an error where the grammar
// has no form for that split: a parameter list, a return expression continued after
// `#endif`, an `else` clause followed by statements, attribute lists for the member
// after `#endif`. The first branch is the one read.
class Reader
{
    int Read(
#if WIDE
        long offset
#else
        int offset
#endif
        )
    {
#if CHECKED
        return (offset > 0)
#else
        return (offset >= 0)
#endif
            ? 1
            : 0;
    }
}
