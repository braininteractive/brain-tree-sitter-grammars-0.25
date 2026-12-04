% Line continuation with ellipsis.
total = 1 + 2 + ...
        3 + 4 + ... comment text after the ellipsis is ignored
        5;

M = [1, 2, 3, ...
     4, 5, 6; ...
     7, 8, 9, ...
     10, 11, 12];

result = some_function(argument_one, ...
                       argument_two, ...   % trailing comment
                       'Name', 'value');

msg = ['first part ', ...
       'second part'];

if total > 10 && ...
        numel(M) > 3
    disp('both');
end

function r = some_function(a, b, varargin)
r = a + b + numel(varargin);
end
