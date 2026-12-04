% ISO Prolog (Scryer, Trealla) reads `-{a}` as `-` applied to the curly term `{a}`;
% SWI-Prolog, which this grammar follows, reads an atom touching `{` as a dict tag
% (`#{}`, `point{x: 1}`), so `-{a}` is a dict with a malformed pair: an ERROR.
t :- writeq(-{a}), writeq([+{a}, +[]]).
