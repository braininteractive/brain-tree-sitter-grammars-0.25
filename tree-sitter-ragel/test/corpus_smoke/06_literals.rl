%%{
machine literals;

# numbers in decimal, hex and signed form
zero = 0;
nine = 9;
byte = 0xFF;
low = 0x0a;
neg = -1;
pos = 7 $+1;
main := zero | nine | byte | low | neg | pos;
}%%
