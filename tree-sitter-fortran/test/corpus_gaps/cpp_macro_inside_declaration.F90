! The C preprocessor is not run: a macro that expands to part of a declaration
! (here `, allocatable`, or nothing) between the type and its attributes is an ERROR.
#define ALLOCABLE_ , allocatable
module grid
  real ALLOCABLE_, dimension(:,:) :: area
end module grid

! Likewise a macro that expands to the start of a statement, its operands after it.
#define FATAL write(0,*) 'FATAL: ',
subroutine check(n)
  integer :: n
  if (n < 0) FATAL 'negative size'
end subroutine check
