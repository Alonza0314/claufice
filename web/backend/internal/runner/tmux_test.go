package runner

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// newTestTmux is a Tmux on a socket of its own, whose server is killed when
// the test ends. Never the real "claufice" socket.
func newTestTmux(t *testing.T) *Tmux {
	t.Helper()
	path, err := exec.LookPath("tmux")
	if err != nil {
		t.Skip("tmux not installed")
	}
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	tm := NewTmux(path, "claufice-test-"+hex.EncodeToString(b))
	t.Cleanup(func() {
		_ = tm.command("kill-server").Run()
		_ = os.Remove(tmuxSocketFile(tm.Socket))
	})
	return tm
}

func waitFor(t *testing.T, what string, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}

func TestTmuxStartSendKeys(t *testing.T) {
	tm := newTestTmux(t)
	dir := t.TempDir()
	out := filepath.Join(dir, "out.txt")

	if tm.Exists("emp") {
		t.Fatal("exists before start")
	}
	err := tm.Start(StartOptions{
		ID:      "emp",
		Dir:     dir,
		Command: []string{"sh", "-c", `printf '%s\n' "$PWD" "$GREETING" > env.txt; exec cat > out.txt`},
		Env:     map[string]string{"GREETING": "hello there"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !tm.Exists("emp") {
		t.Fatal("not running after start")
	}
	if tm.Exists("em") {
		t.Fatal("a prefix of the id counts as the session")
	}
	if err := tm.Start(StartOptions{ID: "emp", Dir: dir, Command: []string{"cat"}}); err == nil {
		t.Fatal("started the same id twice")
	}

	waitFor(t, "env.txt", func() bool {
		data, _ := os.ReadFile(filepath.Join(dir, "env.txt"))
		return strings.Count(string(data), "\n") == 2
	})
	data, _ := os.ReadFile(filepath.Join(dir, "env.txt"))
	if want := dir + "\nhello there\n"; string(data) != want {
		t.Fatalf("env.txt = %q, want %q", data, want)
	}

	if err := tm.SendKeys("emp", "first message", "Enter"); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the typed line", func() bool {
		data, _ := os.ReadFile(out)
		return string(data) == "first message\n"
	})

	if err := tm.Stop("emp"); err != nil {
		t.Fatal(err)
	}
	if tm.Exists("emp") {
		t.Fatal("still running after stop")
	}
}

func TestTmuxAttach(t *testing.T) {
	tm := newTestTmux(t)
	dir := t.TempDir()
	if err := tm.Start(StartOptions{ID: "emp", Dir: dir, Command: []string{"cat"}}); err != nil {
		t.Fatal(err)
	}

	a, err := tm.Attach("emp", 80, 24)
	if err != nil {
		t.Fatal(err)
	}
	// read the screen in the background
	var screen bytes.Buffer
	readDone := make(chan struct{})
	chunks := make(chan []byte, 64)
	go func() {
		defer close(readDone)
		buf := make([]byte, 4096)
		for {
			n, err := a.Read(buf)
			if n > 0 {
				chunks <- append([]byte(nil), buf[:n]...)
			}
			if err != nil {
				return
			}
		}
	}()

	if err := a.Resize(100, 30); err != nil {
		t.Fatal(err)
	}
	if _, err := a.Write([]byte("typed-through-pty\r")); err != nil {
		t.Fatal(err)
	}
	deadline := time.After(5 * time.Second)
	for !strings.Contains(screen.String(), "typed-through-pty") {
		select {
		case c := <-chunks:
			screen.Write(c)
		case <-deadline:
			t.Fatalf("output never showed the typed text: %q", screen.String())
		}
	}

	if err := a.Close(); err != nil {
		t.Fatal(err)
	}
	select {
	case <-readDone:
	case <-time.After(5 * time.Second):
		t.Fatal("Read did not end after Close")
	}
	if !tm.Exists("emp") {
		t.Fatal("closing the attachment ended the session")
	}
}

func TestTmuxAttachEndsWithSession(t *testing.T) {
	tm := newTestTmux(t)
	if err := tm.Start(StartOptions{ID: "emp", Dir: t.TempDir(), Command: []string{"cat"}}); err != nil {
		t.Fatal(err)
	}
	a, err := tm.Attach("emp", 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = a.Close() }()
	done := make(chan error, 1)
	go func() {
		buf := make([]byte, 4096)
		for {
			if _, err := a.Read(buf); err != nil {
				done <- err
				return
			}
		}
	}()
	time.Sleep(200 * time.Millisecond)
	if err := tm.Stop("emp"); err != nil {
		t.Fatal(err)
	}
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("Read did not end when the session ended")
	}
}

// tmuxSocketFile is where tmux keeps the -L socket (tmux leaves the file
// behind when its server exits).
func tmuxSocketFile(socket string) string {
	dir := os.Getenv("TMUX_TMPDIR")
	if dir == "" {
		dir = "/tmp"
	}
	return filepath.Join(dir, fmt.Sprintf("tmux-%d", os.Getuid()), socket)
}

func TestTmuxStartMouse(t *testing.T) {
	tm := newTestTmux(t)
	dir := t.TempDir()
	mouse := func(id string) string {
		out, err := tm.command("show-options", "-v", "-t", id, "mouse").Output()
		if err != nil {
			t.Fatal(err)
		}
		return strings.TrimSpace(string(out))
	}
	if err := tm.Start(StartOptions{ID: "plain", Dir: dir, Command: []string{"cat"}}); err != nil {
		t.Fatal(err)
	}
	if err := tm.Start(StartOptions{ID: "shell", Dir: dir, Command: []string{"cat"}, Mouse: true}); err != nil {
		t.Fatal(err)
	}
	if got := mouse("plain"); got == "on" {
		t.Fatalf("mouse of a session without Mouse = %q", got)
	}
	if got := mouse("shell"); got != "on" {
		t.Fatalf("mouse of a session with Mouse = %q, want on", got)
	}
}
