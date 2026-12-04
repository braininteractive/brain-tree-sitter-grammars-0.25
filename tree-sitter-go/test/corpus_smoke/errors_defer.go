package storage

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
)

var ErrNotFound = errors.New("not found")

type PathError struct {
	Op   string
	Path string
	Err  error
}

func (e *PathError) Error() string { return e.Op + " " + e.Path + ": " + e.Err.Error() }
func (e *PathError) Unwrap() error { return e.Err }

func Load(path string) (data []byte, err error) {
	f, err := os.Open(path)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return nil, fmt.Errorf("load %q: %w", path, ErrNotFound)
		}
		return nil, &PathError{Op: "open", Path: path, Err: err}
	}
	defer func() {
		if cerr := f.Close(); cerr != nil && err == nil {
			err = cerr
		}
	}()

	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("panic while loading: %v", r)
		}
	}()

	info, err := f.Stat()
	if err != nil {
		return nil, err
	}
	data = make([]byte, info.Size())
	_, err = f.Read(data)
	return
}

func Inspect(err error) string {
	var pe *PathError
	switch {
	case errors.As(err, &pe):
		return "path error on " + pe.Path
	case errors.Is(err, ErrNotFound):
		return "missing"
	case err == nil:
		return "ok"
	}
	return err.Error()
}

func MustLoad(path string) []byte {
	data, err := Load(path)
	if err != nil {
		panic(err)
	}
	return data
}
