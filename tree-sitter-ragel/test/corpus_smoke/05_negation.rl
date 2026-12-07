%%{
machine negation;

not_alpha = !alpha;
neg_char = ^'x';
double = !!digit;
main := not_alpha . neg_char . double;
}%%
