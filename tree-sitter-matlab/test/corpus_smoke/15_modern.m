% Modern MATLAB syntax (R2021a and later).
x = linspace(0, 1, 50);
y = x.^2;

% Name=value arguments in function calls (R2021a).
plot(x, y, LineWidth=2, Color="red");
fig = figure(Name="Results", Visible="off");
opts = detectImportOptions("data.csv", Delimiter=",");

% String arrays and dictionaries (R2022b).
keys = ["alpha", "beta"];
d = dictionary(keys, [1 2]);
d("gamma") = 3;
v = d("alpha");

% Tables and timetables.
T = table([1; 2], ["a"; "b"], VariableNames=["id", "label"]);
T.score = [0.5; 0.7];
row = T(T.id == 2, :);
names = T.Properties.VariableNames;

% Hexadecimal and binary literals (R2019b).
mask = 0xFF;
flags = 0b1010;
big = 0x7FFFu32;
small = 0b11s8;

% Meta-class queries and package functions.
mc = ?BankAccount;
mpath = matlab.project.rootProject;
n = numel(keys);
