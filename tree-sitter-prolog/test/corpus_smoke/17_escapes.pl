% Escape sequences in quoted atoms, strings and back-quoted strings.
a('\x41\', 'x').
a('\x41', 'x').
a('\101\', '\101', 'y').
a('\x41\\n', 'z').
a('\x41 b', '\x41''s', 'q').
a("\x41\", "b").
a(`\x41\`, `c`).
a('tab\there', 'new\nline', 'back\\slash', 'quote\'s', 'line\
continued', 'esc\e').
c(0'\x41\, 0'\101\, 0'a).
k(X) :- X = 'it''s', Y = "say ""hi""", Z = `a``b`, w(Y, Z).
