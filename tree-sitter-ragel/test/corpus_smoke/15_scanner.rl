%%{
  machine lexer;
  alphtype unsigned char;
  access lex->;
  action number { emit(NUMBER, ts, te); }
  main := |*
    digit+ => number;
    alpha alnum* => { emit(IDENT, ts, te); };
    '#' [^\n]* '\n';
    space;
  *|;
}%%

%% write data nofinal;
