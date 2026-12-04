function out = resample_signal(x, fs, opts)
%RESAMPLE_SIGNAL Resample with input validation via arguments blocks.
arguments
    x (:,1) double {mustBeReal, mustBeFinite}
    fs (1,1) double {mustBePositive} = 1000
    opts.Method (1,1) string {mustBeMember(opts.Method, ["linear", "spline"])} = "linear"
    opts.TargetRate (1,1) double {mustBeInteger, mustBeGreaterThan(opts.TargetRate, 0)} = 500
    opts.Verbose (1,1) logical = false
end

t = (0:numel(x)-1)' / fs;
tq = (0:1/opts.TargetRate:t(end))';
out = interp1(t, x, tq, opts.Method);

if opts.Verbose
    fprintf('resampled %d -> %d samples\n', numel(x), numel(out));
end
end

function total = add_all(values)
arguments (Repeating)
    values double
end
total = 0;
for k = 1:numel(values)
    total = total + sum(values{k});
end
end

function [y, info] = scaled(x, factor)
arguments (Input)
    x double
    factor (1,1) double = 2
end
arguments (Output)
    y double
    info struct
end
y = x * factor;
info = struct('factor', factor);
end
