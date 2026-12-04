! Assumed-rank dummies and select rank (Fortran 2018).
module rank_tools
  implicit none
contains
  subroutine describe(a)
    real, intent(in) :: a(..)
    select rank (a)
    rank (0)
      print *, 'scalar', a
    rank (1)
      print *, 'vector of size', size(a)
    rank (2)
      print *, 'matrix', shape(a)
    rank (*)
      print *, 'assumed size'
    rank default
      print *, 'rank', rank(a)
    end select
  end subroutine describe

  subroutine named(x)
    integer, dimension(..), intent(inout) :: x
    r: select rank (y => x)
    rank (1)
      y = 0
    rank default
      continue
    end select r
  end subroutine named
end module rank_tools
