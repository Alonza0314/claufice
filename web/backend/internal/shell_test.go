package internal

import (
	"backend/config"
	"backend/internal/processor"
	"backend/model"
	"context"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

// readUntil reads binary terminal frames until the screen contains want.
func readUntil(ctx context.Context, t *testing.T, conn *websocket.Conn, screen *strings.Builder, want string) {
	t.Helper()
	for !strings.Contains(screen.String(), want) {
		typ, data, err := conn.Read(ctx)
		if err != nil {
			t.Fatalf("read: %v (waiting for %q, screen %q)", err, want, screen.String())
		}
		if typ != websocket.MessageBinary {
			t.Fatalf("a %v frame", typ)
		}
		screen.Write(data)
	}
}

func TestShells(t *testing.T) {
	needTmux(t)
	t.Setenv("SHELL", "/bin/sh")
	var office config.OfficeIE
	b := newTestBackend(t, func(cfg *config.Config) { office = cfg.Office })
	if err := b.Processor.Db().CreateEmployee(&model.Employee{ID: "alice", Name: "Alice", PermissionMode: "manual", CreatedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	folder := filepath.Join(office.Root, "alice")
	if err := os.MkdirAll(folder, 0755); err != nil {
		t.Fatal(err)
	}
	srv, h := wsSetup(t, b)
	cl := newClient(t, b)
	if w := cl.login("admin", "0000"); w.Code != http.StatusOK {
		t.Fatalf("login: %d", w.Code)
	}
	shells := func() []int {
		w := cl.do(http.MethodGet, "/api/employees/alice", "", "")
		var e model.ResponseEmployee
		if err := json.Unmarshal(w.Body.Bytes(), &e); err != nil {
			t.Fatal(err)
		}
		if e.Running {
			t.Fatal("a shell was taken for claude")
		}
		return e.Shells
	}
	same := func(got []int, want ...int) bool {
		if len(got) != len(want) {
			return false
		}
		for i := range got {
			if got[i] != want[i] {
				return false
			}
		}
		return true
	}
	create := func(want int) {
		t.Helper()
		w := cl.do(http.MethodPost, "/api/employees/alice/shells", "", "")
		var r model.ResponseShell
		if w.Code != http.StatusCreated || json.Unmarshal(w.Body.Bytes(), &r) != nil || r.Number != want {
			t.Fatalf("create: %d %s (want shell %d)", w.Code, w.Body, want)
		}
	}
	if got := shells(); got == nil || len(got) != 0 {
		t.Fatalf("shells before any: %v (want [])", got)
	}

	// POST needs CSRF and an employee
	if w := cl.do(http.MethodPost, "/api/employees/alice/shells", "", "-"); w.Code != http.StatusForbidden {
		t.Fatalf("create without CSRF: %d", w.Code)
	}
	if w := cl.do(http.MethodPost, "/api/employees/nobody/shells", "", ""); w.Code != http.StatusNotFound {
		t.Fatalf("create for nobody: %d", w.Code)
	}
	// claude is not running: shells work anyway
	create(1)
	create(2)
	if got := shells(); !same(got, 1, 2) {
		t.Fatalf("shells: %v", got)
	}
	if b.Processor.Running("alice") {
		t.Fatal("a shell counts as claude running")
	}

	base := "ws" + strings.TrimPrefix(srv.URL, "http") + "/api/employees/"
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	h.Set("Origin", "http://evil.example")
	if _, resp, err := websocket.Dial(ctx, base+"alice/shells/1", &websocket.DialOptions{HTTPHeader: h}); err == nil || resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("foreign origin: err %v resp %v", err, resp)
	}
	h.Set("Origin", srv.URL)
	for _, path := range []string{"nobody/shells/1", "alice/shells/0", "alice/shells/01", "alice/shells/x"} {
		if _, resp, err := websocket.Dial(ctx, base+path, &websocket.DialOptions{HTTPHeader: h}); err == nil || resp == nil || resp.StatusCode != http.StatusNotFound {
			t.Fatalf("%s: err %v resp %v", path, err, resp)
		}
	}

	// each shell is its own: in the folder, without the hook token
	c1, _, err := websocket.Dial(ctx, base+"alice/shells/1", &websocket.DialOptions{HTTPHeader: h})
	if err != nil {
		t.Fatal(err)
	}
	c2, _, err := websocket.Dial(ctx, base+"alice/shells/2", &websocket.DialOptions{HTTPHeader: h})
	if err != nil {
		t.Fatal(err)
	}
	var s1, s2 strings.Builder
	if err := c1.Write(ctx, websocket.MessageText, []byte(`{"type":"input","data":"export MARK=one; echo \"dir=$(pwd) token=[$CLAUFICE_HOOK_TOKEN]\"\r"}`)); err != nil {
		t.Fatal(err)
	}
	readUntil(ctx, t, c1, &s1, "dir="+folder+" token=[]")
	if err := c2.Write(ctx, websocket.MessageText, []byte(`{"type":"input","data":"echo \"mark=[$MARK]\"\r"}`)); err != nil {
		t.Fatal(err)
	}
	readUntil(ctx, t, c2, &s2, "mark=[]")

	// closing a socket leaves the shell; a new socket finds it again
	_ = c1.Close(websocket.StatusNormalClosure, "")
	time.Sleep(300 * time.Millisecond)
	c1, _, err = websocket.Dial(ctx, base+"alice/shells/1", &websocket.DialOptions{HTTPHeader: h})
	if err != nil {
		t.Fatal(err)
	}
	s1.Reset()
	if err := c1.Write(ctx, websocket.MessageText, []byte(`{"type":"input","data":"echo \"mark=[$MARK]\"\r"}`)); err != nil {
		t.Fatal(err)
	}
	readUntil(ctx, t, c1, &s1, "mark=[one]")

	// exit ends shell 1: "session ended"; a socket to it closes the same way
	expectEnded := func(conn *websocket.Conn) {
		t.Helper()
		for {
			if _, _, err := conn.Read(ctx); err != nil {
				if websocket.CloseStatus(err) != websocket.StatusNormalClosure {
					t.Fatalf("closed with %v", err)
				}
				return
			}
		}
	}
	if err := c1.Write(ctx, websocket.MessageText, []byte(`{"type":"input","data":"exit\r"}`)); err != nil {
		t.Fatal(err)
	}
	expectEnded(c1)
	waitUntil(t, "shell 1 to end", func() bool { return same(shells(), 2) })
	gone, _, err := websocket.Dial(ctx, base+"alice/shells/1", &websocket.DialOptions{HTTPHeader: h})
	if err != nil {
		t.Fatal(err)
	}
	expectEnded(gone)

	// numbering: the largest open + 1
	create(3)
	if got := shells(); !same(got, 2, 3) {
		t.Fatalf("shells: %v", got)
	}

	// DELETE: CSRF, a bad number, a gone one, then a real one
	if w := cl.do(http.MethodDelete, "/api/employees/alice/shells/2", "", "-"); w.Code != http.StatusForbidden {
		t.Fatalf("delete without CSRF: %d", w.Code)
	}
	if w := cl.do(http.MethodDelete, "/api/employees/alice/shells/abc", "", ""); w.Code != http.StatusNotFound {
		t.Fatalf("delete of a bad number: %d", w.Code)
	}
	if w := cl.do(http.MethodDelete, "/api/employees/alice/shells/1", "", ""); w.Code != http.StatusNoContent {
		t.Fatalf("delete of a gone shell: %d", w.Code)
	}
	if w := cl.do(http.MethodDelete, "/api/employees/nobody/shells/1", "", ""); w.Code != http.StatusNotFound {
		t.Fatalf("delete of nobody: %d", w.Code)
	}
	if w := cl.do(http.MethodDelete, "/api/employees/alice/shells/2", "", ""); w.Code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", w.Code, w.Body)
	}
	expectEnded(c2)
	if got := shells(); !same(got, 3) {
		t.Fatalf("after delete: %v", got)
	}

	// at most MaxShells
	for n := 4; n < 4+processor.MaxShells-1; n++ {
		create(n)
	}
	if w := cl.do(http.MethodPost, "/api/employees/alice/shells", "", ""); w.Code != http.StatusConflict {
		t.Fatalf("shell %d: %d %s", processor.MaxShells+1, w.Code, w.Body)
	}
}

func TestDismissEndsShells(t *testing.T) {
	needTmux(t)
	t.Setenv("SHELL", "/bin/sh")
	var office config.OfficeIE
	b := newTestBackend(t, func(cfg *config.Config) { office = cfg.Office })
	if err := b.Processor.Db().CreateEmployee(&model.Employee{ID: "alice", Name: "Alice", PermissionMode: "manual", CreatedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(office.Root, "alice"), 0755); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if _, errD := b.Processor.CreateShell("alice"); errD != nil {
			t.Fatal(errD.Detail)
		}
	}
	if got := b.Processor.Shells("alice"); len(got) != 2 {
		t.Fatalf("shells: %v", got)
	}
	cl := newClient(t, b)
	if w := cl.login("admin", "0000"); w.Code != http.StatusOK {
		t.Fatalf("login: %d", w.Code)
	}
	if w := cl.do(http.MethodPost, "/api/employees/alice/dismiss", "", ""); w.Code != http.StatusOK {
		t.Fatalf("dismiss: %d %s", w.Code, w.Body)
	}
	if got := b.Processor.Shells("alice"); len(got) != 0 {
		t.Fatalf("dismiss left shells %v", got)
	}
}
