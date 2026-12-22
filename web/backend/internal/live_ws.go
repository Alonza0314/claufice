package internal

import (
	"context"
	"encoding/json"
	"time"

	"github.com/coder/websocket"
	"github.com/gin-gonic/gin"
)

// liveTimings are how the live channel paces itself (tests shrink them).
var (
	// liveCoalesce: at most one message per connection this often
	liveCoalesce = 200 * time.Millisecond
	// livePing: a WebSocket ping this often
	livePing = 30 * time.Second
)

// liveMessage is the only frame of the live channel.
type liveMessage struct {
	Type   string   `json:"type"` // "changed"
	Topics []string `json:"topics"`
}

// handleLiveSocket tells the browser what changed (employees, approvals,
// events), so it reads those APIs again. Server → browser only: anything
// the browser sends closes the socket.
func (b *backend) handleLiveSocket(c *gin.Context) {
	// before the upgrade: nothing that changes once the browser is
	// connected is missed
	sub := b.Processor.SubscribeLive()
	defer sub.Close()

	conn, err := acceptWebSocket(c)
	if err != nil {
		b.OffLog.Warnf("Live WebSocket refused: %v", err)
		return
	}
	defer func() { _ = conn.CloseNow() }()

	// reads (and so the close handshake and pongs) happen here; ctx ends
	// when the browser goes away
	ctx := conn.CloseRead(context.Background())
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	go func() {
		defer cancel()
		ticker := time.NewTicker(livePing)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				pctx, pcancel := context.WithTimeout(ctx, wsWriteTimeout)
				err := conn.Ping(pctx)
				pcancel()
				if err != nil {
					return
				}
			}
		}
	}()

	var last time.Time
	for {
		select {
		case <-ctx.Done():
			return
		case <-sub.C:
		}
		if wait := liveCoalesce - time.Since(last); wait > 0 {
			select {
			case <-ctx.Done():
				return
			case <-time.After(wait):
			}
		}
		topics := sub.Take()
		if len(topics) == 0 {
			continue
		}
		data, _ := json.Marshal(liveMessage{Type: "changed", Topics: topics})
		wctx, wcancel := context.WithTimeout(ctx, wsWriteTimeout)
		err := conn.Write(wctx, websocket.MessageText, data)
		wcancel()
		if err != nil {
			return
		}
		last = time.Now()
	}
}
