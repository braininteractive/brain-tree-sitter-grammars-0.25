#include <stdio.h>

/* A C program with a Ragel state machine that counts words. */
%%{
  machine words;
  action count { n++; }
  main := ( space* ( alpha+ %count ) )* space*;
}%%

%% write data;

int count_words(const char *p, const char *pe)
{
  int cs, n = 0;
  const char *eof = pe;
  %% write init;
  %% write exec;
  return n;
}
