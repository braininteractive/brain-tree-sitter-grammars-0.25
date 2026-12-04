% Indexing with end, colon and logical masks.
v = 1:10;
last = v(end);
tail = v(end-2:end);
every_other = v(1:2:end);
reversed = v(end:-1:1);
middle = v(2:end-1);

M = magic(4);
last_col = M(:, end);
corner = M(end, end);
block = M(2:end, [1 end]);
M(end+1, :) = 0;
linear = M(:);

c = {1, 2, 3};
last_cell = c{end};
c(end) = [];

mask = v > 5;
big = v(mask);
v(v < 3) = 0;
idx = find(v == 7, 1);
nested = M(M(:, 1) > 2, end);
s.data = [4 5 6];
s.data(end) = 9;
x = numel(v(2:end));
