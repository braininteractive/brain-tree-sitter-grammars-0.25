function [total, avg, varargout] = summarize(values, varargin)
%SUMMARIZE Summarize a numeric vector.
%   [TOTAL, AVG] = SUMMARIZE(VALUES) returns the sum and mean.
%   [TOTAL, AVG, MAXV] = SUMMARIZE(VALUES, 'max') also returns the maximum.
%
%   See also SUM, MEAN.

if nargin < 1
    error('summarize:noInput', 'At least one input is required.');
end

total = sum(values);
avg = total / numel(values);

if nargout > 2
    varargout{1} = local_max(values);
end

counter = 0;
increment();
increment();
fprintf('nested counter: %d\n', counter);

    function increment()
        counter = counter + 1;
    end
end

function m = local_max(v)
% Local function: returns the maximum element.
m = v(1);
for k = 2:numel(v)
    if v(k) > m
        m = v(k);
    end
end
end

function [] = noop(~, ~)
end
