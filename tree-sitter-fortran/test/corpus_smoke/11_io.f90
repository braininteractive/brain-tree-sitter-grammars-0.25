! Input/output: open/read/write, format strings, format statements, namelist.
program io_demo
  implicit none
  integer :: unit, ios, n, i
  real :: x, values(3)
  character(len=256) :: msg, line
  character(len=*), parameter :: fmt = '(a, i0, 1x, f10.4)'
  logical :: exists
  namelist /settings/ n, x, values

  n = 3
  x = 2.5
  values = [1.0, 2.0, 3.0]

  open(newunit=unit, file='out.txt', status='replace', action='write', &
       iostat=ios, iomsg=msg)
  if (ios /= 0) error stop trim(msg)
  write(unit, fmt) 'n = ', n, x
  write(unit, '(3(es12.4, :, ", "))') values
  write(unit, 100) n, x
  write(unit, nml=settings)
  write(unit, *) 'list-directed', n, x
  close(unit)

100 format (i5, 2x, f8.3)
200 format ('value: ', g0)

  inquire(file='out.txt', exist=exists)
  open(newunit=unit, file='out.txt', status='old', action='read')
  read(unit, '(a)', iostat=ios) line
  do while (ios == 0)
    read(unit, '(a)', iostat=ios) line
  end do
  rewind(unit)
  read(unit, *, iostat=ios) line
  backspace(unit)
  close(unit, status='delete')

  open(10, file='data.bin', form='unformatted', access='stream')
  write(10) values
  close(10)

  print *, 'done'
  print '(a)', 'formatted print'
  print 200, x
  write(*, '(*(i0, :, ","))') (i, i = 1, n)
  write(*, '(a)', advance='no') 'no newline'
  read(*, nml=settings, iostat=ios)
  flush(6)
end program io_demo
