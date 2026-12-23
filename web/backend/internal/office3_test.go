package internal

import (
	"backend/config"
	"backend/model"
	"context"
	"encoding/json"
	"fmt"
	"io"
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

// hookEnv is a backend with a live server and its hook token.
type hookEnv struct {
	t     *testing.T
	b     *backend
	srv   *httptest.Server
	token string
	cl    *client
}

func newHookEnv(t *testing.T, edit func(cfg *config.Config)) *hookEnv {
	t.Helper()
	var office config.OfficeIE
	b := newTestBackend(t, func(cfg *config.Config) {
		if edit != nil {
			edit(cfg)
		}
		office = cfg.Office
	})
	tokenData, err := os.ReadFile(filepath.Join(office.DataDir, "hook-token"))
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(b.router)
	t.Cleanup(srv.Close)
	cl := newClient(t, b)
	if w := cl.login("admin", "0000"); w.Code != http.StatusOK {
		t.Fatalf("login: %d", w.Code)
	}
	return &hookEnv{t: t, b: b, srv: srv, token: strings.TrimSpace(string(tokenData)), cl: cl}
}

func (h *hookEnv) hire(id string) {
	h.t.Helper()
	if err := h.b.Processor.Db().CreateEmployee(&model.Employee{ID: id, Name: strings.ToUpper(id[:1]) + id[1:], PermissionMode: "manual", CreatedAt: time.Now()}); err != nil {
		h.t.Fatal(err)
	}
}

// hook posts a hook event of employee id (204 expected).
func (h *hookEnv) hook(id, body string) {
	h.t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/internal/hooks", strings.NewReader(body))
	req.Header.Set("X-Claufice-Token", h.token)
	req.Header.Set("X-Claufice-Employee", id)
	w := httptest.NewRecorder()
	h.b.router.ServeHTTP(w, req)
	if w.Code != http.StatusNoContent {
		h.t.Fatalf("hook %s: %d %s", body, w.Code, w.Body)
	}
}

type hookAnswer struct {
	code int
	body string
	err  error
}

// permission posts a PermissionRequest hook over real HTTP (it blocks);
// the answer comes on the channel.
func (h *hookEnv) permission(ctx context.Context, id, token, body string) <-chan hookAnswer {
	out := make(chan hookAnswer, 1)
	go func() {
		req, _ := http.NewRequestWithContext(ctx, http.MethodPost, h.srv.URL+"/internal/hooks/permission", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Claufice-Token", token)
		req.Header.Set("X-Claufice-Employee", id)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			out <- hookAnswer{err: err}
			return
		}
		defer func() { _ = resp.Body.Close() }()
		data, _ := io.ReadAll(resp.Body)
		out <- hookAnswer{code: resp.StatusCode, body: string(data)}
	}()
	return out
}

func bashRequest(command string) string {
	input, _ := json.Marshal(map[string]string{"command": command, "description": "run it"})
	return `{"hook_event_name":"PermissionRequest","session_id":"s","tool_name":"Bash","tool_input":` + string(input) + `,"permission_mode":"default"}`
}

func (h *hookEnv) approvals() []model.ResponseApproval {
	h.t.Helper()
	w := h.cl.do(http.MethodGet, "/api/approvals", "", "-")
	var list model.ResponseApprovalList
	if err := json.Unmarshal(w.Body.Bytes(), &list); w.Code != http.StatusOK || err != nil || list.Approvals == nil {
		h.t.Fatalf("approvals: %d %s", w.Code, w.Body)
	}
	return list.Approvals
}

func (h *hookEnv) waitApprovals(n int) []model.ResponseApproval {
	h.t.Helper()
	var list []model.ResponseApproval
	waitUntil(h.t, fmt.Sprintf("%d pending approvals", n), func() bool {
		list = h.approvals()
		return len(list) == n
	})
	return list
}

func (h *hookEnv) events(limit string) []model.ActivityEvent {
	h.t.Helper()
	path := "/api/events"
	if limit != "" {
		path += "?limit=" + limit
	}
	w := h.cl.do(http.MethodGet, path, "", "-")
	var list struct {
		Events []model.ActivityEvent `json:"events"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &list); w.Code != http.StatusOK || err != nil || list.Events == nil {
		h.t.Fatalf("events: %d %s", w.Code, w.Body)
	}
	return list.Events
}

// kinds is "kind detail" of the events, oldest first.
func kinds(events []model.ActivityEvent) []string {
	out := make([]string, 0, len(events))
	for i := len(events) - 1; i >= 0; i-- {
		s := events[i].Kind
		if events[i].Detail != "" {
			s += " " + events[i].Detail
		}
		out = append(out, s)
	}
	return out
}

func wait(t *testing.T, ch <-chan hookAnswer) hookAnswer {
	t.Helper()
	select {
	case a := <-ch:
		if a.err != nil {
			t.Fatal(a.err)
		}
		return a
	case <-time.After(5 * time.Second):
		t.Fatal("the hook did not answer")
	}
	return hookAnswer{}
}

func TestPermissionHookSettings(t *testing.T) {
	var office config.OfficeIE
	newTestBackend(t, func(cfg *config.Config) {
		cfg.Backend.Port = 18998
		office = cfg.Office
	})
	data, _ := os.ReadFile(filepath.Join(office.DataDir, "hooks-settings.json"))
	var settings struct {
		Hooks map[string][]struct {
			Matcher string `json:"matcher"`
			Hooks   []struct {
				Command string `json:"command"`
				Timeout int    `json:"timeout"`
			} `json:"hooks"`
		} `json:"hooks"`
	}
	if err := json.Unmarshal(data, &settings); err != nil {
		t.Fatal(err)
	}
	m := settings.Hooks["PermissionRequest"]
	if len(m) != 1 || len(m[0].Hooks) != 1 || m[0].Matcher != "*" || m[0].Hooks[0].Timeout != 610 {
		t.Fatalf("PermissionRequest: %+v", m)
	}
	cmd := m[0].Hooks[0].Command
	for _, want := range []string{"curl -s -f -m 600 ", "'http://127.0.0.1:18998/internal/hooks/permission'", `"X-Claufice-Token: $CLAUFICE_HOOK_TOKEN"`, `"X-Claufice-Employee: $CLAUFICE_EMPLOYEE"`} {
		if !strings.Contains(cmd, want) {
			t.Fatalf("command %q lacks %q", cmd, want)
		}
	}
	// the decision is the hook's output: never thrown away
	if !strings.HasSuffix(cmd, " || true") || strings.Contains(cmd, "/dev/null") {
		t.Fatalf("command %q", cmd)
	}
	if got := settings.Hooks["Stop"][0].Hooks[0].Command; !strings.Contains(got, "-m 2 ") || !strings.Contains(got, "/internal/hooks'") {
		t.Fatalf("Stop command %q", got)
	}
}

func TestApprovals(t *testing.T) {
	h := newHookEnv(t, nil)
	h.hire("alice")
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	// wrong token, unknown employee: refused at once
	if a := wait(t, h.permission(ctx, "alice", "x", bashRequest("ls"))); a.code != http.StatusForbidden {
		t.Fatalf("wrong token: %d", a.code)
	}
	if a := wait(t, h.permission(ctx, "nobody", h.token, bashRequest("ls"))); a.code != http.StatusNotFound {
		t.Fatalf("unknown employee: %d", a.code)
	}
	// AskUserQuestion, ExitPlanMode: the terminal only
	for _, tool := range []string{"AskUserQuestion", "ExitPlanMode"} {
		a := wait(t, h.permission(ctx, "alice", h.token, `{"hook_event_name":"PermissionRequest","tool_name":"`+tool+`","tool_input":{"questions":[]}}`))
		if a.code != http.StatusNoContent || a.body != "" {
			t.Fatalf("%s: %d %q", tool, a.code, a.body)
		}
	}
	if len(h.approvals()) != 0 {
		t.Fatal("a pending approval for a terminal-only tool")
	}

	// allow
	began := time.Now()
	answer := h.permission(ctx, "alice", h.token, bashRequest("ls -la\n  /tmp"))
	list := h.waitApprovals(1)
	a := list[0]
	if len(a.ID) != 16 || a.EmployeeID != "alice" || a.EmployeeName != "Alice" || a.ToolName != "Bash" || a.Summary != "ls -la /tmp" ||
		a.ToolInput != "{\n  \"command\": \"ls -la\\n  /tmp\",\n  \"description\": \"run it\"\n}" || a.ExpiresAt.Sub(a.CreatedAt) != 590*time.Second {
		t.Fatalf("approval: %+v", a)
	}
	if a.CreatedAt.Before(began.Add(-time.Second)) {
		t.Fatalf("createdAt %v", a.CreatedAt)
	}
	e, _ := h.b.Processor.Db().GetEmployee("alice")
	if e.LastEvent != "PermissionRequest" || e.LastEventDetail != "Bash" || e.LastEventMessage != "ls -la /tmp" {
		t.Fatalf("employee: %+v", e)
	}
	// CSRF, bad requests, unknown ids
	if w := h.cl.do(http.MethodPost, "/api/approvals/"+a.ID, `{"decision":"allow"}`, "-"); w.Code != http.StatusForbidden {
		t.Fatalf("no CSRF: %d", w.Code)
	}
	for body, want := range map[string]int{
		`{"decision":"maybe"}`: http.StatusBadRequest,
		`{}`:                   http.StatusBadRequest,
		`not json`:             http.StatusBadRequest,
		`{"decision":"deny","message":"` + strings.Repeat("不", 501) + `"}`: http.StatusBadRequest,
	} {
		if w := h.cl.do(http.MethodPost, "/api/approvals/"+a.ID, body, ""); w.Code != want {
			t.Fatalf("%.40s: %d, want %d", body, w.Code, want)
		}
	}
	for _, id := range []string{"0123456789abcdef", "nope", strings.ToUpper(a.ID)} {
		w := h.cl.do(http.MethodPost, "/api/approvals/"+id, `{"decision":"allow"}`, "")
		if w.Code != http.StatusNotFound || !strings.Contains(w.Body.String(), "This approval was already answered or has expired") {
			t.Fatalf("%s: %d %s", id, w.Code, w.Body)
		}
	}
	if w := h.cl.do(http.MethodPost, "/api/approvals/"+a.ID, `{"decision":"allow","message":"ignored"}`, ""); w.Code != http.StatusNoContent {
		t.Fatalf("allow: %d %s", w.Code, w.Body)
	}
	got := wait(t, answer)
	if got.code != http.StatusOK || got.body != `{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}` {
		t.Fatalf("allow answer: %d %s", got.code, got.body)
	}
	if w := h.cl.do(http.MethodPost, "/api/approvals/"+a.ID, `{"decision":"allow"}`, ""); w.Code != http.StatusNotFound {
		t.Fatalf("answered twice: %d", w.Code)
	}
	e, _ = h.b.Processor.Db().GetEmployee("alice")
	if e.LastEvent != "PermissionDecided" || e.LastEventDetail != "allow" || e.LastEventMessage != "" {
		t.Fatalf("after allow: %+v", e)
	}

	// deny, with the default message and with one
	for msg, want := range map[string]string{"": "The user denied this in Claude Office.", "  not now  ": "not now"} {
		answer = h.permission(ctx, "alice", h.token, `{"hook_event_name":"PermissionRequest","tool_name":"Write","tool_input":{"file_path":"/x/a.txt","content":"hi"}}`)
		list = h.waitApprovals(1)
		if list[0].Summary != "/x/a.txt" {
			t.Fatalf("summary %q", list[0].Summary)
		}
		body, _ := json.Marshal(model.RequestApprovalDecision{Decision: "deny", Message: msg})
		if w := h.cl.do(http.MethodPost, "/api/approvals/"+list[0].ID, string(body), ""); w.Code != http.StatusNoContent {
			t.Fatalf("deny: %d %s", w.Code, w.Body)
		}
		want, _ := json.Marshal(model.PermissionHookOutput{HookSpecificOutput: model.PermissionHookSpecific{HookEventName: "PermissionRequest", Decision: model.PermissionDecision{Behavior: "deny", Message: want}}})
		if got := wait(t, answer); got.code != http.StatusOK || got.body != string(want) {
			t.Fatalf("deny answer: %d %s", got.code, got.body)
		}
	}
	if e, _ := h.b.Processor.Db().GetEmployee("alice"); e.LastEvent != "PermissionDecided" || e.LastEventDetail != "deny" {
		t.Fatalf("after deny: %+v", e)
	}
	if got := kinds(h.events("")); strings.Join(got, "|") != "approvalRequested Bash: ls -la /tmp|approved Bash|approvalRequested Write: /x/a.txt|denied Write|approvalRequested Write: /x/a.txt|denied Write" {
		t.Fatalf("events: %q", got)
	}

	// answered in the terminal: PostToolUse closes the oldest of that tool
	bash1 := h.permission(ctx, "alice", h.token, bashRequest("one"))
	h.waitApprovals(1)
	write := h.permission(ctx, "alice", h.token, `{"hook_event_name":"PermissionRequest","tool_name":"WebFetch","tool_input":{"url":"https://x.example"}}`)
	h.waitApprovals(2)
	bash2 := h.permission(ctx, "alice", h.token, bashRequest("two"))
	list = h.waitApprovals(3)
	if list[0].Summary != "one" || list[1].Summary != "https://x.example" || list[2].Summary != "two" {
		t.Fatalf("not oldest first: %+v", list)
	}
	h.hook("alice", `{"hook_event_name":"PostToolUse","tool_name":"Bash"}`)
	if got := wait(t, bash1); got.code != http.StatusNoContent || got.body != "" {
		t.Fatalf("closed: %d %q", got.code, got.body)
	}
	if list = h.approvals(); len(list) != 2 || list[0].ToolName != "WebFetch" || list[1].Summary != "two" {
		t.Fatalf("after PostToolUse: %+v", list)
	}
	// Stop closes all of them
	h.hook("alice", `{"hook_event_name":"Stop"}`)
	for _, ch := range []<-chan hookAnswer{write, bash2} {
		if got := wait(t, ch); got.code != http.StatusNoContent {
			t.Fatalf("closed by Stop: %d", got.code)
		}
	}
	if len(h.approvals()) != 0 {
		t.Fatal("left after Stop")
	}

	// the hook goes away: the approval goes too
	hctx, hcancel := context.WithCancel(ctx)
	gone := h.permission(hctx, "alice", h.token, bashRequest("bye"))
	h.waitApprovals(1)
	hcancel()
	<-gone
	h.waitApprovals(0)

	// expiry
	h.b.Processor.SetApprovalTimeout(300 * time.Millisecond)
	answer = h.permission(ctx, "alice", h.token, bashRequest("slow"))
	if got := wait(t, answer); got.code != http.StatusNoContent {
		t.Fatalf("expired: %d", got.code)
	}
	if len(h.approvals()) != 0 {
		t.Fatal("left after expiry")
	}
	h.b.Processor.SetApprovalTimeout(10 * time.Second)

	// at most 20 per employee: the next one goes to the terminal at once
	var many []<-chan hookAnswer
	for i := range 20 {
		many = append(many, h.permission(ctx, "alice", h.token, bashRequest(fmt.Sprint(i))))
	}
	h.waitApprovals(20)
	if got := wait(t, h.permission(ctx, "alice", h.token, bashRequest("21st"))); got.code != http.StatusNoContent {
		t.Fatalf("21st: %d", got.code)
	}
	// stop (off duty, not running) closes them
	if w := h.cl.do(http.MethodPost, "/api/employees/alice/stop", "", ""); w.Code != http.StatusOK {
		t.Fatalf("stop: %d %s", w.Code, w.Body)
	}
	for _, ch := range many {
		if got := wait(t, ch); got.code != http.StatusNoContent {
			t.Fatalf("closed by stop: %d", got.code)
		}
	}
	if len(h.approvals()) != 0 {
		t.Fatal("left after stop")
	}
}

func TestApprovalHelpers(t *testing.T) {
	h := newHookEnv(t, nil)
	h.hire("alice")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	big := strings.Repeat("é", 10000) // 20000 bytes
	for _, c := range []struct {
		tool, input, summary string
	}{
		{"NotebookEdit", `{"notebook_path":"/n.ipynb","new_source":"x"}`, "/n.ipynb"},
		{"WebSearch", `{"query":"go generics"}`, "go generics"},
		{"Read", `{"file_path":"/etc/hosts"}`, ""},
		{"Bash", `{"command":"` + strings.Repeat("x", 400) + `"}`, strings.Repeat("x", 300) + "…"},
		{"Write", `{"file_path":"/big","content":"` + big + `"}`, "/big"},
	} {
		answer := h.permission(ctx, "alice", h.token, `{"tool_name":"`+c.tool+`","tool_input":`+c.input+`}`)
		list := h.waitApprovals(1)
		if list[0].Summary != c.summary {
			t.Errorf("%s summary %q", c.tool, list[0].Summary)
		}
		if n := len(list[0].ToolInput); n > 16*1024 {
			t.Errorf("%s toolInput %d bytes", c.tool, n)
		}
		if c.tool == "Write" && (!strings.HasSuffix(list[0].ToolInput, "é…") || !strings.HasPrefix(list[0].ToolInput, "{\n  \"file_path\": \"/big\",")) {
			t.Errorf("Write toolInput %.60q … %q", list[0].ToolInput, list[0].ToolInput[len(list[0].ToolInput)-20:])
		}
		h.hook("alice", `{"hook_event_name":"UserPromptSubmit"}`)
		if got := wait(t, answer); got.code != http.StatusNoContent {
			t.Fatalf("closed by UserPromptSubmit: %d", got.code)
		}
	}
}

func TestActivityAndUnseen(t *testing.T) {
	h := newHookEnv(t, nil)
	h.hire("alice")
	get := func() model.ResponseEmployee {
		t.Helper()
		w := h.cl.do(http.MethodGet, "/api/employees/alice", "", "-")
		if !strings.Contains(w.Body.String(), `"unseen":`) {
			t.Fatalf("no unseen: %s", w.Body)
		}
		return decodeEmployee(t, w.Body.Bytes())
	}
	if get().Unseen {
		t.Fatal("unseen at first")
	}
	h.hook("alice", `{"hook_event_name":"Stop"}`)
	if !get().Unseen {
		t.Fatal("Stop with no terminal: not unseen")
	}
	closed := h.b.Processor.TerminalOpened("alice")
	if get().Unseen {
		t.Fatal("a terminal opened: still unseen")
	}
	h.hook("alice", `{"hook_event_name":"StopFailure"}`)
	if get().Unseen {
		t.Fatal("StopFailure with a terminal open: unseen")
	}
	closed()
	closed() // twice is once
	if n := h.b.Processor.TerminalsOpen("alice"); n != 0 {
		t.Fatalf("%d terminals open", n)
	}
	h.hook("alice", `{"hook_event_name":"StopFailure"}`)
	if !get().Unseen {
		t.Fatal("StopFailure with no terminal: not unseen")
	}

	// exited: only when claude ends on its own while on duty
	h.hook("alice", `{"hook_event_name":"SessionEnd","reason":"logout"}`)
	if _, err := h.b.Processor.Db().UpdateEmployee("alice", func(e *model.Employee) error { e.OnDuty = true; return nil }); err != nil {
		t.Fatal(err)
	}
	h.hook("alice", `{"hook_event_name":"SessionEnd","reason":"clear"}`)
	h.hook("alice", `{"hook_event_name":"SessionEnd","reason":"prompt_input_exit"}`)
	// not running, but on duty: stop records it
	if _, err := h.b.Processor.Db().UpdateEmployee("alice", func(e *model.Employee) error { e.OnDuty = true; return nil }); err != nil {
		t.Fatal(err)
	}
	if w := h.cl.do(http.MethodPost, "/api/employees/alice/stop", "", ""); w.Code != http.StatusOK {
		t.Fatalf("stop: %d", w.Code)
	}
	// off duty already: nothing
	h.cl.do(http.MethodPost, "/api/employees/alice/stop", "", "")
	w := h.cl.do(http.MethodPost, "/api/employees/alice/dismiss", "", "")
	var former model.ResponseFormer
	if err := json.Unmarshal(w.Body.Bytes(), &former); w.Code != http.StatusOK || err != nil {
		t.Fatalf("dismiss: %d %s", w.Code, w.Body)
	}
	if w := h.cl.do(http.MethodDelete, "/api/former/"+former.ID, `{"confirm":"alice","purgeTranscripts":false}`, ""); w.Code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", w.Code, w.Body)
	}
	want := "finished|failed|failed|exited prompt_input_exit|stopped|dismissed|deleted"
	if got := strings.Join(kinds(h.events("")), "|"); got != want {
		t.Fatalf("events %q, want %q", got, want)
	}
	ev := h.events("1")
	if len(ev) != 1 || ev[0].Kind != "deleted" || ev[0].EmployeeID != "alice" || ev[0].EmployeeName != "Alice" || ev[0].At.IsZero() {
		t.Fatalf("newest: %+v", ev)
	}
	all := h.events("200")
	for i := 1; i < len(all); i++ {
		if all[i].ID >= all[i-1].ID {
			t.Fatalf("not newest first: %+v", all)
		}
	}

	for _, bad := range []string{"0", "201", "-1", "x", ""} {
		if w := h.cl.do(http.MethodGet, "/api/events?limit="+bad, "", "-"); w.Code != http.StatusBadRequest {
			t.Errorf("limit=%q: %d", bad, w.Code)
		}
	}
	anon := newClient(t, h.b)
	if w := anon.do(http.MethodGet, "/api/events", "", "-"); w.Code != http.StatusUnauthorized {
		t.Fatalf("events without session: %d", w.Code)
	}
	if w := anon.do(http.MethodGet, "/api/approvals", "", "-"); w.Code != http.StatusUnauthorized {
		t.Fatalf("approvals without session: %d", w.Code)
	}

	// only the newest 500 are kept; ids keep growing
	db := h.b.Processor.Db()
	for range 520 {
		if err := db.AddEvent(&model.ActivityEvent{Kind: "finished", EmployeeID: "x"}, 500); err != nil {
			t.Fatal(err)
		}
	}
	kept, err := db.ListEvents(1000)
	if err != nil || len(kept) != 500 || kept[0].ID != 527 || kept[499].ID != 28 {
		t.Fatalf("kept %d: first %d last %d (%v)", len(kept), kept[0].ID, kept[len(kept)-1].ID, err)
	}
	if n := len(h.events("")); n != 50 {
		t.Fatalf("default limit: %d", n)
	}
}

func TestUnseenClearedByTerminal(t *testing.T) {
	needTmux(t)
	var office config.OfficeIE
	h := newHookEnv(t, func(cfg *config.Config) { office = cfg.Office })
	h.hire("alice")
	if err := exec.Command("tmux", "-L", office.TmuxSocket, "new-session", "-d", "-s", "alice", "--", "cat").Run(); err != nil {
		t.Fatal(err)
	}
	h.hook("alice", `{"hook_event_name":"Stop"}`)
	if e, _ := h.b.Processor.Db().GetEmployee("alice"); !e.Unseen {
		t.Fatal("not unseen")
	}
	srv, hdr := wsSetup(t, h.b)
	hdr.Set("Origin", srv.URL)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http")+"/api/employees/alice/terminal", &websocket.DialOptions{HTTPHeader: hdr})
	if err != nil {
		t.Fatal(err)
	}
	waitUntil(t, "unseen cleared", func() bool {
		e, _ := h.b.Processor.Db().GetEmployee("alice")
		return !e.Unseen && h.b.Processor.TerminalsOpen("alice") == 1
	})
	h.hook("alice", `{"hook_event_name":"Stop"}`)
	if e, _ := h.b.Processor.Db().GetEmployee("alice"); e.Unseen {
		t.Fatal("unseen with the terminal open")
	}
	_ = conn.Close(websocket.StatusNormalClosure, "")
	waitUntil(t, "the terminal to close", func() bool { return h.b.Processor.TerminalsOpen("alice") == 0 })
}

func TestLiveSocket(t *testing.T) {
	h := newHookEnv(t, nil)
	h.hire("alice")
	srv, hdr := wsSetup(t, h.b)
	liveURL := "ws" + strings.TrimPrefix(srv.URL, "http") + "/api/live"
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	_, resp, err := websocket.Dial(ctx, liveURL, &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {srv.URL}}})
	if err == nil || resp == nil || resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("no session: err %v resp %v", err, resp)
	}
	hdr.Set("Origin", "http://evil.example")
	_, resp, err = websocket.Dial(ctx, liveURL, &websocket.DialOptions{HTTPHeader: hdr})
	if err == nil || resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("foreign origin: err %v resp %v", err, resp)
	}

	hdr.Set("Origin", srv.URL)
	conn, _, err := websocket.Dial(ctx, liveURL, &websocket.DialOptions{HTTPHeader: hdr})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.CloseNow() }()
	read := func() liveMessage {
		t.Helper()
		typ, data, err := conn.Read(ctx)
		if err != nil || typ != websocket.MessageText {
			t.Fatalf("read: %v %v", typ, err)
		}
		var m liveMessage
		if err := json.Unmarshal(data, &m); err != nil {
			t.Fatal(err)
		}
		return m
	}

	h.hook("alice", `{"hook_event_name":"Stop"}`)
	m := read()
	if m.Type != "changed" || strings.Join(m.Topics, ",") != "employees,events" {
		t.Fatalf("message: %+v", m)
	}
	// within 200 ms of it, a burst waits and comes as one message
	began := time.Now()
	h.hook("alice", `{"hook_event_name":"PreToolUse","tool_name":"Bash"}`)
	h.hook("alice", `{"hook_event_name":"StopFailure"}`)
	if m := read(); strings.Join(m.Topics, ",") != "employees,events" {
		t.Fatalf("message: %+v", m)
	}
	if took := time.Since(began); took < 150*time.Millisecond {
		t.Fatalf("not coalesced: %v", took)
	}
	// approvals
	answer := h.permission(ctx, "alice", h.token, bashRequest("ls"))
	if m := read(); strings.Join(m.Topics, ",") != "approvals,employees,events" {
		t.Fatalf("message: %+v", m)
	}
	h.hook("alice", `{"hook_event_name":"Stop"}`)
	wait(t, answer)
}

func TestMaxActive(t *testing.T) {
	needTmux(t)
	var office config.OfficeIE
	h := newHookEnv(t, func(cfg *config.Config) {
		cfg.Office.ClaudePath = workerClaude(t)
		cfg.Office.MaxActive = 1
		office = cfg.Office
	})
	fastStop(h.b, 2*time.Second)
	cl := h.cl
	if w := cl.do(http.MethodPost, "/api/employees", `{"name":"Bob","folder":"bob","permissionMode":"manual"}`, ""); w.Code != http.StatusCreated {
		t.Fatalf("hire bob: %d %s", w.Code, w.Body)
	}
	w := cl.do(http.MethodPost, "/api/employees", `{"name":"Carol","folder":"carol","permissionMode":"manual"}`, "")
	if w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), "Too many employees at work: the limit is 1") {
		t.Fatalf("hire over the limit: %d %s", w.Code, w.Body)
	}
	if fileThere(filepath.Join(office.Root, "carol")) {
		t.Fatal("the folder was created")
	}
	w = cl.do(http.MethodGet, "/api/employees", "", "-")
	if !strings.Contains(w.Body.String(), `"maxActive":1,"active":1`) {
		t.Fatalf("list: %s", w.Body)
	}
	// restart is not limited
	if w := cl.do(http.MethodPost, "/api/employees/bob/restart", "", ""); w.Code != http.StatusOK {
		t.Fatalf("restart: %d %s", w.Code, w.Body)
	}
	if w := cl.do(http.MethodPost, "/api/employees/bob/stop", "", ""); w.Code != http.StatusOK {
		t.Fatalf("stop: %d", w.Code)
	}
	if w := cl.do(http.MethodPost, "/api/employees", `{"name":"Carol","folder":"carol","permissionMode":"manual"}`, ""); w.Code != http.StatusCreated {
		t.Fatalf("hire carol: %d %s", w.Code, w.Body)
	}
	if w := cl.do(http.MethodPost, "/api/employees/bob/start", "", ""); w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), "the limit is") {
		t.Fatalf("start over the limit: %d %s", w.Code, w.Body)
	}
	// rehire over the limit: rehired, off duty, 409
	w = cl.do(http.MethodPost, "/api/employees/bob/dismiss", "", "")
	var former model.ResponseFormer
	if err := json.Unmarshal(w.Body.Bytes(), &former); w.Code != http.StatusOK || err != nil {
		t.Fatalf("dismiss: %d %s", w.Code, w.Body)
	}
	w = cl.do(http.MethodPost, "/api/former/"+former.ID+"/rehire", "", "")
	if w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), "rehired") || !strings.Contains(w.Body.String(), "the limit is") {
		t.Fatalf("rehire over the limit: %d %s", w.Code, w.Body)
	}
	if e := decodeEmployee(t, cl.do(http.MethodGet, "/api/employees/bob", "", "-").Body.Bytes()); e.OnDuty || e.Running {
		t.Fatalf("rehired bob: %+v", e)
	}
	want := "hired|started|stopped|started|stopped|hired|started|dismissed|rehired"
	if got := strings.Join(kinds(h.events("")), "|"); got != want {
		t.Fatalf("events %q, want %q", got, want)
	}
}

func TestBootResumeMaxActive(t *testing.T) {
	needTmux(t)
	var office config.OfficeIE
	claude := workerClaude(t)
	dbPath := filepath.Join(t.TempDir(), "boot.db")
	edit := func(cfg *config.Config) {
		cfg.Office.ClaudePath = claude
		cfg.Backend.Db.Path = dbPath
		if office.Root != "" {
			cfg.Office = office
		}
		cfg.Office.MaxActive = 2
		office = cfg.Office
	}
	b := newTestBackend(t, edit)
	base := time.Now().Add(-time.Hour)
	for i, id := range []string{"old", "mid", "new", "running"} {
		e := model.Employee{ID: id, Name: id, PermissionMode: "manual", OnDuty: true, CreatedAt: base.Add(time.Duration(i) * time.Minute)}
		if err := b.Processor.Db().CreateEmployee(&e); err != nil {
			t.Fatal(err)
		}
		if err := os.Mkdir(filepath.Join(office.Root, id), 0755); err != nil {
			t.Fatal(err)
		}
	}
	if err := exec.Command("tmux", "-L", office.TmuxSocket, "new-session", "-d", "-s", "running", "--", "cat").Run(); err != nil {
		t.Fatal(err)
	}
	b.Processor.Release()

	// "running" counts; "old" resumes; "mid" and "new" go off duty
	b = newTestBackend(t, edit)
	if !b.Processor.Running("old") || b.Processor.Running("mid") || b.Processor.Running("new") {
		t.Fatal("wrong sessions after boot")
	}
	for id, onDuty := range map[string]bool{"old": true, "mid": false, "new": false, "running": true} {
		if e, _ := b.Processor.Db().GetEmployee(id); e.OnDuty != onDuty {
			t.Errorf("%s onDuty %v", id, e.OnDuty)
		}
	}
	events, _ := b.Processor.Db().ListEvents(10)
	var got []string
	for i := len(events) - 1; i >= 0; i-- {
		got = append(got, events[i].Kind+" "+events[i].EmployeeID+" "+events[i].Detail)
	}
	if want := "started old resume|stopped mid maxActive|stopped new maxActive"; strings.Join(got, "|") != want {
		t.Fatalf("events %q, want %q", got, want)
	}
}
