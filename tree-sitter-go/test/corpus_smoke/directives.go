//go:build linux && (amd64 || arm64) && !purego

// Package assets shows compiler directives, embed and cgo-style comments.
package assets

/*
#include <stdlib.h>
static int add(int a, int b) { return a + b; }
*/
import "C"

import (
	"embed"
	_ "image/png"
	stdio "io"
	. "strings"
	"unsafe"
)

//go:generate stringer -type=Color
//go:generate go run ./gen -out zz_generated.go

//go:embed templates/*.html static
var content embed.FS

//go:embed VERSION
var version string

//go:embed logo.png
var logo []byte

type Color int

//go:noinline
func add(a, b int) int {
	return int(C.add(C.int(a), C.int(b)))
}

//go:nosplit
func size() uintptr {
	var x struct {
		a bool
		b int64
	}
	return unsafe.Sizeof(x) + unsafe.Offsetof(x.b) + unsafe.Alignof(x.a)
}

//go:linkname nanotime runtime.nanotime
func nanotime() int64

/* A block comment
   spanning lines. */
func Upper(r stdio.Reader) string {
	return ToUpper(version) // dot-imported function
}
