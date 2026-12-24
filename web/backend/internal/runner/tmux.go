package runner

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/creack/pty"
)

// Tmux runs every session in a tmux server of its own (tmux -L Socket),
// apart from the user's own tmux.
type Tmux struct {
	// Path is the tmux binary
	Path string
	// Socket is the -L socket name
	Socket string
}

var _ Runner = (*Tmux)(nil)

func NewTmux(path, socket string) *Tmux {
	return &Tmux{Path: path, Socket: socket}
}

// sessionTarget matches the session named id exactly (a bare name would
// also match a prefix or a pattern).
func sessionTarget(id string) string {
	return "=" + id
}

// paneTarget is the active pane of the session named id.
func paneTarget(id string) string {
	return "=" + id + ":"
}

// env is the environment tmux commands run with: without TMUX / TMUX_PANE,
// so a backend started inside tmux still may attach.
func env(extra ...string) []string {
	out := make([]string, 0, len(os.Environ())+len(extra))
	for _, kv := range os.Environ() {
		if strings.HasPrefix(kv, "TMUX=") || strings.HasPrefix(kv, "TMUX_PANE=") {
			continue
		}
		out = append(out, kv)
	}
	return append(out, extra...)
}

func (t *Tmux) command(args ...string) *exec.Cmd {
	cmd := exec.Command(t.Path, append([]string{"-L", t.Socket}, args...)...)
	cmd.Env = env()
	return cmd
}

// run runs a tmux command; its error carries tmux's stderr.
func (t *Tmux) run(args ...string) error {
	cmd := t.command(args...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		if msg := strings.TrimSpace(stderr.String()); msg != "" {
			return fmt.Errorf("tmux %s: %s", args[0], msg)
		}
		return fmt.Errorf("tmux %s: %w", args[0], err)
	}
	return nil
}

func (t *Tmux) Start(opts StartOptions) error {
	if opts.ID == "" || len(opts.Command) == 0 {
		return errors.New("tmux start: missing id or command")
	}
	cols, rows := opts.Cols, opts.Rows
	if cols <= 0 || rows <= 0 {
		cols, rows = DefaultCols, DefaultRows
	}
	args := []string{"new-session", "-d", "-s", opts.ID, "-c", opts.Dir,
		"-x", strconv.Itoa(cols), "-y", strconv.Itoa(rows)}
	keys := make([]string, 0, len(opts.Env))
	for k := range opts.Env {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		args = append(args, "-e", k+"="+opts.Env[k])
	}
	args = append(args, "--")
	args = append(args, opts.Command...)
	if err := t.run(args...); err != nil {
		return err
	}
	// the status bar would show up in the web terminal. The command may
	// already have ended (and the session with it): not an error here
	if err := t.run("set-option", "-t", paneTarget(opts.ID), "status", "off"); err != nil && t.Exists(opts.ID) {
		return err
	}
	if opts.Mouse {
		if err := t.run("set-option", "-t", paneTarget(opts.ID), "mouse", "on"); err != nil && t.Exists(opts.ID) {
			return err
		}
	}
	return nil
}

func (t *Tmux) Exists(id string) bool {
	return t.command("has-session", "-t", sessionTarget(id)).Run() == nil
}

func (t *Tmux) List() ([]string, error) {
	cmd := t.command("list-sessions", "-F", "#{session_name}")
	var stdout, stderr bytes.Buffer
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	if err := cmd.Run(); err != nil {
		msg := stderr.String()
		// no server (or its socket) yet: no sessions
		if strings.Contains(msg, "no server running") || strings.Contains(msg, "No such file or directory") || strings.Contains(msg, "error connecting") {
			return nil, nil
		}
		return nil, fmt.Errorf("tmux list-sessions: %s", strings.TrimSpace(msg))
	}
	var names []string
	for _, line := range strings.Split(stdout.String(), "\n") {
		if line = strings.TrimSpace(line); line != "" {
			names = append(names, line)
		}
	}
	return names, nil
}

func (t *Tmux) Stop(id string) error {
	return t.run("kill-session", "-t", sessionTarget(id))
}

func (t *Tmux) SendKeys(id string, keys ...string) error {
	if len(keys) == 0 {
		return nil
	}
	return t.run(append([]string{"send-keys", "-t", paneTarget(id)}, keys...)...)
}

func (t *Tmux) Attach(id string, cols, rows uint16) (Attachment, error) {
	if cols == 0 || rows == 0 {
		cols, rows = DefaultCols, DefaultRows
	}
	cmd := exec.Command(t.Path, "-L", t.Socket, "attach-session", "-t", sessionTarget(id))
	cmd.Env = env("TERM=xterm-256color")
	ptmx, err := pty.StartWithSize(cmd, &pty.Winsize{Cols: cols, Rows: rows})
	if err != nil {
		return nil, fmt.Errorf("tmux attach-session: %w", err)
	}
	a := &tmuxAttachment{cmd: cmd, pty: ptmx, done: make(chan struct{})}
	go func() {
		_ = cmd.Wait()
		close(a.done)
	}()
	return a, nil
}

// tmuxAttachment is a tmux attach-session client running on a PTY.
type tmuxAttachment struct {
	cmd       *exec.Cmd
	pty       *os.File
	done      chan struct{}
	closeOnce sync.Once
}

func (a *tmuxAttachment) Read(p []byte) (int, error) {
	n, err := a.pty.Read(p)
	// once the client is gone, Linux answers EIO rather than EOF
	if err != nil && errors.Is(err, syscall.EIO) {
		err = io.EOF
	}
	return n, err
}

func (a *tmuxAttachment) Write(p []byte) (int, error) {
	return a.pty.Write(p)
}

func (a *tmuxAttachment) Resize(cols, rows uint16) error {
	return pty.Setsize(a.pty, &pty.Winsize{Cols: cols, Rows: rows})
}

// Close ends this client only (SIGHUP, like a closed terminal), never the
// session.
func (a *tmuxAttachment) Close() error {
	var err error
	a.closeOnce.Do(func() {
		select {
		case <-a.done:
		default:
			_ = a.cmd.Process.Signal(syscall.SIGHUP)
		}
		err = a.pty.Close()
		select {
		case <-a.done:
		case <-time.After(2 * time.Second):
			_ = a.cmd.Process.Kill()
			<-a.done
		}
	})
	return err
}
