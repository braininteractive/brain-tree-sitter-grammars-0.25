// The file ends with a type declaration and no final newline.
package shapes

const Sides = 4

var Unit = Square{Side: 1}

type Square struct {
	Side float64
}