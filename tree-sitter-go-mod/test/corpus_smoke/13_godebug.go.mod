module example.com/debugged

go 1.23

godebug default=go1.21

godebug (
	panicnil=1
	asynctimerchan=0 // timers keep the old channel behaviour
)

require example.com/dep v1.0.0
