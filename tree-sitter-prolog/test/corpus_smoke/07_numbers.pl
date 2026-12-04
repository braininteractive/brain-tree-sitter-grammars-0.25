% Numeric literals.

integers([0, 42, -17, 1_000_000, 0x1F, 0xff, 0o755, 0b1011, 16'FF, 2'1010, 36'ZZ]).
floats([3.14, -0.5, 1.0e10, 6.02E23, 1.5e-3, 1.0Inf, -1.0Inf, 1.5NaN]).
chars_as_numbers([0'a, 0'Z, 0'0]).

math(X, Y, Z) :-
    Z is sqrt(X ** 2 + Y ** 2) + abs(-3) + max(X, Y) - min(1, 2)
         + sin(pi / 2) + exp(1) + log(10) + truncate(3.7)
         + float_integer_part(2.5) + gcd(12, 18) + msb(1024)
         + cot(1.0) + atan2(1, 1) + copysign(1, -0.0) + e.

compare_nums :-
    1 =:= 1.0,
    1 =\= 2,
    2 > 1,
    1 < 2,
    1 >= 1,
    1 =< 1,
    3 == 3,
    succ(3, 4),
    plus(1, 2, 3),
    X is 7 mod 3,
    Y is 7 // 3,
    Z is 2 ^ 100,
    R is 1 rdiv 3,
    writeln([X, Y, Z, R]).
