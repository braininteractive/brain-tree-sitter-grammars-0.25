! Procedure attributes: pure, elemental, impure, recursive, non_recursive.
module procedures
  implicit none
contains
  pure integer function square(x)
    integer, intent(in) :: x
    square = x * x
  end function square

  elemental real function clamp(x, lo, hi)
    real, intent(in) :: x, lo, hi
    clamp = max(lo, min(x, hi))
  end function clamp

  impure elemental subroutine log_value(x)
    real, intent(in) :: x
    print *, x
  end subroutine log_value

  recursive function factorial(n) result(f)
    integer, intent(in) :: n
    integer :: f
    if (n <= 1) then
      f = 1
    else
      f = n * factorial(n - 1)
    end if
  end function factorial

  non_recursive subroutine fill(a, v)
    real, contiguous, intent(out) :: a(:)
    real, intent(in), optional :: v
    if (present(v)) then
      a = v
    else
      a = 0.0
    end if
  end subroutine fill

  module subroutine resize(buf, n)
    real, allocatable, intent(inout) :: buf(:)
    integer, value :: n
    real, allocatable :: tmp(:)
    allocate(tmp(n), source=0.0)
    if (allocated(buf)) tmp(1:min(n, size(buf))) = buf(1:min(n, size(buf)))
    call move_alloc(tmp, buf)
  end subroutine resize

  subroutine point_at(p, target_array)
    real, pointer, intent(out) :: p(:)
    real, target, intent(in) :: target_array(:)
    p => target_array(2:)
    nullify(p)
    p => target_array
    if (associated(p, target_array)) print *, 'associated'
  end subroutine point_at

  function apply(f, x) result(y)
    procedure(square) :: f
    integer, intent(in) :: x
    integer :: y
    y = f(x)
  end function apply

  integer function counter() result(c)
    integer, save :: calls = 0
    calls = calls + 1
    c = calls
  end function counter
end module procedures
