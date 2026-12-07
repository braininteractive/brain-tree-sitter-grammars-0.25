program p
  real :: napier_constant = 2.71828
  ! a name split by a continuation: legal, a token may be split when
  ! the continued line starts with &
  write(*,*) napier_&
  &constant
end program p
