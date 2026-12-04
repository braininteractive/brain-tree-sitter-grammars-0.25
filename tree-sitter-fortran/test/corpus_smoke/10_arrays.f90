! Array constructors, implied-do, sections, where and forall.
program arrays
  implicit none
  integer :: i, j
  integer, parameter :: n = 5
  integer :: squares(n), evens(n)
  real :: a(n, n), b(n, n), v(n)
  real, allocatable :: dyn(:, :)
  integer :: ierr
  character(len=80) :: emsg
  logical :: mask(n)

  squares = [(i**2, i = 1, n)]
  evens = (/ (2*i, i = 1, n) /)
  v = [real :: 1, 2, 3, 4, 5]
  a = reshape([((real(i + j), i = 1, n), j = 1, n)], [n, n])
  b = transpose(a)
  mask = v > 2.0

  print *, a(1, :), a(:, 2), a(1:n:2, ::2), a(n:1:-1, 1)
  print *, squares([1, 3, 5])

  where (a > 5.0)
    b = sqrt(a)
  elsewhere (a > 2.0)
    b = a / 2.0
  elsewhere
    b = 0.0
  end where

  where (mask) v = -v

  forall (i = 1:n, j = 1:n, i /= j)
    a(i, j) = 0.0
  end forall

  forall (i = 1:n) a(i, i) = 1.0

  allocate(dyn(n, 2*n), stat=ierr, errmsg=emsg)
  if (ierr /= 0) then
    print *, trim(emsg)
    stop 1
  end if
  dyn(:, :) = 0.0
  dyn(:, 1:n) = matmul(a, b)
  print *, sum(dyn), maxval(dyn, dim=1), any(mask), all(mask), count(mask)
  print *, lbound(dyn), ubound(dyn, 2), size(dyn), shape(dyn)
  deallocate(dyn)
end program arrays
