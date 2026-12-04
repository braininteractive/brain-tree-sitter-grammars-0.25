! A complete program with internal procedures and implicit none.
program heat
  implicit none
  integer, parameter :: nx = 50, steps = 100
  real, parameter :: alpha = 0.1
  real :: u(nx), unew(nx)
  integer :: step

  call initialise(u)
  do step = 1, steps
    call advance(u, unew)
    u = unew
    if (mod(step, 25) == 0) call report(step, u)
  end do
  stop 'finished'

contains

  subroutine initialise(field)
    real, intent(out) :: field(:)
    integer :: i
    field = 0.0
    field(size(field) / 2) = 1.0
    do i = 1, size(field)
      field(i) = field(i) + 0.01 * i
    end do
  end subroutine initialise

  subroutine advance(old, new)
    real, intent(in) :: old(:)
    real, intent(out) :: new(:)
    integer :: i
    new(1) = old(1)
    new(nx) = old(nx)
    do i = 2, nx - 1
      new(i) = old(i) + alpha * (old(i-1) - 2.0 * old(i) + old(i+1))
    end do
  end subroutine advance

  subroutine report(step, field)
    integer, intent(in) :: step
    real, intent(in) :: field(:)
    write(*, '(a, i4, a, es12.5)') 'step ', step, ' max ', maxval(field)
  end subroutine report

end program heat
