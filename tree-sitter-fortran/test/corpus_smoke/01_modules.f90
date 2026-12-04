! Modules: public/private entities, interfaces and use statements.
module constants
  use, intrinsic :: iso_fortran_env, only: real64, int32, output_unit
  implicit none
  private
  public :: dp, pi, greet, operator(.cross.)

  integer, parameter :: dp = real64
  real(dp), parameter :: pi = 3.141592653589793_dp
  real(dp), protected :: tolerance = 1.0e-12_dp

  interface operator(.cross.)
    module procedure cross_product
  end interface operator(.cross.)

  interface greet
    module procedure greet_name, greet_default
  end interface greet

contains

  pure function cross_product(a, b) result(c)
    real(dp), intent(in) :: a(3), b(3)
    real(dp) :: c(3)
    c = [a(2)*b(3) - a(3)*b(2), &
         a(3)*b(1) - a(1)*b(3), &
         a(1)*b(2) - a(2)*b(1)]
  end function cross_product

  subroutine greet_name(name)
    character(len=*), intent(in) :: name
    write (output_unit, '(a)') 'Hello, ' // trim(name) // '!'
  end subroutine greet_name

  subroutine greet_default()
    call greet_name('world')
  end subroutine greet_default

end module constants

program use_modules
  use constants, only: dp, pi, greet, operator(.cross.)
  use constants, my_pi => pi
  implicit none
  real(dp) :: x(3) = [1.0_dp, 0.0_dp, 0.0_dp]
  real(dp) :: y(3) = [0.0_dp, 1.0_dp, 0.0_dp]

  call greet()
  call greet('Fortran')
  print *, x .cross. y, my_pi
end program use_modules
