% Control flow: if, for, while, switch with cell cases, try/catch.
value = 7;

if value > 10
    category = 'large';
elseif value > 5
    category = 'medium';
else
    category = 'small';
end

for k = 1:3
    if k == 2
        continue;
    end
    fprintf('%d\n', k);
end

for col = [1 2; 3 4]
    disp(col);
end

count = 0;
while true
    count = count + 1;
    if count >= 5
        break;
    end
end

switch category
    case 'small'
        code = 1;
    case {'medium', 'large'}
        code = 2;
    otherwise
        code = 0;
end

switch value
    case {1, 2, 3}
        disp('low');
    case 7
        disp('seven');
end

try
    error('demo:failure', 'Something failed: %d', code);
catch ME
    fprintf('caught %s: %s\n', ME.identifier, ME.message);
end

try
    x = undefined_function_xyz();
catch
    x = [];
end

try
    risky();
catch err
    rethrow(err);
end

function risky()
return
end
