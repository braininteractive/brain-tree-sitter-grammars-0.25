% Exceptions: catch/throw and cleanup.

safe_divide(X, Y, Z) :-
    catch(Z is X / Y,
          error(evaluation_error(zero_divisor), _),
          ( print_message(warning, format("division by zero", [])), Z = inf )).

check_positive(X) :-
    (   X > 0
    ->  true
    ;   throw(error(domain_error(positive, X), check_positive/1))
    ).

with_file(File, Goal) :-
    setup_call_cleanup(
        open(File, read, Stream),
        call(Goal, Stream),
        close(Stream)).

run(Goal) :-
    catch(Goal, E,
          (   E = error(Formal, _)
          ->  format(user_error, "error: ~q~n", [Formal])
          ;   print_message(error, E)
          )).

must(X) :- must_be(integer, X), type_error(atom, X).

rethrow :- catch(throw(my_error), my_error, throw(wrapped(my_error))).

cleanup :- call_cleanup(member(_, [1, 2]), writeln(done)).
