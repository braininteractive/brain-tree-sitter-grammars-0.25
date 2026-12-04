:- module(shapes,
          [ area/2,
            perimeter/2,
            op(700, xfx, ===>)
          ]).

:- use_module(library(lists)).
:- use_module(library(apply), [maplist/3, foldl/4]).
:- use_module(library(debug)).
:- ensure_loaded(library(pairs)).

:- dynamic cache/2.
:- discontiguous area/2.
:- multifile user:message_hook/3.
:- meta_predicate with_shape(+, 1).

:- initialization(main, main).

area(circle(R), A) :- A is pi * R ** 2.
area(square(S), A) :- A is S * S.
area(rect(W, H), A) :- A is W * H.

perimeter(circle(R), P) :- P is 2 * pi * R.
perimeter(square(S), P) :- P is 4 * S.

with_shape(Shape, Goal) :- call(Goal, Shape).

total_area(Shapes, Total) :-
    maplist(area, Shapes, Areas),
    sum_list(Areas, Total).

main :-
    total_area([circle(1), square(2)], T),
    format("total = ~4f~n", [T]),
    lists:append([a], [b], L),
    debug(shapes, "list: ~w", [L]).
