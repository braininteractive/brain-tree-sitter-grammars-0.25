% SWI-Prolog 9 features: tabling, single-sided unification, format, strings.

:- use_module(library(tabling)).
:- table fib/2.
:- table path(_, _).

fib(0, 0).
fib(1, 1).
fib(N, F) :-
    N > 1,
    N1 is N - 1, N2 is N - 2,
    fib(N1, F1), fib(N2, F2),
    F is F1 + F2.

edge(a, b). edge(b, c). edge(c, a).
path(X, Y) :- edge(X, Y).
path(X, Y) :- path(X, Z), edge(Z, Y).

% Single-sided unification rules (=>) with guards.
len([], N) => N = 0.
len([_|T], N) => len(T, N0), N is N0 + 1.

sign(X, S), X > 0 => S = positive.
sign(X, S), X < 0 => S = negative.
sign(_, S) => S = zero.

report(Name, Score) :-
    format("~w~t~20|~d~n", [Name, Score]),
    format("~a: ~e ~g ~p~n", [Name, 1.0, 2.0, Score]),
    string_code(1, "abc", C),
    split_string("a,b,,c", ",", "", Parts),
    writeln(C-Parts).

module_qualified :- lists:member(X, [1]), user:writeln(X).
