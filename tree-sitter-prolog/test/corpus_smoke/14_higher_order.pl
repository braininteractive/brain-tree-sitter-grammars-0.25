% Higher-order predicates and library(yall) lambdas.

:- use_module(library(yall)).
:- use_module(library(apply)).

double_all(L, D) :- maplist([X, Y]>>(Y is X * 2), L, D).
sum_all(L, S) :- foldl([X, A0, A]>>(A is A0 + X), L, 0, S).
evens(L, E) :- include([X]>>(X mod 2 =:= 0), L, E).
odds(L, O) :- exclude([X]>>(0 is X mod 2), L, O).
scaled(F, L, R) :- maplist(\X^Y^(Y is X * F), L, R).
closure(N, L, R) :- maplist({N}/[X, Y]>>(Y is X + N), L, R).

compose(F, G, X, Z) :- call(G, X, Y), call(F, Y, Z).

squares(N, Sq) :- findall(Y, (between(1, N, X), Y is X * X), Sq).
pairs_by(L, Ps) :- findall(X-Y, (member(X, L), member(Y, L), X @< Y), Ps).

apply_twice(G, X, Z) :- call(G, X, Y), call(G, Y, Z).
