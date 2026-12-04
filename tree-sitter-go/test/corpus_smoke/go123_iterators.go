// Go 1.22 and 1.23: range over integers and range over functions.
package iterators

import (
	"iter"
	"maps"
	"slices"
)

// All yields index/value pairs, like slices.All.
func All[E any](s []E) iter.Seq2[int, E] {
	return func(yield func(int, E) bool) {
		for i, v := range s {
			if !yield(i, v) {
				return
			}
		}
	}
}

// Count is a push iterator written as a plain func type.
func Count(n int) func(yield func(int) bool) {
	return func(yield func(int) bool) {
		for i := range n {
			if !yield(i) {
				return
			}
		}
	}
}

// Forever never takes a value: func(yield func() bool).
func Times(n int) func(func() bool) {
	return func(yield func() bool) {
		for range n {
			if !yield() {
				return
			}
		}
	}
}

func Filter[V any](seq iter.Seq[V], keep func(V) bool) iter.Seq[V] {
	return func(yield func(V) bool) {
		for v := range seq {
			if keep(v) && !yield(v) {
				return
			}
		}
	}
}

func Demo() []int {
	var out []int

	// Range over an integer (Go 1.22).
	for i := range 10 {
		out = append(out, i)
	}
	for range 3 {
		out = append(out, -1)
	}

	// Range over functions (Go 1.23).
	for i, v := range All([]string{"a", "b"}) {
		_ = v
		out = append(out, i)
	}
	for n := range Count(5) {
		if n == 3 {
			break
		}
		out = append(out, n)
	}
	for range Times(2) {
		out = append(out, 0)
	}

	even := Filter(slices.Values(out), func(x int) bool { return x%2 == 0 })
	out = slices.Collect(even)

	m := map[string]int{"x": 1, "y": 2}
	keys := slices.Sorted(maps.Keys(m))
	_ = keys

	next, stop := iter.Pull(slices.Values(out))
	defer stop()
	if v, ok := next(); ok {
		out = append(out, v)
	}
	return out
}
