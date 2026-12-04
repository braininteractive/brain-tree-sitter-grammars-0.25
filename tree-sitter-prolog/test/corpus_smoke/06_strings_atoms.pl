% Quoted atoms, strings, back-quoted strings and character codes.

atoms(['hello world', 'it''s', 'tab\there', 'new\nline', 'back\\slash',
       'quote\'s', '\x41\', '\101\', [], '[]', {}, '{}', ';', '!', 'Ünïcödé']).

strings(["plain", "with \"escaped\" quotes", "tab\tand newline\n",
         "unicode é", "continued \
line", ""]).

codes(`back-quoted codes`).

chars(C1, C2, C3, C4, C5) :-
    C1 = 0'a,
    C2 = 0' ,
    C3 = 0''',
    C4 = 0'\n,
    C5 = 0'\\.

compare_text :-
    atom_string(A, "text"),
    string_concat("abc", "def", S),
    sub_atom(hello, 1, 3, _, Sub),
    atom_codes(A, Codes),
    string_chars(S, Chars),
    format('~a ~s ~w ~q~n', [A, Codes, Sub, Chars]).

greeting(Name, G) :-
    format(atom(G), "Hello, ~w!", [Name]).
