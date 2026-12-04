! Submodules with separate module procedures (Fortran 2008+).
module geometry
  implicit none
  private
  public :: area, perimeter

  interface
    module function area(r) result(a)
      real, intent(in) :: r
      real :: a
    end function area

    module subroutine perimeter(r, p)
      real, intent(in) :: r
      real, intent(out) :: p
    end subroutine perimeter
  end interface
end module geometry

submodule (geometry) geometry_impl
  implicit none
  real, parameter :: pi = 4.0 * atan(1.0)
contains
  module function area(r) result(a)
    real, intent(in) :: r
    real :: a
    a = pi * r**2
  end function area

  module procedure perimeter
    p = 2.0 * pi * r
  end procedure perimeter
end submodule geometry_impl

submodule (geometry:geometry_impl) geometry_extra
  implicit none
contains
  subroutine helper()
    print *, 'helper'
  end subroutine helper
end submodule geometry_extra
