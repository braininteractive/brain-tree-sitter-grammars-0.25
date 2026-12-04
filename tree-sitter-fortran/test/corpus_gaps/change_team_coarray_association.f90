! Fortran 2018: coarray association in CHANGE TEAM (`b[*] => a`) is an ERROR.
program teams
  use, intrinsic :: iso_fortran_env, only: team_type
  implicit none
  type(team_type) :: t
  real :: a[*]
  integer :: st
  form team (1 + mod(this_image(), 2), t)
  change team (t, b[*] => a, stat=st)
    b = 0.0
  end team
end program teams
