% Operators declared in the file with op/3 are read as operators. Operators that
% a library declares are not known to the parser: an infix one is read as an
% unknown infix operator at priority 700, but undeclared prefix (outside a
% directive body) and postfix operators are ERRORs, as the upstream corpus test
% "Unknown prefix and postfix operators are errors in their own clause" requires.
:- use_module(library(chr)).

% `handler` is a prefix operator of library(chr): an ERROR here.
h(C) :- C = (handler _).

% `*` as a postfix operator (XPCE types): an ERROR here.
variable(graph, any*, get, "Associated graph").
