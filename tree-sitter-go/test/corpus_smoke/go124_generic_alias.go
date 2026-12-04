// Go 1.24: generic type aliases.
package aliases

import "iter"

// Set is a generic alias for a map with empty-struct values.
type Set[T comparable] = map[T]struct{}

// Seq aliases the standard iterator type.
type Seq[V any] = iter.Seq[V]

// Lookup is an alias with two parameters and a constraint.
type Lookup[K comparable, V any] = func(K) (V, bool)

// Plain (non-generic) aliases still work.
type (
	Bytes  = []byte
	Matrix = [][]float64
)

func NewSet[T comparable](items ...T) Set[T] {
	s := make(Set[T], len(items))
	for _, it := range items {
		s[it] = struct{}{}
	}
	return s
}

func Has[T comparable](s Set[T], v T) bool {
	_, ok := s[v]
	return ok
}

func FromMap[K comparable, V any](m map[K]V) Lookup[K, V] {
	return func(k K) (V, bool) {
		v, ok := m[k]
		return v, ok
	}
}

func Values[V any](xs []V) Seq[V] {
	return func(yield func(V) bool) {
		for _, x := range xs {
			if !yield(x) {
				return
			}
		}
	}
}
