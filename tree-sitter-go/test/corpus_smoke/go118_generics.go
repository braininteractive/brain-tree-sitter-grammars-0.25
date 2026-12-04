// Package generics exercises type parameters, constraints and type sets.
package generics

import (
	"cmp"
	"fmt"
	"strings"
)

// Number is a constraint built from a type set with approximation elements.
type Number interface {
	~int | ~int8 | ~int16 | ~int32 | ~int64 |
		~uint | ~uint8 | ~uint16 | ~uint32 | ~uint64 |
		~float32 | ~float64
}

// Stringish mixes a type set with a method.
type Stringish interface {
	~string | ~[]byte
	fmt.Stringer
}

// IntOrString is the classic small union.
type IntOrString[T ~int | ~string] struct {
	Value T
}

func Sum[T Number](xs ...T) T {
	var total T
	for _, x := range xs {
		total += x
	}
	return total
}

func Map[S ~[]E, E, R any](s S, f func(E) R) []R {
	out := make([]R, 0, len(s))
	for _, v := range s {
		out = append(out, f(v))
	}
	return out
}

func MaxOf[T cmp.Ordered](a, b T) T {
	if a > b {
		return a
	}
	return b
}

// Stack is a generic type with methods.
type Stack[T any] struct {
	items []T
}

func (s *Stack[T]) Push(v T) {
	s.items = append(s.items, v)
}

func (s *Stack[T]) Pop() (T, bool) {
	var zero T
	if len(s.items) == 0 {
		return zero, false
	}
	v := s.items[len(s.items)-1]
	s.items = s.items[:len(s.items)-1]
	return v, true
}

// Pair has two type parameters and a method using both.
type Pair[K comparable, V any] struct {
	Key K
	Val V
}

func (p Pair[K, V]) String() string {
	return fmt.Sprintf("%v=%v", p.Key, p.Val)
}

type Tree[T interface{ Less(T) bool }] struct {
	Left, Right *Tree[T]
	Val         T
}

func Keys[M ~map[K]V, K comparable, V any](m M) []K {
	keys := make([]K, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	return keys
}

func Use() string {
	s := &Stack[string]{}
	s.Push("a")
	top, _ := s.Pop()
	n := Sum[float64](1.5, 2.5)
	words := Map([]int{1, 2, 3}, func(i int) string { return strings.Repeat("x", i) })
	p := Pair[string, int]{Key: "a", Val: 1}
	ios := IntOrString[int]{Value: 3}
	return fmt.Sprint(top, n, words, p, ios, MaxOf(3, 4))
}
