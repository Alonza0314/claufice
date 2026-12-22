package internal

import (
	"backend/internal/runner"
	"backend/internal/transcript"
	"backend/model"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"github.com/gin-gonic/gin"
)

const (
	// closeSessionEnded is the close reason (with code 1000) when the
	// session (or the attach) ended: the page stops reconnecting
	closeSessionEnded = "session ended"

	wsWriteTimeout = 10 * time.Second
	// largest browser → server frame of the terminal (a pasted block)
	terminalReadLimit = 1024 * 1024

	chatPollInterval   = 500 * time.Millisecond
	chatStatusInterval = 2 * time.Second
)

// acceptWebSocket upgrades the request. The default options refuse an
// Origin other than the Host (403): never InsecureSkipVerify.
func acceptWebSocket(c *gin.Context) (*websocket.Conn, error) {
	return websocket.Accept(c.Writer, c.Request, nil)
}

// terminalInput is a browser → server frame of the terminal WebSocket.
type terminalInput struct {
	Type string `json:"type"` // "input" | "resize"
	Data string `json:"data"`
	Cols uint16 `json:"cols"`
	Rows uint16 `json:"rows"`
}

// handleTerminalSocket attaches a terminal to the employee's tmux session:
// binary frames of raw output to the browser, JSON text frames (input,
// resize) from it. Closing the socket ends only this attach, never the
// session.
func (b *backend) handleTerminalSocket(c *gin.Context) {
	id := c.Param("id")
	if _, errDetail := b.Processor.Employee(id); errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	if !b.Processor.Running(id) {
		abortWithError(c, &model.ErrorDetail{HttpStatus: http.StatusConflict, Detail: "Not running"})
		return
	}
	conn, err := acceptWebSocket(c)
	if err != nil {
		b.OffLog.Warnf("Terminal WebSocket of %s refused: %v", id, err)
		return
	}
	defer func() { _ = conn.CloseNow() }()
	conn.SetReadLimit(terminalReadLimit)

	att, err := b.Processor.Attach(id, runner.DefaultCols, runner.DefaultRows)
	if err != nil {
		b.OffLog.Errorf("Failed to attach to %s: %v", id, err)
		_ = conn.Close(websocket.StatusInternalError, "attach failed")
		return
	}
	defer func() { _ = att.Close() }()

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	// terminal → browser
	go func() {
		defer cancel()
		buf := make([]byte, 32*1024)
		for {
			n, err := att.Read(buf)
			if n > 0 {
				wctx, wcancel := context.WithTimeout(ctx, wsWriteTimeout)
				werr := conn.Write(wctx, websocket.MessageBinary, buf[:n])
				wcancel()
				if werr != nil {
					return
				}
			}
			if err != nil {
				_ = conn.Close(websocket.StatusNormalClosure, closeSessionEnded)
				return
			}
		}
	}()

	// browser → terminal
	for {
		typ, data, err := conn.Read(ctx)
		if err != nil {
			return
		}
		if typ != websocket.MessageText {
			continue
		}
		var in terminalInput
		if err := json.Unmarshal(data, &in); err != nil {
			continue
		}
		switch in.Type {
		case "input":
			if _, err := att.Write([]byte(in.Data)); err != nil {
				_ = conn.Close(websocket.StatusNormalClosure, closeSessionEnded)
				return
			}
		case "resize":
			if in.Cols > 0 && in.Rows > 0 {
				_ = att.Resize(in.Cols, in.Rows)
			}
		}
	}
}

// The server → browser frames of the chat WebSocket.
type chatMessages struct {
	Type     string                   `json:"type"` // snapshot | append
	Messages []transcript.ChatMessage `json:"messages"`
}

type chatReset struct {
	Type string `json:"type"` // reset
}

type chatStatus struct {
	Type      string `json:"type"` // status
	Running   bool   `json:"running"`
	LastEvent string `json:"lastEvent"`
}

func newChatMessages(typ string, msgs []transcript.ChatMessage) chatMessages {
	if msgs == nil {
		msgs = []transcript.ChatMessage{}
	}
	return chatMessages{Type: typ, Messages: msgs}
}

