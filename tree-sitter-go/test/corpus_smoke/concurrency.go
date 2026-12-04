package concurrency

import (
	"context"
	"errors"
	"sync"
	"time"
)

// producer only sends; consumer only receives.
func producer(ctx context.Context, out chan<- int) {
	defer close(out)
	for i := 0; ; i++ {
		select {
		case out <- i:
		case <-ctx.Done():
			return
		}
	}
}

func consumer(in <-chan int, results chan<- string, wg *sync.WaitGroup) {
	defer wg.Done()
	for v := range in {
		if v > 5 {
			return
		}
		results <- "ok"
	}
}

func FanIn(ctx context.Context, chans ...<-chan int) <-chan int {
	merged := make(chan int)
	var wg sync.WaitGroup
	wg.Add(len(chans))
	for _, c := range chans {
		go func(c <-chan int) {
			defer wg.Done()
			for v := range c {
				select {
				case merged <- v:
				case <-ctx.Done():
					return
				}
			}
		}(c)
	}
	go func() {
		wg.Wait()
		close(merged)
	}()
	return merged
}

func Run() error {
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()

	nums := make(chan int, 4)
	results := make(chan string)
	var wg sync.WaitGroup
	wg.Add(1)
	go producer(ctx, nums)
	go consumer(nums, results, &wg)

	ticker := time.NewTicker(time.Millisecond)
	defer ticker.Stop()

	var once sync.Once
	var mu sync.RWMutex
	count := 0
	for {
		select {
		case r, ok := <-results:
			if !ok {
				return nil
			}
			mu.Lock()
			count += len(r)
			mu.Unlock()
		case <-ticker.C:
			once.Do(func() { count++ })
		case <-ctx.Done():
			wg.Wait()
			return errors.Join(ctx.Err(), errors.New("stopped"))
		default:
			time.Sleep(time.Microsecond)
		}
	}
}

var chanOfChans chan (<-chan int)
var sendOnlyFuncs []chan<- func() error
