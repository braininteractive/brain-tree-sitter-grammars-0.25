% Cell arrays and structures.
c = {1, 'two', [3 4 5]; {6}, @sin, "seven"};
first = c{1, 1};
row = c(1, :);
nested = c{2, 1}{1};
c{end+1, 1} = 'added';
[a, b] = c{1, 1:2};
empty_cell = {};
cell_col = cell(3, 1);

s.name = 'Ada';
s.age = 36;
s.address.city = 'London';
s.scores = [90 85 77];
field = 'age';
age = s.(field);
s.(field) = age + 1;

people(1).name = 'Alan';
people(2).name = 'Grace';
names = {people.name};
p = struct('name', {'x', 'y'}, 'value', {1, 2});
fields = fieldnames(s);
has_age = isfield(s, 'age');
s = rmfield(s, 'scores');
t = struct();
t.list{3} = 'third';
t.matrix(2, 3) = 7;
data = s.address.city(1:3);
