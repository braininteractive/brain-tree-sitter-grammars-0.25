%% Section one: line comments
% A normal line comment.
x = 1; % trailing comment

%{
A block comment.
It can span many lines and contain code-like text:
y = 2;
%}

%{
    %{
    Nested block comment.
    %}
%}

%% Section two
% Another comment after a cell marker.
y = x + 1; %{ not a block comment when not alone on the line
z = y;

%% Help text style
function helper()
%HELPER One-line summary.
%   Detailed help text.
end
