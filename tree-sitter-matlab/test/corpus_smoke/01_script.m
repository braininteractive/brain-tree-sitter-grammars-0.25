%% Simple analysis script
% Compute statistics of a random sample.
clear; clc;

n = 100;
rng(42);
data = randn(n, 1) * 2 + 5;

%% Statistics
mu = mean(data);
sigma = std(data);
med = median(data);
fprintf('mean = %.3f, std = %.3f, median = %.3f\n', mu, sigma, med);

%% Matrices
A = [1 2 3; 4 5 6; 7 8 10];
b = [1; 2; 3];
x = A \ b;
I = eye(3);
B = A * I + A .* 2 - A ./ 3 + A .^ 2;
C = A';
D = A.';
disp(x)
disp(B(1, :))

%% Plotting
t = linspace(0, 2*pi, 200);
figure;
plot(t, sin(t), 'r-', t, cos(t), 'b--');
xlabel('t'); ylabel('value');
legend('sin', 'cos');
title(sprintf('n = %d', n));
