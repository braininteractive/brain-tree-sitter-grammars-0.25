! An `#include` that supplies part of a statement (here the dummy arguments):
! without the included text the statement is incomplete, an ERROR.
module m
contains
  subroutine init(me,&
#include "init_dummy_arguments.inc"
                  )
    integer :: me
  end subroutine init
end module m
