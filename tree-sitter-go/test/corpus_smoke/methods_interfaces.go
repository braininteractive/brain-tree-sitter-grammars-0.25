package shapes

import (
	"fmt"
	"math"
	"sort"
)

type Shape interface {
	Area() float64
	Perimeter() float64
}

type Circle struct{ R float64 }

type Rect struct{ W, H float64 }

func (c Circle) Area() float64      { return math.Pi * c.R * c.R }
func (c Circle) Perimeter() float64 { return 2 * math.Pi * c.R }

func (r Rect) Area() float64      { return r.W * r.H }
func (r Rect) Perimeter() float64 { return 2 * (r.W + r.H) }

func (r *Rect) Scale(f float64) {
	r.W *= f
	r.H *= f
}

// Compile-time interface checks.
var (
	_ Shape = Circle{}
	_ Shape = (*Rect)(nil)
)

type ByArea []Shape

func (a ByArea) Len() int           { return len(a) }
func (a ByArea) Swap(i, j int)      { a[i], a[j] = a[j], a[i] }
func (a ByArea) Less(i, j int) bool { return a[i].Area() < a[j].Area() }

type Celsius float64

func (c Celsius) String() string { return fmt.Sprintf("%.1f°C", float64(c)) }

func Methods() {
	r := &Rect{W: 2, H: 3}

	// Method value: bound to r.
	scale := r.Scale
	scale(2)

	// Method expressions: receiver becomes the first argument.
	area := Rect.Area
	scaleExpr := (*Rect).Scale
	scaleExpr(r, 0.5)

	shapes := []Shape{Circle{1}, *r, Rect{1, 1}}
	sort.Sort(ByArea(shapes))
	fmt.Println(area(*r), shapes, Celsius(21.5))

	var s fmt.Stringer = Celsius(0)
	fn := s.String
	_ = fn()
}
