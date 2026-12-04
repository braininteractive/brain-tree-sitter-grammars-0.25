C     A fixed-form Fortran 77 program
      PROGRAM HELLO
      INTEGER I, N
      REAL X
      N = 10
      DO 10 I = 1, N
         X = X + REAL(I) *
     &       2.0
   10 CONTINUE
*     star comment
      WRITE(*,*) 'SUM', X
      END
