#!/usr/bin/env swipl
% Line comment at the top level.

/* A block comment
   spanning several lines. */

fact(1). % trailing comment
fact(/* inline block */ 2).

/* Comment with % and 'quotes' and "strings" inside. */
rule(X) :-
    % comment inside a body
    fact(X),   /* another one */
    X > 0.

%% Double percent comment.
%%% Section header %%%
