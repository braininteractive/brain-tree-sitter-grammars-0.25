% MATLAB accepts a chain of colon operators, `a:b:c:d` (read as `(a:b:c):d`);
% the grammar's range takes two or three operands, so this is an ERROR.
[X, Y] = meshgrid(0:n-1:0:n-1);
