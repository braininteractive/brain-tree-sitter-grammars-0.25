! Coarrays, image control and teams (Fortran 2008/2018).
program coarrays
  use, intrinsic :: iso_fortran_env, only: team_type, event_type, lock_type
  implicit none
  integer :: counter[*]
  real, allocatable :: field(:)[:]
  real :: grid(10, 10)[2, *]
  type(event_type) :: ready[*]
  type(lock_type) :: guard[*]
  type(team_type) :: half
  integer :: me, n, total, status
  character(len=64) :: message

  me = this_image()
  n = num_images()
  counter = me
  allocate(field(100)[*])
  field = real(me)

  sync all

  if (me == 1) then
    total = 0
    do status = 1, n
      total = total + counter[status]
    end do
    print *, 'sum of images:', total
  end if

  sync images (*)
  sync images ([1, 2], stat=status, errmsg=message)
  sync memory

  critical
    counter[1] = counter[1] + 1
  end critical

  lock (guard[1])
  grid(1, 1)[1, 1] = 0.0
  unlock (guard[1])

  if (me > 1) event post (ready[1])
  if (me == 1) event wait (ready, until_count=n - 1)

  call co_sum(counter)
  call co_max(field, result_image=1)
  call co_broadcast(total, source_image=1)

  form team (1 + mod(me, 2), half)
  change team (half)
    print *, 'team image', this_image(), 'of', num_images()
  end team

  deallocate(field)
  if (counter < 0) error stop 'negative counter', quiet=.true.
  if (status /= 0) error stop 2
end program coarrays
