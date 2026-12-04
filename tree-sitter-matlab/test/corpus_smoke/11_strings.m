% Strings, character vectors and the transpose operator.
c = 'single quoted char vector';
q = 'it''s quoted';
s = "double quoted string";
d = "she said ""hi""";
e = '';
f = "";
mixed = ['abc', 'def'];
arr = ["one", "two", "three"];
joined = s + " and more";
n = strlength(arr);
fmt = sprintf('%d items\n', 3);
esc = sprintf("tab\tnew\\line");

v = [1 2 3];
vt = v';
vtt = v.';
w = [v' v'];
x = v'';
y = (v + 1)';
z = c';
m = magic(3)' * 2;
transposed_cell = {1, 2}';
str_in_matrix = [ 'a' 'b' ];
num = str2double('3.14');
t = string(42) + "!";
p = strjoin(["a", "b"], ', ');
contains(s, "quoted")
