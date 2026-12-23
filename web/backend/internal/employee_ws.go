package internal

import (
	"backend/internal/processor"
	"backend/internal/runner"
	"backend/model"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/coder/websocket"
	"github.com/gin-gonic/gin"
)

const (
	// closeSessionEnded is the close reason (with code 1000) when the
	// session (or the attach) ended: the page stops reconnecting
	closeSessionEnded = "session ended"

	wsWriteTimeout = 10 * time.Second
	// largest browser → server frame of the terminal (a pasted block)
	terminalReadLimit = 1024 * 1024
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

	// an open terminal: the employee is seen
	defer b.Processor.TerminalOpened(id)()

	att, err := b.Processor.Attach(id, runner.DefaultCols, runner.DefaultRows)
	if err != nil {
		b.OffLog.Errorf("Failed to attach to %s: %v", id, err)
		_ = conn.Close(websocket.StatusInternalError, "attach failed")
		return
	}
	pumpTerminal(conn, att)
}

// handleShellSocket attaches a terminal to one of the employee's shells
// (docs/claude-office/shell.md). Same frames as the claude terminal; a gone
// shell closes with "session ended", like one that exits. It does not make
// the employee seen.
func (b *backend) handleShellSocket(c *gin.Context) {
	id := c.Param("id")
	if _, errDetail := b.Processor.Employee(id); errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	n, ok := shellNumber(c)
	if !ok {
		return
	}
	conn, err := acceptWebSocket(c)
	if err != nil {
		b.OffLog.Warnf("Shell WebSocket of %s refused: %v", id, err)
		return
	}
	defer func() { _ = conn.CloseNow() }()
	conn.SetReadLimit(terminalReadLimit)

	att, err := b.Processor.AttachShell(id, n, runner.DefaultCols, runner.DefaultRows)
	if errors.Is(err, processor.ErrShellGone) {
		_ = conn.Close(websocket.StatusNormalClosure, closeSessionEnded)
		return
	}
	if err != nil {
		b.OffLog.Errorf("Failed to attach to shell %d of %s: %v", n, id, err)
		_ = conn.Close(websocket.StatusInternalError, "attach failed")
		return
	}
	pumpTerminal(conn, att)
}

// pumpTerminal copies between a terminal WebSocket and an attachment until
// either ends, then closes the attachment (never the session).
func pumpTerminal(conn *websocket.Conn, att runner.Attachment) {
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
