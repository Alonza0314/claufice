package internal

import (
	"backend/config"
	"backend/internal/processor"
	"backend/model"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

// workerClaude writes a script that stands in for claude in the management
// tests: it records its arguments and each start, then waits. Two SIGINTs
// (Ctrl+C) make it exit, like claude; with a file ignore-int in its working
// directory it ignores them, so only kill-session ends it.
func workerClaude(t *testing.T) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "worker-claude")
	script := `#!/bin/sh
printf '%s\n' "$@" > args.txt
echo start >> starts.txt
n=0
if [ -e ignore-int ]; then
	trap '' INT
else
	trap 'n=$((n+1)); echo int >> ints.txt; if [ $n -ge 2 ]; then exit 0; fi' INT
fi
touch ready
while :; do sleep 0.1; done
`
	if err := os.WriteFile(path, []byte(script), 0755); err != nil {
		t.Fatal(err)
	}
	return path
}

func fastStop(b *backend, timeout time.Duration) {
	b.Processor.SetStopTimings(processor.StopTimings{Escape: 50 * time.Millisecond, CtrlC: 100 * time.Millisecond, Poll: 50 * time.Millisecond, Timeout: timeout})
}

func lines(path string) int {
	data, _ := os.ReadFile(path)
	return strings.Count(string(data), "\n")
}

func decodeEmployee(t *testing.T, body []byte) model.ResponseEmployee {
	t.Helper()
	var e model.ResponseEmployee
	if err := json.Unmarshal(body, &e); err != nil {
		t.Fatalf("%v: %s", err, body)
	}
	return e
}

