package model

import (
	"encoding/json"
	"io"
	"sync"
	"time"
)

// Base is embedded in other structs.
type Base struct {
	ID        int64     `json:"id" db:"id"`
	CreatedAt time.Time `json:"created_at,omitempty"`
}

// User shows struct tags, embedded structs, pointer embedding and anonymous structs.
type User struct {
	Base
	*sync.Mutex
	Name    string            `json:"name" validate:"required,min=1"`
	Email   string            `json:"email,omitempty"`
	Tags    []string          `json:"tags"`
	Meta    map[string]any    `json:"-"`
	Address struct {
		City string `json:"city"`
		Zip  string `json:"zip"`
	} `json:"address"`
	private int
	a, b    float64
}

// ReadWriteCloser embeds interfaces.
type ReadWriteCloser interface {
	io.Reader
	io.Writer
	Close() error
}

type Named interface {
	comparable
	Name() string
}

type Empty struct{}

func (u *User) MarshalJSON() ([]byte, error) {
	type alias User
	return json.Marshal(&struct {
		*alias
		Kind string `json:"kind"`
	}{alias: (*alias)(u), Kind: "user"})
}

func NewUser(name string) *User {
	u := &User{
		Base:  Base{ID: 1, CreatedAt: time.Now()},
		Mutex: &sync.Mutex{},
		Name:  name,
		Tags:  []string{"new"},
		Meta:  map[string]any{"score": 1.5, "ok": true},
	}
	u.Address.City = "Paris"
	pts := []struct{ X, Y int }{{1, 2}, {3, 4}}
	grid := [2][3]int{{1, 2, 3}, {4, 5, 6}}
	byName := map[string]*User{"x": {Name: "x"}}
	_, _, _ = pts, grid, byName
	return u
}