// chatFeed follows one employee's transcript for one chat WebSocket.
type chatFeed struct {
	b    *backend
	conn *websocket.Conn
	id   string

	// the transcript followed: session and file, and how far it was read
	sessionID string
	path      string
	offset    int64

	running    bool
	lastEvent  string
	statusSent time.Time
}

func (f *chatFeed) send(ctx context.Context, ev any) error {
	wctx, cancel := context.WithTimeout(ctx, wsWriteTimeout)
	defer cancel()
	return wsjson.Write(wctx, f.conn, ev)
}

// snapshot sends the whole transcript of e's current session.
func (f *chatFeed) snapshot(ctx context.Context, e *model.Employee) error {
	f.sessionID = e.SessionID
	f.path = f.b.Processor.TranscriptPath(e)
	f.offset = 0
	var msgs []transcript.ChatMessage
	if f.path != "" {
		read, next, _, err := transcript.ReadFrom(f.path, 0)
		if err != nil {
			f.b.OffLog.Warnf("Failed to read the transcript of %s: %v", f.id, err)
		} else {
			f.offset = next
			msgs = read
		}
	}
	return f.send(ctx, newChatMessages("snapshot", msgs))
}

// poll sends what changed since the last poll.
func (f *chatFeed) poll(ctx context.Context) error {
	e, errDetail := f.b.Processor.Employee(f.id)
	if errDetail != nil {
		return errors.New(errDetail.Detail)
	}

	if e.SessionID != f.sessionID || f.b.Processor.TranscriptPath(e) != f.path {
		// a new session (/clear) or its real transcript path
		if err := f.send(ctx, chatReset{Type: "reset"}); err != nil {
			return err
		}
		if err := f.snapshot(ctx, e); err != nil {
			return err
		}
	} else if f.path != "" {
		msgs, next, reset, err := transcript.ReadFrom(f.path, f.offset)
		if err != nil {
			f.b.OffLog.Warnf("Failed to read the transcript of %s: %v", f.id, err)
		} else {
			f.offset = next
			switch {
			case reset:
				// the file was replaced: msgs is all of it
				if err := f.send(ctx, chatReset{Type: "reset"}); err != nil {
					return err
				}
				if err := f.send(ctx, newChatMessages("snapshot", msgs)); err != nil {
					return err
				}
			case len(msgs) > 0:
				if err := f.send(ctx, newChatMessages("append", msgs)); err != nil {
					return err
				}
			}
		}
	}

	running := f.b.Processor.Running(f.id)
	if f.statusSent.IsZero() || running != f.running || e.LastEvent != f.lastEvent || time.Since(f.statusSent) >= chatStatusInterval {
		f.running, f.lastEvent, f.statusSent = running, e.LastEvent, time.Now()
		if err := f.send(ctx, chatStatus{Type: "status", Running: running, LastEvent: e.LastEvent}); err != nil {
			return err
		}
	}
	return nil
}

// handleChatSocket streams the employee's conversation parsed from the
// transcript: a snapshot, then append / reset / status. The employee need
// not be running. The browser sends nothing.
func (b *backend) handleChatSocket(c *gin.Context) {
	id := c.Param("id")
	e, errDetail := b.Processor.Employee(id)
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	conn, err := acceptWebSocket(c)
	if err != nil {
		b.OffLog.Warnf("Chat WebSocket of %s refused: %v", id, err)
		return
	}
	defer func() { _ = conn.CloseNow() }()

	// nothing is read from the browser: CloseRead answers pings / close
	// frames and cancels ctx when the connection is gone
	ctx := conn.CloseRead(context.Background())

	f := &chatFeed{b: b, conn: conn, id: id}
	if err := f.snapshot(ctx, e); err != nil {
		return
	}
	if err := f.poll(ctx); err != nil {
		return
	}
	ticker := time.NewTicker(chatPollInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := f.poll(ctx); err != nil {
				_ = conn.Close(websocket.StatusNormalClosure, "")
				return
			}
		}
	}
}
