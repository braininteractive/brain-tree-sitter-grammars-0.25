% User-defined operators declared with op/3 and then used.

:- op(700, xfx, ===>).
:- op(200, xfy, ::).

rule(a ===> b).
rule(b ===> c).

follows(X, Z) :- rule(X ===> Z).
follows(X, Z) :- rule(X ===> Y), follows(Y, Z).

typed(name::atom).
typed(age::integer).

fact(0, 1) :- !.
fact(N, F) :-
    N > 0,
    N1 is N - 1,
    fact(N1, F1),
    F is N * F1.

% Standard operators as atoms and in prefix form.
ops([+, -, *, /, (:-), (-->)]).
compare_all :- X = (a :- b), X = (H :- B), writeq(H-B).
arith(X) :- X is -(3) + (- 2) * 2 ** 3 mod 5 // 2 rem 1.
bits(X) :- X is (1 << 4) \/ (3 /\ 2) xor 1 >> 1.
