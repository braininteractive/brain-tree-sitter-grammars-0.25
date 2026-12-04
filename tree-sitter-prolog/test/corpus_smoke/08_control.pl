% Control constructs: cut, negation, if-then-else, disjunction.

max_of(X, Y, X) :- X >= Y, !.
max_of(_, Y, Y).

classify(N, Class) :-
    (   N < 0
    ->  Class = negative
    ;   N =:= 0
    ->  Class = zero
    ;   Class = positive
    ).

not_member(X, L) :- \+ member(X, L).

either(X) :- ( X = a ; X = b ; X = c ).

soft(X) :- ( member(X, [1, 2, 3]) *-> true ; X = none ).

once_only(X) :- once(member(X, [a, b])), ignore(fail).

loop(N) :-
    between(1, N, I),
    format("~d~n", [I]),
    fail.
loop(_).

all_positive(L) :- forall(member(X, L), X > 0).

guarded(X) :- X > 0, !, writeln(positive).
guarded(_) :- writeln(other), true.

deep(X) :- ( X = 1, ! ; X = 2 ), \+ \+ X = 1.

call_n(G, X, Y) :- call(G, X, Y), G =.. [F|Args], functor(G, F, _), length(Args, _).
