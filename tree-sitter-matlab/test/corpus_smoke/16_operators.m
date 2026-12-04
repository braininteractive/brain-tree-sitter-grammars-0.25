% Operators and numeric literals.
a = 3;
b = -2.5e-3;
c = 1i;
d = 2 + 3j;
e = Inf;
f = NaN;
g = pi;

r1 = a + b - a * b / 2 ^ 3;
r2 = [a b] .* [1 2] ./ [3 4] .^ 2;
r3 = [1 2; 3 4] \ [5; 6];
r4 = [1 2] / [3 4];
r5 = ~(a > b) || (a <= b && a ~= b) | (a == b) & true;
r6 = xor(true, false);
r7 = [1 -2];
r8 = [1 - 2];
r9 = [a' b'];
r10 = -a + +b;
r11 = 1:0.5:3;
r12 = (1:3)';
r13 = a >= 0 & ~isempty(b);
r15 = bitand(uint8(12), uint8(10));
