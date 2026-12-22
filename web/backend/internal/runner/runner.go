// Package runner runs the employees' sessions. The tmux implementation
// (Tmux) keeps each one in a detached tmux session, so it outlives the
// backend; another one (claude --bg) can take its place later.
package runner

import "io"

// Default terminal size of a new session or attachment.
const (
	DefaultCols = 120
	DefaultRows = 40
)

type StartOptions struct {
	// ID is the session name (the employee id)
	ID string
	// Dir is the working directory
	Dir string
	// Command is the whole command line, e.g. ["claude", "--session-id", ...]
	Command []string
	// Env is set in the session's environment
	Env map[string]string
	// Cols, Rows is the initial size; 0 means DefaultCols x DefaultRows
	Cols, Rows int
}

type Runner interface {
	Start(opts StartOptions) error
	Exists(id string) bool
	// Stop kills the session (phase 1: tests only)
	Stop(id string) error
	// Attach opens a terminal on the session; closing it ends only this
	// attachment, never the session
	Attach(id string, cols, rows uint16) (Attachment, error)
	// Paste puts text in the session's input (bracketed paste) without
	// pressing Enter
	Paste(id string, text string) error
	// SendKeys presses keys in the session, e.g. "Enter", "Escape"
	SendKeys(id string, keys ...string) error
}

// Attachment is a terminal on a session: reading gives the screen output,
// writing types into it.
type Attachment interface {
	io.ReadWriteCloser
	Resize(cols, rows uint16) error
}
