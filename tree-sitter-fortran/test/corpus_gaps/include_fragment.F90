! A fragment meant for `#include` inside a module: declarations with no
! program unit around them are an ERROR (they are not a compilable file either).
  integer, parameter, public :: nf_noerr = 0
  integer, external :: nf_create
