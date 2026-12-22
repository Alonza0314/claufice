// Package cli holds the logic of the command-line subcommands besides the
// server itself: `claufice doctor` (checks the host is ready) and
// `claufice service install|uninstall` (systemd user units). Every external
// command goes through an Executor, so the tests never call the real
// claude, tmux or systemctl.
package cli

import (
	"bytes"
	"context"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// Executor finds and runs external commands.
type Executor interface {
	LookPath(file string) (string, error)
	// Run runs name with args until it exits or ctx is done, with no stdin.
	Run(ctx context.Context, name string, args ...string) (stdout, stderr []byte, err error)
}

// OSExecutor runs real commands.
type OSExecutor struct{}

var _ Executor = OSExecutor{}

func (OSExecutor) LookPath(file string) (string, error) {
	return exec.LookPath(file)
}

func (OSExecutor) Run(ctx context.Context, name string, args ...string) ([]byte, []byte, error) {
	var stdout, stderr bytes.Buffer
	cmd := exec.CommandContext(ctx, name, args...)
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	// a child that keeps the pipes open must not keep us waiting after
	// the context is done
	cmd.WaitDelay = 2 * time.Second
	err := cmd.Run()
	if err == nil && ctx.Err() != nil {
		err = ctx.Err()
	}
	return stdout.Bytes(), stderr.Bytes(), err
}

// runTimeout runs a command with a timeout.
func runTimeout(e Executor, timeout time.Duration, name string, args ...string) ([]byte, []byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	stdout, stderr, err := e.Run(ctx, name, args...)
	if ctx.Err() == context.DeadlineExceeded {
		err = context.DeadlineExceeded
	}
	return stdout, stderr, err
}

// ExpandHome turns a leading "~" of path into home, and makes it absolute
// (the same rule as office.root / office.dataDir in the backend).
func ExpandHome(path, home string) (string, error) {
	if path == "~" {
		path = home
	} else if strings.HasPrefix(path, "~/") {
		path = filepath.Join(home, path[2:])
	}
	return filepath.Abs(path)
}

// firstLine is the first non-empty line of b, trimmed.
func firstLine(b []byte) string {
	for _, l := range strings.Split(string(b), "\n") {
		if l = strings.TrimSpace(l); l != "" {
			return l
		}
	}
	return ""
}
