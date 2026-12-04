% Definite clause grammars.

greeting --> [hello], name.
name --> [world].
name --> [prolog].

digits([D|T]) --> digit(D), digits(T).
digits([D])   --> digit(D).

digit(D) --> [D], { code_type(D, digit) }.

integer(I) -->
    digits(Ds),
    { number_codes(I, Ds) }.

expr(V) --> term(T), expr_rest(T, V).
expr_rest(Acc, V) --> "+", !, term(T), { A1 is Acc + T }, expr_rest(A1, V).
expr_rest(Acc, V) --> "-", !, term(T), { A1 is Acc - T }, expr_rest(A1, V).
expr_rest(V, V) --> [].

term(V) --> integer(V).

% Pushback: look at the next token without consuming it.
peek(C), [C] --> [C].

ws --> [C], { code_type(C, space) }, !, ws.
ws --> [].

list([])     --> [].
list([L|Ls]) --> [L], list(Ls).

anything([]) --> [].
anything([H|T]) --> [H], anything(T).

optional_sign(-1) --> "-", !.
optional_sign(1) --> \+ "-", [].

items(Xs) --> call(sequence_of, Xs).

parse(Codes, V) :- phrase(expr(V), Codes).
parse_rest(Codes, V, Rest) :- phrase(expr(V), Codes, Rest).
