% Dynamic database: assert, retract and friends.

:- dynamic counter/1, fact/2.
:- dynamic(visited/1).

init :-
    retractall(counter(_)),
    assertz(counter(0)).

increment :-
    retract(counter(N)),
    N1 is N + 1,
    assertz(counter(N1)).

remember(K, V) :-
    (   fact(K, _)
    ->  retract(fact(K, _))
    ;   true
    ),
    asserta(fact(K, V)).

forget_all :- retractall(fact(_, _)), abolish(visited/1).

store_rule :- assertz((double(X, Y) :- Y is X * 2)).

global_state :-
    nb_setval(total, 0),
    nb_getval(total, T0),
    T is T0 + 1,
    b_setval(total, T),
    recorda(log, entry(T), Ref),
    recorded(log, entry(_), Ref),
    erase(Ref).

all_facts(L) :- findall(K-V, fact(K, V), L).
grouped(Ks) :- bagof(K, V^fact(K, V), Ks).
unique(Ks) :- setof(K, V^fact(K, V), Ks).
count(N) :- aggregate_all(count, fact(_, _), N).
