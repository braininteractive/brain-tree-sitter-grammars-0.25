% Parallel constructs: parfor and spmd.
n = 100;
results = zeros(1, n);
parfor i = 1:n
    results(i) = expensive(i);
end

parfor (j = 1:n, 4)
    results(j) = results(j) + 1;
end

spmd
    local = labindex * 2;
    total = spmdPlus(local);
end

spmd (2)
    disp(spmdIndex);
end

future = parfeval(@expensive, 1, 10);
value = fetchOutputs(future);

function y = expensive(x)
y = sum(1:x);
end
