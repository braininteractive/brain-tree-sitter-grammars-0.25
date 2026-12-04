! Control constructs: associate, block, named loops, if/else, case.
program constructs
  implicit none
  integer :: i, j, total, code
  real :: matrix(3, 3)
  character(len=8) :: word

  matrix = reshape([(real(i), i = 1, 9)], [3, 3])
  total = 0

  outer: do i = 1, 3
    inner: do j = 1, 3
      if (j > i) cycle outer
      if (matrix(i, j) > 8.0) exit outer
      total = total + int(matrix(i, j))
    end do inner
  end do outer

  associate (diag => [(matrix(i, i), i = 1, 3)], n => size(matrix, 1))
    print *, 'trace', sum(diag), 'n', n
  end associate

  block
    integer :: local_tmp
    local_tmp = total * 2
    print *, local_tmp
  end block

  named_block: block
    if (total < 0) exit named_block
    print *, 'positive'
  end block named_block

  i = 0
  do while (i < 5)
    i = i + 1
  end do

  do
    i = i - 1
    if (i <= 0) exit
  end do

  if (total > 10) then
    word = 'big'
  else if (total > 5) then
    word = 'medium'
  else
    word = 'small'
  end if

  select case (total)
  case (:0)
    code = -1
  case (1:9)
    code = 1
  case (10, 20, 30)
    code = 2
  case default
    code = 3
  end select

  select case (trim(word))
  case ('big', 'medium')
    print *, 'large-ish'
  case default
    print *, word
  end select

  if (code /= 0) print *, code
  goto 100
100 continue
end program constructs
