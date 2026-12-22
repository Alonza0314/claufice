package processor

import (
	"sort"
	"sync"
)

// Topics of the live channel (GET /api/live): what changed, so the browser
// reads that API again.
const (
	TopicEmployees = "employees"
	TopicApprovals = "approvals"
	TopicEvents    = "events"
)

// broadcaster tells every live subscriber which topics changed. Sending
// never blocks: a subscriber collects the topics until it takes them.
type broadcaster struct {
	mu   sync.Mutex
	subs map[*LiveSub]struct{}
}

func newBroadcaster() *broadcaster {
	return &broadcaster{subs: map[*LiveSub]struct{}{}}
}

// LiveSub is one subscriber of the live channel: C gets a value when there
// is something to Take.
type LiveSub struct {
	b      *broadcaster
	C      chan struct{}
	mu     sync.Mutex
	topics map[string]struct{}
}

func (b *broadcaster) subscribe() *LiveSub {
	s := &LiveSub{b: b, C: make(chan struct{}, 1), topics: map[string]struct{}{}}
	b.mu.Lock()
	b.subs[s] = struct{}{}
	b.mu.Unlock()
	return s
}

func (b *broadcaster) notify(topics ...string) {
	if len(topics) == 0 {
		return
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	for s := range b.subs {
		s.mu.Lock()
		for _, t := range topics {
			s.topics[t] = struct{}{}
		}
		s.mu.Unlock()
		select {
		case s.C <- struct{}{}:
		default:
		}
	}
}

// Take is the topics changed since the last Take, sorted.
func (s *LiveSub) Take() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]string, 0, len(s.topics))
	for t := range s.topics {
		out = append(out, t)
	}
	clear(s.topics)
	sort.Strings(out)
	return out
}

// Close unsubscribes.
func (s *LiveSub) Close() {
	s.b.mu.Lock()
	delete(s.b.subs, s)
	s.b.mu.Unlock()
}

// SubscribeLive is a new subscriber of the live channel; Close it when done.
func (p *Processor) SubscribeLive() *LiveSub {
	return p.office.live.subscribe()
}

// notify tells the live channel that topics changed.
func (p *Processor) notify(topics ...string) {
	p.office.live.notify(topics...)
}
