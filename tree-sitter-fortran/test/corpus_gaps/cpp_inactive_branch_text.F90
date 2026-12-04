! Text in a preprocessor branch that the build never compiles need not be
! Fortran; the parser reads every branch, so this is an ERROR.
subroutine s()
  print *, 'hello'
#ifndef TESTMACRO
  This breaks the build.
#endif
end subroutine s
