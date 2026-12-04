! C preprocessor directives in Fortran source.
#include "config.h"
#define BUFFER_SIZE 1024
#define SQUARE(x) ((x) * (x))

module preprocessed
  implicit none
#ifdef USE_DOUBLE
  integer, parameter :: wp = kind(1.0d0)
#else
  integer, parameter :: wp = kind(1.0)
#endif
  integer, parameter :: buffer_size = BUFFER_SIZE
contains
  subroutine report(x)
    real(wp), intent(in) :: x
#if defined(DEBUG) && DEBUG > 1
    print *, 'debug value', x
#elif defined(VERBOSE)
    print *, x
#endif
    print *, SQUARE(x)
  end subroutine report
end module preprocessed
#undef SQUARE
