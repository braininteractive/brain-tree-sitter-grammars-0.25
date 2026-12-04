! Unlimited polymorphism, select type and allocate with source/mold.
module containers
  implicit none
  type :: base_t
    integer :: id = 0
  end type base_t
contains
  subroutine show(x)
    class(*), intent(in) :: x
    select type (x)
    type is (integer)
      print *, 'integer:', x
    type is (real)
      print *, 'real:', x
    type is (character(len=*))
      print *, 'string: ', x
    class default
      print *, 'unknown type'
    end select
  end subroutine show

  subroutine show_named(item)
    class(*), allocatable, intent(in) :: item
    kind_check: select type (p => item)
    type is (logical)
      print *, p
    class is (base_t)
      print *, 'base'
    end select kind_check
  end subroutine show_named
end module containers

program poly
  use containers
  implicit none
  class(*), allocatable :: anything
  class(*), pointer :: ptr => null()
  integer, target :: n = 42
  real, allocatable :: copy(:), shaped(:)

  allocate(anything, source=3.5)
  call show(anything)
  deallocate(anything)
  allocate(integer :: anything)
  ptr => n
  call show(ptr)
  call show('text')
  allocate(copy, source=[1.0, 2.0, 3.0])
  allocate(shaped, mold=copy)
  if (same_type_as(copy, shaped) .and. extends_type_of(copy, shaped)) then
    print *, 'same'
  end if
end program poly
