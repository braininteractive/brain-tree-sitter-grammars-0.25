! do concurrent with masks and locality specifiers (Fortran 2018).
subroutine smooth(n, a, b)
  implicit none
  integer, intent(in) :: n
  real, intent(in) :: a(n)
  real, intent(out) :: b(n)
  integer :: i
  real :: tmp

  do concurrent (i = 2:n-1)
    b(i) = (a(i-1) + a(i) + a(i+1)) / 3.0
  end do

  do concurrent (i = 1:n, a(i) > 0.0) local(tmp) shared(a, b)
    tmp = sqrt(a(i))
    b(i) = tmp
  end do

  do concurrent (integer :: k = 1:n) default(none) shared(b) local_init(n)
    b(k) = b(k) + real(n)
  end do
end subroutine smooth

subroutine grid(nx, ny, u)
  implicit none
  integer, intent(in) :: nx, ny
  real, intent(inout) :: u(nx, ny)
  integer :: i, j
  do concurrent (i = 1:nx, j = 1:ny:2, i /= j)
    u(i, j) = 0.5 * u(i, j)
  end do
end subroutine grid