func TestStopRestartInterrupt(t *testing.T) {
	needTmux(t)
	var office config.OfficeIE
	b := newTestBackend(t, func(cfg *config.Config) {
		cfg.Office.ClaudePath = workerClaude(t)
		office = cfg.Office
	})
	fastStop(b, 2*time.Second)
	cl := newClient(t, b)
	cl.login("admin", "0000")
	tmuxHas := func(id string) bool {
		return exec.Command("tmux", "-L", office.TmuxSocket, "has-session", "-t", "="+id).Run() == nil
	}

	w := cl.do(http.MethodPost, "/api/employees", `{"name":"Bob","folder":"bob","permissionMode":"manual"}`, "")
	if w.Code != http.StatusCreated || !strings.Contains(w.Body.String(), `"onDuty":true`) || !strings.Contains(w.Body.String(), `"title":""`) {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	dir := filepath.Join(office.Root, "bob")
	waitUntil(t, "the worker to start", func() bool { return fileThere(filepath.Join(dir, "ready")) })

	// interrupt: Esc only, the session stays
	if w := cl.do(http.MethodPost, "/api/employees/bob/interrupt", "", ""); w.Code != http.StatusOK || !tmuxHas("bob") {
		t.Fatalf("interrupt: %d %s", w.Code, w.Body)
	}
	if w := cl.do(http.MethodPost, "/api/employees/bob/interrupt", "", "-"); w.Code != http.StatusForbidden {
		t.Fatalf("interrupt without CSRF: %d", w.Code)
	}

	// stop: claude exits on the two Ctrl+C
	w = cl.do(http.MethodPost, "/api/employees/bob/stop", "", "")
	e := decodeEmployee(t, w.Body.Bytes())
	if w.Code != http.StatusOK || e.OnDuty || e.Running || tmuxHas("bob") {
		t.Fatalf("stop: %d %s", w.Code, w.Body)
	}
	if n := lines(filepath.Join(dir, "ints.txt")); n != 2 {
		t.Fatalf("%d SIGINTs, want 2", n)
	}
	if stored, _ := b.Processor.Db().GetEmployee("bob"); stored.OnDuty {
		t.Fatal("still on duty")
	}
	// not running: just off duty
	if w := cl.do(http.MethodPost, "/api/employees/bob/stop", "", ""); w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"onDuty":false`) {
		t.Fatalf("stop again: %d %s", w.Code, w.Body)
	}
	if w := cl.do(http.MethodPost, "/api/employees/bob/interrupt", "", ""); w.Code != http.StatusConflict {
		t.Fatalf("interrupt not running: %d", w.Code)
	}
	for _, path := range []string{"/api/employees/nobody/stop", "/api/employees/nobody/restart", "/api/employees/nobody/interrupt", "/api/employees/..%2Fx/stop"} {
		if w := cl.do(http.MethodPost, path, "", ""); w.Code != http.StatusNotFound {
			t.Fatalf("%s: %d", path, w.Code)
		}
	}

	// restart while not running: starts
	w = cl.do(http.MethodPost, "/api/employees/bob/restart", "", "")
	if e := decodeEmployee(t, w.Body.Bytes()); w.Code != http.StatusOK || !e.Running || !e.OnDuty {
		t.Fatalf("restart: %d %s", w.Code, w.Body)
	}
	waitUntil(t, "the second start", func() bool { return lines(filepath.Join(dir, "starts.txt")) == 2 })
	// restart while running: stops, then starts again
	_ = os.Remove(filepath.Join(dir, "ints.txt"))
	w = cl.do(http.MethodPost, "/api/employees/bob/restart", "", "")
	if e := decodeEmployee(t, w.Body.Bytes()); w.Code != http.StatusOK || !e.Running || !e.OnDuty {
		t.Fatalf("restart: %d %s", w.Code, w.Body)
	}
	waitUntil(t, "the third start", func() bool { return lines(filepath.Join(dir, "starts.txt")) == 3 })
	if n := lines(filepath.Join(dir, "ints.txt")); n != 2 {
		t.Fatalf("restart: %d SIGINTs, want 2", n)
	}

	// a claude that ignores Ctrl+C: kill-session after the timeout
	fastStop(b, 500*time.Millisecond)
	if w := cl.do(http.MethodPost, "/api/employees/bob/stop", "", ""); w.Code != http.StatusOK {
		t.Fatalf("stop: %d", w.Code)
	}
	if err := os.WriteFile(filepath.Join(dir, "ignore-int"), nil, 0644); err != nil {
		t.Fatal(err)
	}
	if w := cl.do(http.MethodPost, "/api/employees/bob/start", "", ""); w.Code != http.StatusOK {
		t.Fatalf("start: %d %s", w.Code, w.Body)
	}
	waitUntil(t, "the fourth start", func() bool { return lines(filepath.Join(dir, "starts.txt")) == 4 })
	_ = os.Remove(filepath.Join(dir, "ints.txt"))
	began := time.Now()
	w = cl.do(http.MethodPost, "/api/employees/bob/stop", "", "")
	if e := decodeEmployee(t, w.Body.Bytes()); w.Code != http.StatusOK || e.Running || e.OnDuty || tmuxHas("bob") {
		t.Fatalf("stop (ignoring Ctrl+C): %d %s", w.Code, w.Body)
	}
	if took := time.Since(began); took < 500*time.Millisecond {
		t.Fatalf("killed after %v, before the timeout", took)
	}
	if fileThere(filepath.Join(dir, "ints.txt")) {
		t.Fatal("the worker saw a SIGINT")
	}
}

func fileThere(path string) bool {
	_, err := os.Lstat(path)
	return err == nil
}

func TestSessionEndOnDuty(t *testing.T) {
	var office config.OfficeIE
	b := newTestBackend(t, func(cfg *config.Config) { office = cfg.Office })
	tokenData, _ := os.ReadFile(filepath.Join(office.DataDir, "hook-token"))
	token := strings.TrimSpace(string(tokenData))
	if err := b.Processor.Db().CreateEmployee(&model.Employee{ID: "alice", Name: "Alice", Title: "CTO", PermissionMode: "manual", OnDuty: true, CreatedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	hook := func(body string) {
		t.Helper()
		req, _ := http.NewRequest(http.MethodPost, "/internal/hooks", strings.NewReader(body))
		req.Header.Set("X-Claufice-Token", token)
		req.Header.Set("X-Claufice-Employee", "alice")
		w := httptest.NewRecorder()
		b.router.ServeHTTP(w, req)
		if w.Code != http.StatusNoContent {
			t.Fatalf("%s: %d", body, w.Code)
		}
	}
	onDuty := func() bool {
		e, _ := b.Processor.Db().GetEmployee("alice")
		return e.OnDuty
	}

	hook(`{"hook_event_name":"SessionEnd","reason":"clear"}`)
	if !onDuty() {
		t.Fatal("SessionEnd clear cleared onDuty")
	}
	hook(`{"hook_event_name":"SessionStart","source":"clear"}`)
	if !onDuty() {
		t.Fatal("SessionStart cleared onDuty")
	}
	cl := newClient(t, b)
	cl.login("admin", "0000")
	if w := cl.do(http.MethodGet, "/api/employees/alice", "", "-"); !strings.Contains(w.Body.String(), `"title":"CTO"`) || !strings.Contains(w.Body.String(), `"onDuty":true`) {
		t.Fatalf("get: %s", w.Body)
	}
	hook(`{"hook_event_name":"SessionEnd","reason":"prompt_input_exit"}`)
	if onDuty() {
		t.Fatal("SessionEnd prompt_input_exit kept onDuty")
	}
	if _, err := b.Processor.Db().UpdateEmployee("alice", func(e *model.Employee) error { e.OnDuty = true; return nil }); err != nil {
		t.Fatal(err)
	}
	hook(`{"hook_event_name":"SessionEnd","reason":"other"}`)
	if onDuty() {
		t.Fatal("SessionEnd other kept onDuty")
	}
	if w := cl.do(http.MethodGet, "/api/employees", "", "-"); !strings.Contains(w.Body.String(), `"onDuty":false`) || !strings.Contains(w.Body.String(), `"lastEvent":"SessionEnd"`) {
		t.Fatalf("list: %s", w.Body)
	}
}

func TestProfile(t *testing.T) {
	var office config.OfficeIE
	b := newTestBackend(t, func(cfg *config.Config) { office = cfg.Office })
	if err := b.Processor.Db().CreateEmployee(&model.Employee{ID: "alice", Name: "Alice", PermissionMode: "manual", CreatedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(office.Root, "alice"), 0755); err != nil {
		t.Fatal(err)
	}
	cl := newClient(t, b)
	cl.login("admin", "0000")
	file := filepath.Join(office.Root, "alice", "CLAUDE.md")
	profile := func(w interface{ Result() *http.Response }) model.Profile {
		t.Helper()
		var p model.Profile
		if err := json.NewDecoder(w.Result().Body).Decode(&p); err != nil {
			t.Fatal(err)
		}
		return p
	}

	w := cl.do(http.MethodGet, "/api/employees/alice/profile", "", "-")
	if w.Code != http.StatusOK || w.Body.String() != `{"name":"Alice","title":"","instructions":""}` {
		t.Fatalf("get: %d %s", w.Code, w.Body)
	}
	body, _ := json.Marshal(model.Profile{Name: " Alice B ", Title: " 工程師 ", Instructions: "# Job\nWrite tests.\n"})
	if w := cl.do(http.MethodPut, "/api/employees/alice/profile", string(body), "-"); w.Code != http.StatusForbidden {
		t.Fatalf("put without CSRF: %d", w.Code)
	}
	w = cl.do(http.MethodPut, "/api/employees/alice/profile", string(body), "")
	if p := profile(w); w.Code != http.StatusOK || p.Name != "Alice B" || p.Title != "工程師" || p.Instructions != "# Job\nWrite tests.\n" {
		t.Fatalf("put: %d %+v", w.Code, p)
	}
	data, _ := os.ReadFile(file)
	if st, err := os.Stat(file); err != nil || st.Mode().Perm() != 0644 || string(data) != "# Job\nWrite tests.\n" {
		t.Fatalf("CLAUDE.md: %v %q", err, data)
	}
	if p := profile(cl.do(http.MethodGet, "/api/employees/alice/profile", "", "-")); p.Name != "Alice B" || p.Instructions != "# Job\nWrite tests.\n" {
		t.Fatalf("get: %+v", p)
	}
	if w := cl.do(http.MethodGet, "/api/employees/alice", "", "-"); !strings.Contains(w.Body.String(), `"name":"Alice B","title":"工程師"`) {
		t.Fatalf("employee: %s", w.Body)
	}

	// limits
	for _, p := range []model.Profile{
		{Name: "  "},
		{Name: strings.Repeat("名", 41)},
		{Name: "A", Title: strings.Repeat("職", 41)},
		{Name: "A", Instructions: strings.Repeat("x", 64*1024+1)},
	} {
		body, _ := json.Marshal(p)
		if w := cl.do(http.MethodPut, "/api/employees/alice/profile", string(body), ""); w.Code != http.StatusBadRequest {
			t.Errorf("%.60s: %d", body, w.Code)
		}
	}
	if w := cl.do(http.MethodPut, "/api/employees/alice/profile", "not json", ""); w.Code != http.StatusBadRequest {
		t.Fatalf("bad body: %d", w.Code)
	}
	if data, _ := os.ReadFile(file); string(data) != "# Job\nWrite tests.\n" {
		t.Fatalf("a refused put changed CLAUDE.md: %q", data)
	}
	body, _ = json.Marshal(model.Profile{Name: strings.Repeat("名", 40), Title: strings.Repeat("職", 40), Instructions: strings.Repeat("x", 64*1024)})
	if w := cl.do(http.MethodPut, "/api/employees/alice/profile", string(body), ""); w.Code != http.StatusOK {
		t.Fatalf("at the limits: %d %s", w.Code, w.Body)
	}

	// empty instructions delete the file (and again: no file is fine)
	for range 2 {
		w = cl.do(http.MethodPut, "/api/employees/alice/profile", `{"name":"Alice","title":"","instructions":""}`, "")
		if p := profile(w); w.Code != http.StatusOK || p.Instructions != "" || fileThere(file) {
			t.Fatalf("empty instructions: %d %+v", w.Code, p)
		}
	}
	if w := cl.do(http.MethodGet, "/api/employees/nobody/profile", "", "-"); w.Code != http.StatusNotFound {
		t.Fatalf("unknown: %d", w.Code)
	}
	if w := cl.do(http.MethodPut, "/api/employees/nobody/profile", `{"name":"A","title":"","instructions":""}`, ""); w.Code != http.StatusNotFound {
		t.Fatalf("unknown: %d", w.Code)
	}
}

var formerIDShape = regexp.MustCompile(`^bob-[0-9]{8}-[0-9]{6}$`)

func listFormer(t *testing.T, cl *client) []model.ResponseFormer {
	t.Helper()
	w := cl.do(http.MethodGet, "/api/former", "", "-")
	var list model.ResponseFormerList
	if err := json.Unmarshal(w.Body.Bytes(), &list); w.Code != http.StatusOK || err != nil {
		t.Fatalf("list former: %d %s", w.Code, w.Body)
	}
	return list.Former
}

func TestDismissRehire(t *testing.T) {
	needTmux(t)
	var office config.OfficeIE
	b := newTestBackend(t, func(cfg *config.Config) {
		cfg.Office.ClaudePath = workerClaude(t)
		office = cfg.Office
	})
	fastStop(b, 2*time.Second)
	cl := newClient(t, b)
	cl.login("admin", "0000")

	w := cl.do(http.MethodPost, "/api/employees", `{"name":"Bob","folder":"bob","permissionMode":"plan"}`, "")
	created := decodeEmployee(t, w.Body.Bytes())
	dir := filepath.Join(office.Root, "bob")
	waitUntil(t, "the worker to start", func() bool { return fileThere(filepath.Join(dir, "ready")) })
	if w := cl.do(http.MethodPut, "/api/employees/bob/profile", `{"name":"Bob","title":"QA","instructions":"test everything\n"}`, ""); w.Code != http.StatusOK {
		t.Fatalf("profile: %d", w.Code)
	}
	if _, err := b.Processor.Db().UpdateEmployee("bob", func(e *model.Employee) error { e.TranscriptPath = "/x/t.jsonl"; e.LastEvent = "Stop"; return nil }); err != nil {
		t.Fatal(err)
	}

	// a former id taken (dismissed twice in a second): 409, nothing moved
	if err := os.MkdirAll(filepath.Join(office.Root, ".former"), 0755); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	var blockers []string
	for i := range 4 {
		blocker := filepath.Join(office.Root, ".former", "bob-"+now.Add(time.Duration(i)*time.Second).Format("20060102-150405"))
		blockers = append(blockers, blocker)
		_ = os.Mkdir(blocker, 0755)
	}
	if w := cl.do(http.MethodPost, "/api/employees/bob/dismiss", "", ""); w.Code != http.StatusConflict {
		t.Fatalf("dismiss onto a taken id: %d %s", w.Code, w.Body)
	}
	if !fileThere(dir) {
		t.Fatal("the folder moved")
	}
	for _, blocker := range blockers {
		_ = os.Remove(blocker)
	}
	if w := cl.do(http.MethodPost, "/api/employees/bob/start", "", ""); w.Code != http.StatusOK {
		t.Fatalf("start: %d %s", w.Code, w.Body)
	}

	w = cl.do(http.MethodPost, "/api/employees/bob/dismiss", "", "")
	var former model.ResponseFormer
	if err := json.Unmarshal(w.Body.Bytes(), &former); w.Code != http.StatusOK || err != nil {
		t.Fatalf("dismiss: %d %s", w.Code, w.Body)
	}
	if !formerIDShape.MatchString(former.ID) || former.EmployeeID != "bob" || former.Name != "Bob" || former.Title != "QA" || former.PermissionMode != "plan" ||
		former.SessionID != created.SessionID || !former.CanRehire || former.SizeBytes <= 0 || former.DismissedAt.IsZero() || !former.CreatedAt.Equal(created.CreatedAt) {
		t.Fatalf("dismissed: %s", w.Body)
	}
	if strings.Contains(w.Body.String(), "t.jsonl") {
		t.Fatalf("transcript path sent: %s", w.Body)
	}
	moved := filepath.Join(office.Root, ".former", former.ID)
	if fileThere(dir) || !fileThere(filepath.Join(moved, "CLAUDE.md")) {
		t.Fatal("the folder did not move")
	}
	if b.Processor.Running("bob") {
		t.Fatal("still running")
	}
	if w := cl.do(http.MethodGet, "/api/employees/bob", "", "-"); w.Code != http.StatusNotFound {
		t.Fatalf("get dismissed: %d", w.Code)
	}
	if list := listFormer(t, cl); len(list) != 1 || list[0].ID != former.ID || list[0].SizeBytes != former.SizeBytes || !list[0].CanRehire {
		t.Fatalf("former: %+v", list)
	}

	// the folder name is taken: no rehire
	if err := os.Mkdir(dir, 0755); err != nil {
		t.Fatal(err)
	}
	if list := listFormer(t, cl); list[0].CanRehire {
		t.Fatal("canRehire with the folder taken")
	}
	if w := cl.do(http.MethodPost, "/api/former/"+former.ID+"/rehire", "", ""); w.Code != http.StatusConflict {
		t.Fatalf("rehire onto a folder: %d", w.Code)
	}
	_ = os.Remove(dir)
	for _, bad := range []string{"bob", "bob-20260101-000000", "..%2F..%2Fetc-20260101-000000"} {
		if w := cl.do(http.MethodPost, "/api/former/"+bad+"/rehire", "", ""); w.Code != http.StatusNotFound {
			t.Fatalf("rehire %s: %d", bad, w.Code)
		}
	}
	if w := cl.do(http.MethodPost, "/api/former/"+former.ID+"/rehire", "", "-"); w.Code != http.StatusForbidden {
		t.Fatalf("rehire without CSRF: %d", w.Code)
	}

	w = cl.do(http.MethodPost, "/api/former/"+former.ID+"/rehire", "", "")
	e := decodeEmployee(t, w.Body.Bytes())
	if w.Code != http.StatusOK || e.ID != "bob" || e.Title != "QA" || e.PermissionMode != "plan" || e.SessionID != created.SessionID ||
		!e.Running || !e.OnDuty || e.LastEvent != "" || !e.CreatedAt.Equal(created.CreatedAt) {
		t.Fatalf("rehire: %d %s", w.Code, w.Body)
	}
	if !fileThere(filepath.Join(dir, "CLAUDE.md")) || fileThere(moved) {
		t.Fatal("the folder did not come back")
	}
	if stored, _ := b.Processor.Db().GetEmployee("bob"); stored.TranscriptPath != "/x/t.jsonl" {
		t.Fatalf("transcript path lost: %+v", stored)
	}
	waitUntil(t, "the rehired worker", func() bool { return lines(filepath.Join(dir, "starts.txt")) == 3 })
	if list := listFormer(t, cl); len(list) != 0 {
		t.Fatalf("former after rehire: %+v", list)
	}
	if w := cl.do(http.MethodPost, "/api/former/"+former.ID+"/rehire", "", ""); w.Code != http.StatusNotFound {
		t.Fatalf("rehire twice: %d", w.Code)
	}

	// the employee id is taken: no rehire
	time.Sleep(1100 * time.Millisecond) // a new former id
	w = cl.do(http.MethodPost, "/api/employees/bob/dismiss", "", "")
	if err := json.Unmarshal(w.Body.Bytes(), &former); w.Code != http.StatusOK || err != nil {
		t.Fatalf("dismiss: %d %s", w.Code, w.Body)
	}
	if err := b.Processor.Db().CreateEmployee(&model.Employee{ID: "bob", Name: "New Bob", PermissionMode: "manual", CreatedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	if list := listFormer(t, cl); len(list) != 1 || list[0].CanRehire {
		t.Fatalf("canRehire with the id taken: %+v", list)
	}
	if w := cl.do(http.MethodPost, "/api/former/"+former.ID+"/rehire", "", ""); w.Code != http.StatusConflict {
		t.Fatalf("rehire onto an employee: %d", w.Code)
	}
}

func TestDeleteFormer(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	var office config.OfficeIE
	b := newTestBackend(t, func(cfg *config.Config) { office = cfg.Office })
	cl := newClient(t, b)
	cl.login("admin", "0000")

	hire := func() {
		t.Helper()
		if err := b.Processor.Db().CreateEmployee(&model.Employee{ID: "alice", Name: "Alice", PermissionMode: "manual", SessionID: "s", CreatedAt: time.Now()}); err != nil {
			t.Fatal(err)
		}
	}
	dismiss := func() model.ResponseFormer {
		t.Helper()
		w := cl.do(http.MethodPost, "/api/employees/alice/dismiss", "", "")
		var f model.ResponseFormer
		if err := json.Unmarshal(w.Body.Bytes(), &f); w.Code != http.StatusOK || err != nil {
			t.Fatalf("dismiss: %d %s", w.Code, w.Body)
		}
		return f
	}
	mkfile := func(path string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte("12345"), 0644); err != nil {
			t.Fatal(err)
		}
	}

	hire()
	mkfile(filepath.Join(office.Root, "alice", "sub", "work.txt"))
	mkfile(filepath.Join(office.Root, "alice", "notes.txt"))
	projects := filepath.Join(home, ".claude", "projects")
	mangle := func(p string) string {
		return regexp.MustCompile(`[^A-Za-z0-9]`).ReplaceAllString(p, "-")
	}
	transcripts := filepath.Join(projects, mangle(filepath.Join(office.Root, "alice")))
	mkfile(filepath.Join(transcripts, "s.jsonl"))
	others := []string{
		filepath.Join(projects, mangle(filepath.Join(office.Root, "alice2")), "x.jsonl"),
		filepath.Join(projects, "-other", "y.jsonl"),
	}
	for _, o := range others {
		mkfile(o)
	}
	first := dismiss()
	if first.SizeBytes != 10 {
		t.Fatalf("size %d, want 10", first.SizeBytes)
	}

	// a new alice (sharing the transcripts), dismissed without a folder
	hire()
	if w := cl.do(http.MethodDelete, "/api/former/"+first.ID, `{"confirm":"alice","purgeTranscripts":true}`, ""); w.Code != http.StatusConflict {
		t.Fatalf("purge with a current alice: %d %s", w.Code, w.Body)
	}
	time.Sleep(1100 * time.Millisecond)
	second := dismiss()
	if second.ID == first.ID || second.SizeBytes != 0 || !second.CanRehire {
		t.Fatalf("second dismissal: %+v", second)
	}
	if list := listFormer(t, cl); len(list) != 2 || list[0].ID != second.ID || list[1].ID != first.ID {
		t.Fatalf("not most recent first: %+v", list)
	}

	for body, want := range map[string]int{
		`{"confirm":"bob","purgeTranscripts":false}`:   http.StatusBadRequest,
		`{"confirm":"","purgeTranscripts":true}`:       http.StatusBadRequest,
		`{"confirm":"Alice","purgeTranscripts":false}`: http.StatusBadRequest,
		`not json`: http.StatusBadRequest,
	} {
		if w := cl.do(http.MethodDelete, "/api/former/"+first.ID, body, ""); w.Code != want {
			t.Errorf("%s: %d, want %d", body, w.Code, want)
		}
	}
	for _, bad := range []string{"alice", "alice-20260101-000000", "..%2F..%2Fx-20260101-000000", ".former-20260101-000000"} {
		if w := cl.do(http.MethodDelete, "/api/former/"+bad, `{"confirm":"alice","purgeTranscripts":false}`, ""); w.Code != http.StatusNotFound {
			t.Errorf("delete %s: %d", bad, w.Code)
		}
	}
	if w := cl.do(http.MethodDelete, "/api/former/"+first.ID, `{"confirm":"alice","purgeTranscripts":true}`, "-"); w.Code != http.StatusForbidden {
		t.Fatalf("delete without CSRF: %d", w.Code)
	}

	// the second former alice shares the transcripts: no purge while it is there
	if w := cl.do(http.MethodDelete, "/api/former/"+first.ID, `{"confirm":"alice","purgeTranscripts":true}`, ""); w.Code != http.StatusConflict {
		t.Fatalf("purge with another former alice: %d %s", w.Code, w.Body)
	}
	// no folder, no purge: just the record
	if w := cl.do(http.MethodDelete, "/api/former/"+second.ID, `{"confirm":"alice","purgeTranscripts":false}`, ""); w.Code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", w.Code, w.Body)
	}
	if !fileThere(transcripts) {
		t.Fatal("transcripts deleted without purge")
	}

	// purge: the former folder and alice's transcripts go, nothing else
	w := cl.do(http.MethodDelete, "/api/former/"+first.ID, `{"confirm":"alice","purgeTranscripts":true}`, "")
	if w.Code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", w.Code, w.Body)
	}
	if fileThere(filepath.Join(office.Root, ".former", first.ID)) || fileThere(transcripts) {
		t.Fatal("not deleted")
	}
	for _, o := range others {
		if !fileThere(o) {
			t.Fatalf("%s deleted", o)
		}
	}
	if !fileThere(filepath.Join(office.Root, ".former")) || !fileThere(projects) {
		t.Fatal("a parent folder deleted")
	}
	if list := listFormer(t, cl); len(list) != 0 {
		t.Fatalf("after delete: %+v", list)
	}
	if w := cl.do(http.MethodDelete, "/api/former/"+first.ID, `{"confirm":"alice","purgeTranscripts":false}`, ""); w.Code != http.StatusNotFound {
		t.Fatalf("delete twice: %d", w.Code)
	}
}

func TestBootResume(t *testing.T) {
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
		office = cfg.Office
	}
	b := newTestBackend(t, edit)
	for _, e := range []model.Employee{
		{ID: "on", OnDuty: true},
		{ID: "off"},
		{ID: "running", OnDuty: true},
	} {
		e.Name, e.PermissionMode, e.CreatedAt = e.ID, "manual", time.Now()
		if err := b.Processor.Db().CreateEmployee(&e); err != nil {
			t.Fatal(err)
		}
		if err := os.Mkdir(filepath.Join(office.Root, e.ID), 0755); err != nil {
			t.Fatal(err)
		}
	}
	if err := exec.Command("tmux", "-L", office.TmuxSocket, "new-session", "-d", "-s", "running", "--", "cat").Run(); err != nil {
		t.Fatal(err)
	}
	b.Processor.Release()

	// a backend starting on the same DB and tmux server resumes "on" only
	b = newTestBackend(t, edit)
	if !b.Processor.Running("on") || b.Processor.Running("off") || !b.Processor.Running("running") {
		t.Fatal("wrong sessions after boot")
	}
	waitUntil(t, "the resumed worker", func() bool { return fileThere(filepath.Join(office.Root, "on", "args.txt")) })
	for _, id := range []string{"off", "running"} {
		if fileThere(filepath.Join(office.Root, id, "args.txt")) {
			t.Fatalf("%s was started", id)
		}
	}
	if e, _ := b.Processor.Db().GetEmployee("off"); e.OnDuty {
		t.Fatal("off is on duty")
	}

	// again: nothing to do (all on-duty employees run)
	b.Processor.ResumeOnDuty()
	if n := lines(filepath.Join(office.Root, "on", "starts.txt")); n != 1 {
		t.Fatalf("on started %d times", n)
	}
}
