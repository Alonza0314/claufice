package internal

import (
	"backend/config"
	"backend/model"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

// testTmuxSocket is a tmux socket name of the test's own; its server is
// killed when the test ends.
func testTmuxSocket(t *testing.T) string {
	t.Helper()
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	socket := "claufice-test-" + hex.EncodeToString(b)
	t.Cleanup(func() {
		_ = exec.Command("tmux", "-L", socket, "kill-server").Run()
		_ = os.Remove(tmuxSocketFile(socket))
	})
	return socket
}

func needTmux(t *testing.T) {
	t.Helper()
	if _, err := exec.LookPath("tmux"); err != nil {
		t.Skip("tmux not installed")
	}
}

func waitUntil(t *testing.T, what string, cond func() bool) {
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

// fakeClaude writes a script that stands in for claude: it records its
// arguments and environment in its working directory, then copies its
// input to out.txt.
func fakeClaude(t *testing.T) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "fake-claude")
	script := "#!/bin/sh\nprintf '%s\\n' \"$@\" > args.txt\nenv | grep '^CLAUFICE_' | sort > env.txt\nexec cat > out.txt\n"
	if err := os.WriteFile(path, []byte(script), 0755); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestHookSettingsAndToken(t *testing.T) {
	var office config.OfficeIE
	b := newTestBackend(t, func(cfg *config.Config) {
		cfg.Backend.Port = 18999
		office = cfg.Office
	})
	_ = b
	for _, name := range []string{"hook-token", "hooks-settings.json"} {
		st, err := os.Stat(filepath.Join(office.DataDir, name))
		if err != nil {
			t.Fatal(err)
		}
		if st.Mode().Perm() != 0600 {
			t.Fatalf("%s mode %v", name, st.Mode().Perm())
		}
	}
	data, _ := os.ReadFile(filepath.Join(office.DataDir, "hooks-settings.json"))
	var settings struct {
		Hooks map[string][]struct {
			Matcher string `json:"matcher"`
			Hooks   []struct {
				Type    string `json:"type"`
				Command string `json:"command"`
				Timeout int    `json:"timeout"`
			} `json:"hooks"`
		} `json:"hooks"`
	}
	if err := json.Unmarshal(data, &settings); err != nil {
		t.Fatal(err)
	}
	for _, ev := range []string{"SessionStart", "SessionEnd", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Notification", "Stop", "StopFailure"} {
		m := settings.Hooks[ev]
		if len(m) != 1 || len(m[0].Hooks) != 1 || m[0].Hooks[0].Timeout != 5 ||
			!strings.Contains(m[0].Hooks[0].Command, "http://127.0.0.1:18999/internal/hooks") ||
			!strings.HasSuffix(m[0].Hooks[0].Command, "|| true") {
			t.Fatalf("%s: %+v", ev, m)
		}
	}
	for _, ev := range []string{"PreToolUse", "PostToolUse"} {
		if settings.Hooks[ev][0].Matcher != "*" {
			t.Fatalf("%s matcher is not *", ev)
		}
	}

	// the token survives a restart
	token1, _ := os.ReadFile(filepath.Join(office.DataDir, "hook-token"))
	newTestBackend(t, func(cfg *config.Config) { cfg.Office.DataDir = office.DataDir })
	token2, _ := os.ReadFile(filepath.Join(office.DataDir, "hook-token"))
	if len(strings.TrimSpace(string(token1))) != 64 || string(token1) != string(token2) {
		t.Fatalf("token changed: %q %q", token1, token2)
	}
}

func TestHookURL(t *testing.T) {
	if got, want := hookURL(8888), "http://127.0.0.1:8888/internal/hooks"; got != want {
		t.Errorf("hookURL(8888) = %q, want %q", got, want)
	}
}

func TestHooksEndpoint(t *testing.T) {
	var office config.OfficeIE
	b := newTestBackend(t, func(cfg *config.Config) { office = cfg.Office })
	tokenData, _ := os.ReadFile(filepath.Join(office.DataDir, "hook-token"))
	token := strings.TrimSpace(string(tokenData))
	if err := b.Processor.Db().CreateEmployee(&model.Employee{ID: "alice", Name: "Alice", PermissionMode: "manual", SessionID: "old-session", CreatedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}

	hook := func(tok, employee, body string) int {
		req := httptest.NewRequest(http.MethodPost, "/internal/hooks", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if tok != "" {
			req.Header.Set("X-Claufice-Token", tok)
		}
		req.Header.Set("X-Claufice-Employee", employee)
		w := httptest.NewRecorder()
		b.router.ServeHTTP(w, req)
		return w.Code
	}

	home, err := os.UserHomeDir()
	if err != nil {
		t.Fatal(err)
	}
	transcriptFile := filepath.Join(home, ".claude", "projects", "-office-alice", "new-session.jsonl")
	start := `{"hook_event_name":"SessionStart","session_id":"new-session","transcript_path":"` + transcriptFile + `","source":"clear"}`
	if code := hook("", "alice", start); code != http.StatusForbidden {
		t.Fatalf("no token: %d", code)
	}
	if code := hook(token+"0", "alice", start); code != http.StatusForbidden {
		t.Fatalf("wrong token: %d", code)
	}
	if code := hook(strings.Repeat("0", len(token)), "alice", start); code != http.StatusForbidden {
		t.Fatalf("wrong token: %d", code)
	}
	if e, _ := b.Processor.Db().GetEmployee("alice"); e.SessionID != "old-session" || e.LastEvent != "" {
		t.Fatalf("a refused hook changed the employee: %+v", e)
	}
	if code := hook(token, "nobody", start); code != http.StatusNotFound {
		t.Fatalf("unknown employee: %d", code)
	}
	if code := hook(token, "alice", "not json"); code != http.StatusBadRequest {
		t.Fatalf("bad body: %d", code)
	}

	if code := hook(token, "alice", start); code != http.StatusNoContent {
		t.Fatalf("SessionStart: %d", code)
	}
	e, _ := b.Processor.Db().GetEmployee("alice")
	if e.SessionID != "new-session" || e.TranscriptPath != transcriptFile || e.LastEvent != "SessionStart" || e.LastEventAt.IsZero() {
		t.Fatalf("after SessionStart: %+v", e)
	}

	// a transcript path outside ~/.claude/projects is ignored: the hook token
	// is visible inside the session, so it must not point the backend at any file
	for _, bad := range []string{"/etc/passwd", filepath.Join(home, ".claude", "projects", "..", "x.jsonl"), filepath.Join(home, ".ssh", "id.jsonl")} {
		body := `{"hook_event_name":"SessionStart","session_id":"new-session","transcript_path":"` + bad + `"}`
		if code := hook(token, "alice", body); code != http.StatusNoContent {
			t.Fatalf("SessionStart %s: %d", bad, code)
		}
		if e, _ := b.Processor.Db().GetEmployee("alice"); e.TranscriptPath != transcriptFile {
			t.Fatalf("transcript path %s was accepted: %+v", bad, e)
		}
	}

	// /clear: SessionEnd(reason clear) only records the event
	if code := hook(token, "alice", `{"hook_event_name":"SessionEnd","session_id":"new-session","reason":"clear"}`); code != http.StatusNoContent {
		t.Fatalf("SessionEnd: %d", code)
	}
	e, _ = b.Processor.Db().GetEmployee("alice")
	if e.SessionID != "new-session" || e.TranscriptPath != transcriptFile || e.LastEvent != "SessionEnd" {
		t.Fatalf("after SessionEnd clear: %+v", e)
	}

	// the transcript path never reaches the browser; detail and message are
	// always there, "" when empty
	cl := newClient(t, b)
	cl.login("admin", "0000")
	w := cl.do(http.MethodGet, "/api/employees/alice", "", "-")
	if w.Code != http.StatusOK || strings.Contains(w.Body.String(), "new-session.jsonl") || !strings.Contains(w.Body.String(), `"lastEvent":"SessionEnd"`) ||
		!strings.Contains(w.Body.String(), `"lastEventDetail":""`) || !strings.Contains(w.Body.String(), `"lastEventMessage":""`) {
		t.Fatalf("get: %d %s", w.Code, w.Body)
	}

	// what the employee needs: a Notification keeps its type and message
	// (trimmed, at most 300 runes then "…")
	expect := func(event, detail, message string) {
		t.Helper()
		e, _ := b.Processor.Db().GetEmployee("alice")
		if e.LastEvent != event || e.LastEventDetail != detail || e.LastEventMessage != message {
			t.Fatalf("after %s: event %q detail %q message %q", event, e.LastEvent, e.LastEventDetail, e.LastEventMessage)
		}
	}
	if code := hook(token, "alice", `{"hook_event_name":"Notification","notification_type":"permission_prompt","message":"  Claude needs your permission to use Bash \n"}`); code != http.StatusNoContent {
		t.Fatalf("Notification: %d", code)
	}
	expect("Notification", "permission_prompt", "Claude needs your permission to use Bash")
	w = cl.do(http.MethodGet, "/api/employees", "", "-")
	if !strings.Contains(w.Body.String(), `"lastEventDetail":"permission_prompt","lastEventMessage":"Claude needs your permission to use Bash"`) {
		t.Fatalf("list: %s", w.Body)
	}
	long, _ := json.Marshal(model.HookPayload{HookEventName: "Notification", NotificationType: "idle_prompt", Message: strings.Repeat("é", 301)})
	if code := hook(token, "alice", string(long)); code != http.StatusNoContent {
		t.Fatalf("Notification: %d", code)
	}
	expect("Notification", "idle_prompt", strings.Repeat("é", 300)+"…")
	exact, _ := json.Marshal(model.HookPayload{HookEventName: "Notification", NotificationType: "idle_prompt", Message: strings.Repeat("é", 300)})
	_ = hook(token, "alice", string(exact))
	expect("Notification", "idle_prompt", strings.Repeat("é", 300))

	// tool events keep the tool name; any other event clears both
	_ = hook(token, "alice", `{"hook_event_name":"PreToolUse","tool_name":"Bash","message":"ignored"}`)
	expect("PreToolUse", "Bash", "")
	_ = hook(token, "alice", `{"hook_event_name":"Notification","notification_type":"permission_prompt","message":"approve?"}`)
	expect("Notification", "permission_prompt", "approve?")
	_ = hook(token, "alice", `{"hook_event_name":"PostToolUse","tool_name":"Write"}`)
	expect("PostToolUse", "Write", "")
	_ = hook(token, "alice", `{"hook_event_name":"Stop","tool_name":"Write","notification_type":"x","message":"y"}`)
	expect("Stop", "", "")
}

func TestEmployeeLifecycle(t *testing.T) {
	needTmux(t)
	var office config.OfficeIE
	claude := fakeClaude(t)
	b := newTestBackend(t, func(cfg *config.Config) {
		cfg.Office.ClaudePath = claude
		office = cfg.Office
	})
	cl := newClient(t, b)
	cl.login("admin", "0000")

	// the routes need a session
	anon := newClient(t, b)
	if w := anon.do(http.MethodGet, "/api/employees", "", "-"); w.Code != http.StatusUnauthorized {
		t.Fatalf("list without session: %d", w.Code)
	}

	if err := os.Mkdir(filepath.Join(office.Root, "taken"), 0755); err != nil {
		t.Fatal(err)
	}
	for body, want := range map[string]int{
		`{"name":"A","folder":"../evil","permissionMode":"manual"}`:                        http.StatusBadRequest,
		`{"name":"A","folder":"-x","permissionMode":"manual"}`:                             http.StatusBadRequest,
		`{"name":"A","folder":"Upper","permissionMode":"manual"}`:                          http.StatusBadRequest,
		`{"name":"  ","folder":"ok","permissionMode":"manual"}`:                            http.StatusBadRequest,
		`{"name":"A","folder":"ok","permissionMode":"bypassPermissions"}`:                  http.StatusBadRequest,
		`{"name":"A","folder":"taken","permissionMode":"manual"}`:                          http.StatusConflict,
		`{"name":"` + strings.Repeat("名", 41) + `","folder":"ok","permissionMode":"plan"}`: http.StatusBadRequest,
	} {
		if w := cl.do(http.MethodPost, "/api/employees", body, ""); w.Code != want {
			t.Errorf("%s: %d %s, want %d", body, w.Code, w.Body, want)
		}
	}
	if w := cl.do(http.MethodPost, "/api/employees", `{"name":"A","folder":"ok","permissionMode":"manual"}`, "-"); w.Code != http.StatusForbidden {
		t.Fatalf("create without CSRF: %d", w.Code)
	}

	w := cl.do(http.MethodPost, "/api/employees", `{"name":" Bob ","folder":"bob","permissionMode":"acceptEdits"}`, "")
	if w.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	var e model.ResponseEmployee
	if err := json.Unmarshal(w.Body.Bytes(), &e); err != nil {
		t.Fatal(err)
	}
	if e.ID != "bob" || e.Name != "Bob" || e.PermissionMode != "acceptEdits" || !e.Running || len(e.SessionID) != 36 {
		t.Fatalf("created: %s", w.Body)
	}
	if strings.Contains(w.Body.String(), "lastEventAt") {
		t.Fatalf("lastEventAt before any event: %s", w.Body)
	}
	dir := filepath.Join(office.Root, "bob")
	waitUntil(t, "the fake claude to start", func() bool {
		data, _ := os.ReadFile(filepath.Join(dir, "env.txt"))
		return strings.Contains(string(data), "CLAUFICE_HOOK_TOKEN=")
	})
	args, _ := os.ReadFile(filepath.Join(dir, "args.txt"))
	wantArgs := "--session-id\n" + e.SessionID + "\n--permission-mode\nacceptEdits\n--settings\n" + filepath.Join(office.DataDir, "hooks-settings.json") + "\n"
	if string(args) != wantArgs {
		t.Fatalf("args = %q, want %q", args, wantArgs)
	}
	env, _ := os.ReadFile(filepath.Join(dir, "env.txt"))
	token, _ := os.ReadFile(filepath.Join(office.DataDir, "hook-token"))
	if !strings.Contains(string(env), "CLAUFICE_EMPLOYEE=bob\n") || !strings.Contains(string(env), "CLAUFICE_HOOK_TOKEN="+strings.TrimSpace(string(token))) {
		t.Fatalf("env = %q", env)
	}

	if w := cl.do(http.MethodPost, "/api/employees", `{"name":"B","folder":"bob","permissionMode":"manual"}`, ""); w.Code != http.StatusConflict {
		t.Fatalf("create twice: %d", w.Code)
	}
	if w := cl.do(http.MethodPost, "/api/employees/bob/start", "", ""); w.Code != http.StatusConflict {
		t.Fatalf("start while running: %d", w.Code)
	}
	if w := cl.do(http.MethodPost, "/api/employees/nobody/start", "", ""); w.Code != http.StatusNotFound {
		t.Fatalf("start unknown: %d", w.Code)
	}
	if w := cl.do(http.MethodGet, "/api/employees/nobody", "", "-"); w.Code != http.StatusNotFound {
		t.Fatalf("get unknown: %d", w.Code)
	}

	w = cl.do(http.MethodGet, "/api/employees", "", "-")
	var list model.ResponseEmployeeList
	if err := json.Unmarshal(w.Body.Bytes(), &list); err != nil || len(list.Employees) != 1 || !list.Employees[0].Running {
		t.Fatalf("list: %d %s", w.Code, w.Body)
	}

	// once stopped, start again (no transcript yet: same --session-id)
	if err := exec.Command("tmux", "-L", office.TmuxSocket, "kill-session", "-t", "=bob").Run(); err != nil {
		t.Fatal(err)
	}
	_ = os.Remove(filepath.Join(dir, "args.txt"))
	if w := cl.do(http.MethodPost, "/api/employees/bob/start", "", ""); w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"running":true`) {
		t.Fatalf("start: %d %s", w.Code, w.Body)
	}
	waitUntil(t, "the second start", func() bool {
		data, _ := os.ReadFile(filepath.Join(dir, "args.txt"))
		return strings.HasPrefix(string(data), "--session-id\n"+e.SessionID+"\n")
	})

	// with a transcript, start resumes
	transcriptFile := filepath.Join(t.TempDir(), "t.jsonl")
	if err := os.WriteFile(transcriptFile, nil, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := b.Processor.Db().UpdateEmployee("bob", func(e *model.Employee) error { e.TranscriptPath = transcriptFile; return nil }); err != nil {
		t.Fatal(err)
	}
	if err := exec.Command("tmux", "-L", office.TmuxSocket, "kill-session", "-t", "=bob").Run(); err != nil {
		t.Fatal(err)
	}
	_ = os.Remove(filepath.Join(dir, "args.txt"))
	if w := cl.do(http.MethodPost, "/api/employees/bob/start", "", ""); w.Code != http.StatusOK {
		t.Fatalf("start: %d %s", w.Code, w.Body)
	}
	waitUntil(t, "the resume", func() bool {
		data, _ := os.ReadFile(filepath.Join(dir, "args.txt"))
		return strings.HasPrefix(string(data), "--resume\n"+e.SessionID+"\n")
	})
}

// wsSetup is a signed-in client for a live server of b.
func wsSetup(t *testing.T, b *backend) (*httptest.Server, http.Header) {
	t.Helper()
	srv := httptest.NewServer(b.router)
	t.Cleanup(srv.Close)
	cl := newClient(t, b)
	if w := cl.login("admin", "0000"); w.Code != http.StatusOK {
		t.Fatalf("login: %d", w.Code)
	}
	h := http.Header{}
	h.Set("Cookie", sessionCookie+"="+cl.cookies[sessionCookie].Value)
	return srv, h
}

func TestTerminalWebSocketRefused(t *testing.T) {
	b := newTestBackend(t, nil)
	if err := b.Processor.Db().CreateEmployee(&model.Employee{ID: "alice", Name: "Alice", PermissionMode: "manual", CreatedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	srv, h := wsSetup(t, b)
	base := "ws" + strings.TrimPrefix(srv.URL, "http") + "/api/employees/"
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	h.Set("Origin", srv.URL)

	// no session: 401 before any upgrade
	_, resp, err := websocket.Dial(ctx, base+"alice/terminal", &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {srv.URL}}})
	if err == nil || resp == nil || resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("no session: err %v resp %v", err, resp)
	}
	// an unknown employee: 404; one not running: 409
	_, resp, err = websocket.Dial(ctx, base+"nobody/terminal", &websocket.DialOptions{HTTPHeader: h})
	if err == nil || resp == nil || resp.StatusCode != http.StatusNotFound {
		t.Fatalf("unknown employee: err %v resp %v", err, resp)
	}
	_, resp, err = websocket.Dial(ctx, base+"alice/terminal", &websocket.DialOptions{HTTPHeader: h})
	if err == nil || resp == nil || resp.StatusCode != http.StatusConflict {
		t.Fatalf("terminal not running: err %v resp %v", err, resp)
	}
	// the chat feed is gone
	_, resp, err = websocket.Dial(ctx, base+"alice/chat", &websocket.DialOptions{HTTPHeader: h})
	if err == nil || resp == nil || resp.StatusCode != http.StatusNotFound {
		t.Fatalf("chat: err %v resp %v", err, resp)
	}
}

func TestTerminalWebSocket(t *testing.T) {
	needTmux(t)
	var office config.OfficeIE
	b := newTestBackend(t, func(cfg *config.Config) { office = cfg.Office })
	if err := b.Processor.Db().CreateEmployee(&model.Employee{ID: "alice", Name: "Alice", PermissionMode: "manual", CreatedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	tmux := func(args ...string) error {
		return exec.Command("tmux", append([]string{"-L", office.TmuxSocket}, args...)...).Run()
	}
	if err := tmux("new-session", "-d", "-s", "alice", "--", "cat"); err != nil {
		t.Fatal(err)
	}
	srv, h := wsSetup(t, b)
	termURL := "ws" + strings.TrimPrefix(srv.URL, "http") + "/api/employees/alice/terminal"
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// another origin: 403
	h.Set("Origin", "http://evil.example")
	_, resp, err := websocket.Dial(ctx, termURL, &websocket.DialOptions{HTTPHeader: h})
	if err == nil || resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("foreign origin: err %v resp %v", err, resp)
	}

	h.Set("Origin", srv.URL)
	conn, _, err := websocket.Dial(ctx, termURL, &websocket.DialOptions{HTTPHeader: h})
	if err != nil {
		t.Fatal(err)
	}
	if err := conn.Write(ctx, websocket.MessageText, []byte(`{"type":"resize","cols":90,"rows":30}`)); err != nil {
		t.Fatal(err)
	}
	if err := conn.Write(ctx, websocket.MessageText, []byte(`{"type":"input","data":"ping-from-browser\r"}`)); err != nil {
		t.Fatal(err)
	}
	var screen strings.Builder
	for !strings.Contains(screen.String(), "ping-from-browser") {
		typ, data, err := conn.Read(ctx)
		if err != nil {
			t.Fatalf("read: %v (screen %q)", err, screen.String())
		}
		if typ != websocket.MessageBinary {
			t.Fatalf("a %v frame", typ)
		}
		screen.Write(data)
	}
	// closing the socket leaves the session running
	_ = conn.Close(websocket.StatusNormalClosure, "")
	time.Sleep(300 * time.Millisecond)
	if tmux("has-session", "-t", "=alice") != nil {
		t.Fatal("closing the terminal ended the session")
	}

	// the session ends: the socket closes with 1000 "session ended"
	conn, _, err = websocket.Dial(ctx, termURL, &websocket.DialOptions{HTTPHeader: h})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.CloseNow() }()
	time.Sleep(200 * time.Millisecond)
	if err := tmux("kill-session", "-t", "=alice"); err != nil {
		t.Fatal(err)
	}
	for {
		_, _, err := conn.Read(ctx)
		if err == nil {
			continue
		}
		var ce websocket.CloseError
		if !errors.As(err, &ce) || ce.Code != websocket.StatusNormalClosure || ce.Reason != "session ended" {
			t.Fatalf("close: %v", err)
		}
		break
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
