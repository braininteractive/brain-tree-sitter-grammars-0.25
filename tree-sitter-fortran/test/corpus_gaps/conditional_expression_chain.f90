! Fortran 2023: a chained conditional expression parses without errors but nests
! to the left, `(x > 1 ? 1 : x < -1) ? -1 : x`, instead of the standard's
! `x > 1 ? 1 : (x < -1 ? -1 : x)`.
program cond
  implicit none
  real :: x, y
  x = 0.5
  y = (x > 1.0 ? 1.0 : x < -1.0 ? -1.0 : x)
end program cond
