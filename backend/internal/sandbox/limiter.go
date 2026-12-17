package sandbox

import (
	"sync"
	"time"
)

const (
	// MaxOutputBytes caps combined stdout + stderr at 64 KB.
	MaxOutputBytes = 64 * 1024
	// BurstWindow is the 100ms window used to throttle high-frequency output floods.
	BurstWindow = 100 * time.Millisecond
	// MaxBytesPerBurst caps bytes emitted per 100ms window to protect the browser UI.
	MaxBytesPerBurst = 8 * 1024
)

// OutputLimiter enforces a strict 64 KB total cap and 100ms burst throttling
// on combined stdout/stderr streams.
type OutputLimiter struct {
	mu           sync.Mutex
	totalBytes   int
	windowStart  time.Time
	windowBytes  int
	exceeded     bool
	onLimitHit   func()
}

// NewOutputLimiter creates a limiter that invokes onLimitHit once when 64 KB is exceeded.
func NewOutputLimiter(onLimitHit func()) *OutputLimiter {
	return &OutputLimiter{
		windowStart: time.Now(),
		onLimitHit:  onLimitHit,
	}
}

// Accept processes a chunk of output, returning the slice allowed through (may be
// truncated if it hits the 64 KB cap) and whether the total limit was exceeded.
func (l *OutputLimiter) Accept(chunk []byte) (allowed []byte, exceededNow bool) {
	l.mu.Lock()
	defer l.mu.Unlock()

	if l.exceeded || len(chunk) == 0 {
		return nil, l.exceeded
	}

	now := time.Now()
	if now.Sub(l.windowStart) >= BurstWindow {
		l.windowStart = now
		l.windowBytes = 0
	}

	// Enforce 100ms burst cap by sleeping briefly if a tight loop floods stdout
	if l.windowBytes >= MaxBytesPerBurst {
		sleepFor := BurstWindow - now.Sub(l.windowStart)
		if sleepFor > 0 {
			l.mu.Unlock()
			time.Sleep(sleepFor)
			l.mu.Lock()
		}
		l.windowStart = time.Now()
		l.windowBytes = 0
	}

	remaining := MaxOutputBytes - l.totalBytes
	if remaining <= 0 {
		l.exceeded = true
		if l.onLimitHit != nil {
			go l.onLimitHit()
		}
		return nil, true
	}

	if len(chunk) > remaining {
		allowed = make([]byte, remaining)
		copy(allowed, chunk[:remaining])
		l.totalBytes += remaining
		l.windowBytes += remaining
		l.exceeded = true
		if l.onLimitHit != nil {
			go l.onLimitHit()
		}
		return allowed, true
	}

	allowed = make([]byte, len(chunk))
	copy(allowed, chunk)
	l.totalBytes += len(chunk)
	l.windowBytes += len(chunk)
	return allowed, false
}

// TotalBytes returns the total bytes forwarded so far.
func (l *OutputLimiter) TotalBytes() int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.totalBytes
}

// Exceeded reports whether the 64 KB output limit was reached.
func (l *OutputLimiter) Exceeded() bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.exceeded
}
