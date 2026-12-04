% Command syntax: function calls without parentheses.
hold on
format long
format compact
close all
clc
warning off
warning('on', 'all')
disp hello
axis equal tight
grid minor
load data.mat x y
save results.mat
more off
pkg_list = ver;
hold off
mex -O myfile.c
clear -regexp ^tmp
print -dpng out.png
cd ..
