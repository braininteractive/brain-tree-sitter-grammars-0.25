! Derived types with type-bound procedures, generic bindings and finalizers.
module shapes
  implicit none
  private
  public :: shape_t, circle_t, vector_t

  type, abstract :: shape_t
    character(len=:), allocatable :: label
  contains
    procedure(area_iface), deferred :: area
    procedure :: describe
    procedure, non_overridable :: name => shape_name
  end type shape_t

  abstract interface
    pure function area_iface(self) result(a)
      import :: shape_t
      class(shape_t), intent(in) :: self
      real :: a
    end function area_iface
  end interface

  type, extends(shape_t) :: circle_t
    real :: radius = 1.0
  contains
    procedure :: area => circle_area
    final :: circle_finalize
  end type circle_t

  type :: vector_t
    real, dimension(3) :: v = 0.0
    real, pointer :: scratch(:) => null()
    procedure(area_iface), pointer, nopass :: callback => null()
  contains
    procedure, private :: add_vectors
    procedure, private :: assign_scalar
    procedure, pass(this) :: scale
    generic :: operator(+) => add_vectors
    generic :: assignment(=) => assign_scalar
    generic, public :: scaled => scale
  end type vector_t

  type, bind(c) :: c_point
    real :: x, y
  end type c_point

  type :: matrix_t(k, n, m)
    integer, kind :: k = kind(1.0)
    integer, len :: n, m
    real(k) :: data(n, m)
  end type matrix_t

contains

  subroutine describe(self)
    class(shape_t), intent(in) :: self
    print '(a, f8.3)', self%label, self%area()
  end subroutine describe

  function shape_name(self) result(n)
    class(shape_t), intent(in) :: self
    character(len=:), allocatable :: n
    n = self%label
  end function shape_name

  pure function circle_area(self) result(a)
    class(circle_t), intent(in) :: self
    real :: a
    a = 3.14159 * self%radius**2
  end function circle_area

  subroutine circle_finalize(self)
    type(circle_t), intent(inout) :: self
    if (allocated(self%label)) deallocate(self%label)
  end subroutine circle_finalize

  function add_vectors(a, b) result(c)
    class(vector_t), intent(in) :: a, b
    type(vector_t) :: c
    c%v = a%v + b%v
  end function add_vectors

  subroutine assign_scalar(lhs, rhs)
    class(vector_t), intent(inout) :: lhs
    real, intent(in) :: rhs
    lhs%v = rhs
  end subroutine assign_scalar

  function scale(this, f) result(r)
    class(vector_t), intent(in) :: this
    real, intent(in) :: f
    type(vector_t) :: r
    r%v = this%v * f
  end function scale

end module shapes

program use_shapes
  use shapes
  implicit none
  type(circle_t) :: c
  type(vector_t) :: a, b, s
  c = circle_t(label='unit', radius=2.0)
  call c%describe()
  a = 1.0
  b = vector_t(v=[1.0, 2.0, 3.0])
  s = a + b
  s = s%scaled(2.0)
end program use_shapes
