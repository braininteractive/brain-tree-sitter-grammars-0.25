! Fortran 2023 features.
module f2023
  use, intrinsic :: iso_c_binding, only: c_int
  implicit none
  private
  public :: colour, clip, total, twice, describe

  ! Enumeration types.
  enumeration type, public :: colour
    enumerator :: red, green, blue
  end enumeration type colour

  ! Named interoperable enum.
  enum, bind(c) :: flags_t
    enumerator :: flag_read = 1, flag_write = 2
  end enum

  integer, parameter :: lk = selected_logical_kind(8)

contains

  ! Conditional expressions and the .nil. conditional argument.
  pure real function clip(x, limit)
    real, intent(in) :: x
    real, intent(in), optional :: limit
    clip = (present(limit) ? min(x, limit) : x)
  end function clip

  subroutine call_with_optional(x)
    real, intent(in) :: x
    print *, clip(x, (x > 0.0 ? 1.0 : .nil.))
  end subroutine call_with_optional

  ! do concurrent with a reduce locality specifier.
  real function total(a)
    real, intent(in) :: a(:)
    integer :: i
    total = 0.0
    do concurrent (i = 1:size(a)) reduce(+:total)
      total = total + a(i)
    end do
  end function total

  ! Simple procedures.
  simple function twice(x) result(y)
    real, intent(in) :: x
    real :: y
    y = 2.0 * x
  end function twice

  ! typeof / classof declarations and rank-independent subscripts.
  subroutine describe(a, idx)
    real, intent(in) :: a(:, :)
    integer, intent(in) :: idx(2)
    typeof(a), allocatable :: copy(:, :)
    real, rank(2), allocatable :: m
    copy = a
    m = a
    print *, copy(@idx), m(@idx)
    print *, sind(30.0), cosd(60.0), tanpi(0.25)
  end subroutine describe

  ! notify variables on coarrays.
  subroutine signal(x, nv)
    use, intrinsic :: iso_fortran_env, only: notify_type
    real, intent(inout) :: x[*]
    type(notify_type), intent(inout) :: nv[*]
    if (this_image() == 1) x[2, notify=nv] = 1.0
    if (this_image() == 2) notify wait (nv, until_count=1)
  end subroutine signal
end module f2023
