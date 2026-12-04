package flow

import (
	"fmt"
	"io"
	"os"
	"strconv"
)

func Search(grid [][]int, target int) (row, col int, found bool) {
outer:
	for r, line := range grid {
		for c, v := range line {
			switch {
			case v < 0:
				continue outer
			case v == target:
				row, col, found = r, c, true
				break outer
			}
		}
	}
	return
}

func Retry(n int) int {
	attempts := 0
again:
	attempts++
	if attempts < n {
		goto again
	}
	return attempts
}

func Classify(x any) string {
	switch v := x.(type) {
	case nil:
		return "nil"
	case int, int64:
		return fmt.Sprintf("int %v", v)
	case string:
		return "string " + strconv.Quote(v)
	case error:
		return "error " + v.Error()
	case func() int:
		return "func"
	case []any, map[string]any:
		return "container"
	default:
		return fmt.Sprintf("%T", v)
	}
}

func Grade(score int) string {
	switch s := score / 10; s {
	case 10, 9:
		return "A"
	case 8:
		return "B"
	case 7:
		fallthrough
	case 6:
		return "C"
	default:
		return "F"
	}
}

func Loops() (sum int) {
	for i := 0; i < 10; i++ {
		if i%2 == 0 {
			continue
		}
		sum += i
	}
	n := 0
	for n < 5 {
		n++
	}
	for {
		if n > 100 {
			break
		}
		n *= 2
	}
	if f, err := os.Open("x"); err != nil {
		return -1
	} else if _, err := io.ReadAll(f); err != nil {
		return -2
	} else {
		defer f.Close()
	}
	return sum + n
}

func Assertions(r io.Reader) bool {
	if c, ok := r.(io.Closer); ok {
		_ = c.Close()
		return true
	}
	_, isWriter := r.(interface{ Write([]byte) (int, error) })
	return isWriter
}
