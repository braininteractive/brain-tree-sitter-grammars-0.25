package units

import (
	"fmt"
	"strings"
)

type Weekday int

const (
	Sunday Weekday = iota
	Monday
	Tuesday
	Wednesday
	Thursday
	Friday
	Saturday
)

type ByteSize float64

const (
	_           = iota // ignore first value
	KB ByteSize = 1 << (10 * iota)
	MB
	GB
	TB
)

const (
	FlagA uint8 = 1 << iota
	FlagB
	FlagC
	FlagMask = FlagA | FlagB | FlagC
)

const Pi, E = 3.14159, 2.71828

const typed string = "typed"

var (
	counter    int
	names      = []string{"a", "b"}
	x, y, z    = 1, 2.0, "three"
	notFlagged = FlagMask &^ FlagB
)

func (d Weekday) String() string {
	return [...]string{"Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"}[d]
}

func Join(sep string, parts ...string) string {
	return strings.Join(parts, sep)
}

func Logf(format string, args ...any) {
	fmt.Printf(format+"\n", args...)
}

func Apply(fns ...func(int) int) func(int) int {
	return func(v int) int {
		for _, f := range fns {
			v = f(v)
		}
		return v
	}
}

func Use() {
	counter++
	counter--
	counter <<= 2
	counter %= 7
	counter ^= 0xff
	Logf("%s %v %d", Join("-", names...), Monday, counter)
	double := func(i int) int { return i * 2 }
	inc := func(i int) int { return i + 1 }
	_ = Apply(double, inc)(3)
	_ = x + int(y) + len(z)
}
