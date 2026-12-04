// Go 1.21: min, max and clear builtins; plus the classic builtins.
package builtins

import "fmt"

func Builtins() {
	lo := min(3, 1, 2)
	hi := max(2.5, 1.0)
	s := max("apple", "banana")

	m := map[string]int{"a": 1}
	clear(m)

	xs := []int{1, 2, 3}
	clear(xs)

	ys := make([]int, 0, 8)
	ys = append(ys, xs...)
	n := copy(ys, xs)

	ch := make(chan int, cap(ys))
	close(ch)

	p := new(int)
	*p = len(s)

	c := complex(1, 2)
	r, i := real(c), imag(c)

	delete(m, "a")
	fmt.Println(lo, hi, s, n, *p, r, i)

	defer func() {
		if v := recover(); v != nil {
			println("recovered:", fmt.Sprint(v))
		}
	}()
	panic("boom")
}
