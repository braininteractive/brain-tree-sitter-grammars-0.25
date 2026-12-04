% SWI-Prolog quasi-quotations.
:- use_module(library(http/html_write)).
:- use_module(library(http/js_write)).

page(Name) --> html({|html(Name)||<p>Hello Name | world</p>|}).
script(Id) --> js_script({|javascript(Id)||
    function show(x) { return x || Id; }
    show(1);
|}).
pair(A, B) :- A = {|string||first|}, B = {|string||second|}.
curly(X) :- X = {a, b}, Y = {}, w(Y).
