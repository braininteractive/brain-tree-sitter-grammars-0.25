% SWI-Prolog dicts.

person(_{name: "Alice", age: 30}).
point(point{x: 1, y: 2}).
empty(_{}).

name_of(P, N) :- get_dict(name, P, N).
older(P0, P) :- Age is P0.age + 1, P = P0.put(age, Age).

coords(P, X, Y) :- X = P.x, Y = P.get(y).

nested(_{inner: _{value: 42}, list: [1, 2, 3]}).

update :-
    D0 = _{a: 1},
    put_dict(b, D0, 2, D1),
    dict_pairs(D1, Tag, Pairs),
    writeln(Tag-Pairs).
