! Character data, concatenation, continuation lines and comments.
program strings
  implicit none
  character(len=*), parameter :: single = 'it''s single-quoted'
  character(len=*), parameter :: double = "say ""hello"""
  character(len=:), allocatable :: joined
  character(len=20) :: fixed
  character(kind=selected_char_kind('ISO_10646'), len=10) :: wide
  character :: letter

  joined = single // ' and ' // double
  joined = joined // &
           ' continued on the next line'
  fixed = 'a long string that is &
          &continued inside the literal'
  letter = joined(1:1)
  print *, joined(3:), len(joined), len_trim(fixed), trim(adjustl(fixed))
  print *, index(joined, 'and'), scan(joined, 'aeiou'), verify(fixed, ' ')
  print *, repeat('-', 10), achar(65), iachar('A'), new_line('a')
  wide = 'unicode'
  if (joined == 'x' .or. lge(fixed, 'a') .and. .not. (letter /= 'i')) then
    print *, 'comparison'  ! trailing comment
  end if
  ! a full-line comment
  !$omp parallel
  !$omp end parallel
end program strings
