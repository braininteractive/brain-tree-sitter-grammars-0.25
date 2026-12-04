// `await` and `and` naming a pattern variable (legal outside async code and
// where no pattern combinator is meant).
class Names
{
    object First(object operation) => operation switch
    {
        IAwaitOperation await => await.Operation,
        _ => operation,
    };

    bool Both(object condition) =>
        condition is Binary { Kind: Kind.And } and ? Check(and.Left) : false;
}
