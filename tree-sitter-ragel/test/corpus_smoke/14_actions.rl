%%{
  machine actions;
  action mark { start = fpc; }
  action emit {
    if (fpc > start) {
      emit(start, fpc);
    }
  }
  action nest { fcall inner; }
  action back { fret; }
  inner := ( 'x' | ')' @back )*;
  main := ( alpha+ >mark %emit | '(' @nest | digit $(prio, 1) )*;
}%%
