! Literal constants and operators.
program literals
  use, intrinsic :: iso_fortran_env, only: int64, real32, real64
  implicit none (type, external)
  integer(int64) :: big
  real(real64) :: d
  real(real32) :: s
  complex :: z
  logical :: flag
  integer :: bits

  big = 9223372036854775807_int64
  d = 1.0d-10 + 2.5e3_real64 + 6.02E+23_real64 + .5_real64
  s = 1.0 + 3. + 1e5
  z = (1.0, -2.5)
  flag = .true. .and. .not. .false. .or. (1 < 2) .eqv. (3 .ge. 2) .neqv. .false.
  bits = int(z'FF') + int(b'1010') + int(o'17') + int(Z"1f")
  bits = iand(bits, 255) + ishft(bits, 2) + ieor(1, 3)
  flag = (1 .eq. 1) .and. (2 .ne. 3) .and. (1 .lt. 2) .and. (2 .le. 2) .and. (3 .gt. 2)
  d = -d**2 + 2.0_real64**(-3) * 4 / 2 - abs(d)
  print *, big, d, s, z, flag, bits, real(z), aimag(z), conjg(z)
end program literals
