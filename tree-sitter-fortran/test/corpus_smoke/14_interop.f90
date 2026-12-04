! C interoperability with iso_c_binding and bind(c).
module c_interop
  use, intrinsic :: iso_c_binding
  implicit none
  private
  public :: c_vec, c_add, call_c_sqrt

  type, bind(c) :: c_vec
    real(c_double) :: x, y, z
  end type c_vec

  enum, bind(c)
    enumerator :: red = 1, green, blue
  end enum

  interface
    function c_sqrt(x) bind(c, name='sqrt') result(r)
      import :: c_double
      real(c_double), value :: x
      real(c_double) :: r
    end function c_sqrt

    subroutine c_free(p) bind(c, name='free')
      import :: c_ptr
      type(c_ptr), value :: p
    end subroutine c_free
  end interface

contains

  function c_add(a, b) result(s) bind(c, name='fortran_add')
    integer(c_int), value, intent(in) :: a, b
    integer(c_int) :: s
    s = a + b
  end function c_add

  subroutine call_c_sqrt(x, out) bind(c)
    real(c_double), intent(in) :: x
    real(c_double), intent(out) :: out
    out = c_sqrt(x)
  end subroutine call_c_sqrt

  subroutine view(cp, n) bind(c, name='view_array')
    type(c_ptr), value :: cp
    integer(c_size_t), value :: n
    real(c_float), pointer :: arr(:)
    character(kind=c_char, len=1), target :: buffer(16)
    type(c_funptr) :: fp
    call c_f_pointer(cp, arr, [n])
    arr = 0.0_c_float
    if (c_associated(cp, c_loc(buffer))) print *, 'same'
    fp = c_funloc(call_c_sqrt)
    buffer(1) = c_null_char
  end subroutine view
end module c_interop
