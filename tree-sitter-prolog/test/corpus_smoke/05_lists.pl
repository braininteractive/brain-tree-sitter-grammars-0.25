% List processing with [H|T] patterns.

my_length([], 0).
my_length([_|T], N) :- my_length(T, N0), N is N0 + 1.

my_append([], L, L).
my_append([H|T], L, [H|R]) :- my_append(T, L, R).

my_reverse(L, R) :- my_reverse(L, [], R).
my_reverse([], Acc, Acc).
my_reverse([H|T], Acc, R) :- my_reverse(T, [H|Acc], R).

last_of([X], X) :- !.
last_of([_|T], X) :- last_of(T, X).

pairs([], []).
pairs([A, B|T], [A-B|Ps]) :- pairs(T, Ps).

nested([[1, 2], [3, [4, 5]], []]).

partition_on(_, [], [], []).
partition_on(P, [X|Xs], [X|Ls], Gs) :- X =< P, !, partition_on(P, Xs, Ls, Gs).
partition_on(P, [X|Xs], Ls, [X|Gs]) :- partition_on(P, Xs, Ls, Gs).

quicksort([], []).
quicksort([P|Xs], Sorted) :-
    partition_on(P, Xs, Ls, Gs),
    quicksort(Ls, SL),
    quicksort(Gs, SG),
    append(SL, [P|SG], Sorted).

sum([], 0).
sum([X|Xs], S) :- sum(Xs, S0), S is S0 + X.

sorted_unique(L, S) :- sort(L, S), msort(L, _), predsort(compare, L, _).
keys(Pairs, Ks) :- pairs_keys(Pairs, Ks), nth0(0, Ks, _), nth1(1, Ks, _).
