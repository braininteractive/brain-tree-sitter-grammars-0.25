! The C preprocessor is not run: a conditional whose branches each hold only the
! opening statement of a construct (here two alternative headers of one interface
! body) is an ERROR; the construct's body and end follow the #endif.
module ext
  interface
#ifdef WITH_BIND_C
    subroutine solve(n, x) bind(c)
#else
    subroutine solve(n, x)
#endif
      integer :: n
      real :: x(n)
    end subroutine solve
  end interface
end module ext

! Likewise a conditional that holds the last statements of an `if` block and the
! start of its `else` block: the `end if` follows the #endif.
subroutine init(once)
  logical :: once
  if (once) then
    once = .false.
#if HAVE_LOCAL_ACCESS
    call reset()
  else
    call check()
#endif
  end if
end subroutine init
