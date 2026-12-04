% Anonymous functions and function handles.
square = @(x) x.^2;
add = @(a, b) a + b;
compose = @(f, g) @(x) f(g(x));
noargs = @() disp('called');

h = @sin;
g = @plus;
k = @obj.method;

y = square(3) + add(1, 2);
z = compose(square, @sqrt);
w = z(16);
noargs();

vals = arrayfun(@(v) v * 2, 1:5);
names = cellfun(@(s) upper(s), {'a', 'bb', 'ccc'}, 'UniformOutput', false);
lens = cellfun(@numel, names);
sorted = sort(vals, 'descend');
result = fzero(@(x) x^3 - 2*x - 5, 2);
integral(@(t) exp(-t.^2), 0, Inf)
