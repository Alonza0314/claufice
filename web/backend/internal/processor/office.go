package processor

import (
	"backend/config"
	"backend/internal/context"
	"backend/internal/runner"
	"backend/model"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

const (
	hooksSettingsFile = "hooks-settings.json"
	hookTokenFile     = "hook-token"

	maxNameRunes = 40

	// maxEventMessageRunes caps the stored message of a Notification
	maxEventMessageRunes = 300
)

// hookEvents are the claude hook events the backend listens to.
var hookEvents = []string{"SessionStart", "SessionEnd", "UserPromptSubmit", "PreToolUse", "PostToolUse", "Notification", "Stop", "StopFailure"}

var folderPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,39}$`)

// office is the employees' side of the processor.
type office struct {
	cfg     config.OfficeIE
	hookURL string
	runner  runner.Runner
	// mu serializes every state-changing action on employees (create,
	// start, stop, restart, profile, dismiss, rehire, delete)
	mu *sync.Mutex
	// stop is how stop waits for claude to exit
	stop StopTimings

	// approvals are the pending PermissionRequest hooks
	approvals *approvalStore
	// live tells the browsers what changed
	live *broadcaster
	// attached counts the open terminals of each employee
	attached *attachCounter
	// shellMu serializes opening and ending the employees' shells
	shellMu *sync.Mutex

	// set by InitOffice
	home         string
	hookToken    string
	settingsPath string
	initialized  bool
}

func errDetail(status int, format string, args ...any) *model.ErrorDetail {
	return &model.ErrorDetail{HttpStatus: status, Detail: fmt.Sprintf(format, args...)}
}

// expandHome turns a leading "~" of path into home, and makes it absolute.
func expandHome(path, home string) (string, error) {
	if path == "~" {
		path = home
	} else if strings.HasPrefix(path, "~/") {
		path = filepath.Join(home, path[2:])
	}
	return filepath.Abs(path)
}

// InitOffice gets the office ready: creates office.root (0755) and
// office.dataDir (0700) if missing, the hook token (once) and the hooks
// settings file (every time, the port may have changed).
func (p *Processor) InitOffice() error {
	o := p.office
	home, err := os.UserHomeDir()
	if err != nil {
		return fmt.Errorf("home directory: %w", err)
	}
	o.home = home
	if o.cfg.Root, err = expandHome(o.cfg.Root, home); err != nil {
		return fmt.Errorf("office.root: %w", err)
	}
	if o.cfg.DataDir, err = expandHome(o.cfg.DataDir, home); err != nil {
		return fmt.Errorf("office.dataDir: %w", err)
	}
	if err := os.MkdirAll(o.cfg.Root, 0755); err != nil {
		return fmt.Errorf("office.root: %w", err)
	}
	if err := os.MkdirAll(o.cfg.DataDir, 0700); err != nil {
		return fmt.Errorf("office.dataDir: %w", err)
	}
	if o.hookToken, err = loadOrCreateHookToken(filepath.Join(o.cfg.DataDir, hookTokenFile)); err != nil {
		return fmt.Errorf("hook token: %w", err)
	}
	o.settingsPath = filepath.Join(o.cfg.DataDir, hooksSettingsFile)
	if err := writeHooksSettings(o.settingsPath, o.hookURL); err != nil {
		return fmt.Errorf("hooks settings: %w", err)
	}
	o.initialized = true
	p.OffLog.Infof("Office at %s (data in %s, tmux socket %q)", o.cfg.Root, o.cfg.DataDir, o.cfg.TmuxSocket)
	return nil
}

// OfficeRoot is office.root, expanded (after InitOffice).
func (p *Processor) OfficeRoot() string {
	return p.office.cfg.Root
}

// loadOrCreateHookToken reads the token at path, or writes a new one
// (32 random bytes, hex, 0600) if there is none.
func loadOrCreateHookToken(path string) (string, error) {
	if data, err := os.ReadFile(path); err == nil {
		if token := strings.TrimSpace(string(data)); token != "" {
			return token, nil
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	token := hex.EncodeToString(b)
	if err := writeFileAtomic(path, []byte(token+"\n"), 0600); err != nil {
		return "", err
	}
	return token, nil
}

// writeFileAtomic writes data to path through a temporary file, so a reader
// never sees half of it.
func writeFileAtomic(path string, data []byte, perm os.FileMode) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), "."+filepath.Base(path)+".*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(tmp.Name()) }()
	if _, err := tmp.Write(data); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Chmod(perm); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

type hookCommand struct {
	Type    string `json:"type"`
	Command string `json:"command"`
	Timeout int    `json:"timeout"`
}

type hookMatcher struct {
	Matcher string        `json:"matcher,omitempty"`
	Hooks   []hookCommand `json:"hooks"`
}

// hooksSettings is the --settings file every employee's claude runs with:
// one command hook per event that POSTs the hook input to the backend. It
// never blocks claude (|| true, no output). The PermissionRequest hook is
// apart: it waits (up to 600 s) for the user to decide on the web and
// prints the decision for claude; no output (an error, a timeout, the
// backend down) leaves the dialog in the terminal.
func hooksSettings(hookURL string) ([]byte, error) {
	curl := "-X POST --data-binary @- -H 'Content-Type: application/json'" +
		` -H "X-Claufice-Employee: $CLAUFICE_EMPLOYEE" -H "X-Claufice-Token: $CLAUFICE_HOOK_TOKEN"`
	command := "curl -s -m 2 " + curl + " '" + hookURL + "' >/dev/null 2>&1 || true"
	hooks := map[string][]hookMatcher{}
	for _, event := range hookEvents {
		m := hookMatcher{Hooks: []hookCommand{{Type: "command", Command: command, Timeout: 5}}}
		if event == "PreToolUse" || event == "PostToolUse" {
			m.Matcher = "*"
		}
		hooks[event] = []hookMatcher{m}
	}
	// -f: an error answer prints nothing (its body is not hook output)
	permission := "curl -s -f -m 600 " + curl + " '" + hookURL + "/permission' || true"
	hooks[permissionHookEvent] = []hookMatcher{{Matcher: "*", Hooks: []hookCommand{{Type: "command", Command: permission, Timeout: 610}}}}
	return json.MarshalIndent(map[string]any{"hooks": hooks}, "", "  ")
}

func writeHooksSettings(path, hookURL string) error {
	data, err := hooksSettings(hookURL)
	if err != nil {
		return err
	}
	return writeFileAtomic(path, append(data, '\n'), 0600)
}

// ValidateFolder checks an employee folder name (= id) and returns the
// folder's path under root: the name must match folderPattern and the
// cleaned path must stay inside root.
func ValidateFolder(root, folder string) (string, *model.ErrorDetail) {
	if !folderPattern.MatchString(folder) {
		return "", errDetail(http.StatusBadRequest, "Invalid folder name: use 1–40 lowercase letters, digits or '-', not starting with '-'")
	}
	dir := filepath.Clean(filepath.Join(root, folder))
	rel, err := filepath.Rel(filepath.Clean(root), dir)
	if err != nil || rel == "." || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) || filepath.IsAbs(rel) {
		return "", errDetail(http.StatusBadRequest, "Invalid folder name: outside the office")
	}
	return dir, nil
}

// ValidID reports whether id has the shape of an employee id.
func ValidID(id string) bool {
	return folderPattern.MatchString(id)
}

func validPermissionMode(mode string) bool {
	switch mode {
	case model.PermissionManual, model.PermissionAcceptEdits, model.PermissionPlan:
		return true
	}
	return false
}

// employee is the stored employee id, or a 404.
func (p *Processor) employee(id string) (*model.Employee, *model.ErrorDetail) {
	if !ValidID(id) {
		return nil, errDetail(http.StatusNotFound, "No such employee")
	}
	e, err := p.Db().GetEmployee(id)
	if errors.Is(err, context.ErrNotFound) {
		return nil, errDetail(http.StatusNotFound, "No such employee")
	}
	if err != nil {
		p.OffLog.Errorf("Failed to read employee %s: %v", id, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to read the employee")
	}
	return e, nil
}

// Employee is the stored employee id (TranscriptPath included), or a 404.
func (p *Processor) Employee(id string) (*model.Employee, *model.ErrorDetail) {
	return p.employee(id)
}

// Running reports whether the employee's session exists right now.
func (p *Processor) Running(id string) bool {
	return p.office.runner.Exists(id)
}

func (p *Processor) response(e *model.Employee) model.ResponseEmployee {
	return model.NewResponseEmployee(e, p.Running(e.ID), p.Shells(e.ID))
}

func (p *Processor) ListEmployees() (*model.ResponseEmployeeList, *model.ErrorDetail) {
	list, err := p.Db().ListEmployees()
	if err != nil {
		p.OffLog.Errorf("Failed to list employees: %v", err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to list the employees")
	}
	sort.Slice(list, func(i, j int) bool {
		if !list[i].CreatedAt.Equal(list[j].CreatedAt) {
			return list[i].CreatedAt.Before(list[j].CreatedAt)
		}
		return list[i].ID < list[j].ID
	})
	out := &model.ResponseEmployeeList{
		MaxActive: p.office.cfg.MaxActive,
		Employees: make([]model.ResponseEmployee, 0, len(list)),
	}
	for _, e := range list {
		r := p.response(e)
		if r.Running {
			out.Active++
		}
		out.Employees = append(out.Employees, r)
	}
	return out, nil
}

// activeCount is how many employees' sessions run right now, except's not
// counted.
func (p *Processor) activeCount(except string) (int, error) {
	list, err := p.Db().ListEmployees()
	if err != nil {
		return 0, err
	}
	n := 0
	for _, e := range list {
		if e.ID != except && p.office.runner.Exists(e.ID) {
			n++
		}
	}
	return n, nil
}

// checkMaxActive is a 409 when office.maxActive sessions (except's not
// counted) already run (B7).
func (p *Processor) checkMaxActive(except string) *model.ErrorDetail {
	limit := p.office.cfg.MaxActive
	if limit <= 0 {
		return nil
	}
	n, err := p.activeCount(except)
	if err != nil {
		p.OffLog.Errorf("Failed to count the running employees: %v", err)
		return errDetail(http.StatusInternalServerError, "Failed to list the employees")
	}
	if n >= limit {
		return maxActiveError(limit)
	}
	return nil
}

func maxActiveError(limit int) *model.ErrorDetail {
	return errDetail(http.StatusConflict, "Too many employees at work: the limit is %d", limit)
}

func (p *Processor) GetEmployee(id string) (*model.ResponseEmployee, *model.ErrorDetail) {
	e, errD := p.employee(id)
	if errD != nil {
		return nil, errD
	}
	r := p.response(e)
	return &r, nil
}

// CreateEmployee makes the folder and the employee, then starts them. If
// the start fails the employee stays (the user can press start again) and
// the answer is a 500.
func (p *Processor) CreateEmployee(req *model.RequestCreateEmployee) (*model.ResponseEmployee, *model.ErrorDetail) {
	name := strings.TrimSpace(req.Name)
	if n := utf8.RuneCountInString(name); n < 1 || n > maxNameRunes {
		return nil, errDetail(http.StatusBadRequest, "The name must be 1–%d characters", maxNameRunes)
	}
	if !validPermissionMode(req.PermissionMode) {
		return nil, errDetail(http.StatusBadRequest, "Invalid permission mode: use manual, acceptEdits or plan")
	}
	dir, errD := ValidateFolder(p.office.cfg.Root, req.Folder)
	if errD != nil {
		return nil, errD
	}

	p.office.mu.Lock()
	defer p.office.mu.Unlock()

	if _, err := p.Db().GetEmployee(req.Folder); err == nil {
		return nil, errDetail(http.StatusConflict, "An employee with this folder already exists")
	} else if !errors.Is(err, context.ErrNotFound) {
		p.OffLog.Errorf("Failed to read employee %s: %v", req.Folder, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to read the employee")
	}
	// B7: before anything is created
	if errD := p.checkMaxActive(""); errD != nil {
		return nil, errD
	}
	// Mkdir (not MkdirAll) fails on an existing folder: never take one over
	if err := os.Mkdir(dir, 0755); err != nil {
		if errors.Is(err, os.ErrExist) {
			return nil, errDetail(http.StatusConflict, "The folder %s already exists", req.Folder)
		}
		p.OffLog.Errorf("Failed to create folder %s: %v", dir, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to create the folder")
	}

	e := &model.Employee{
		ID:             req.Folder,
		Name:           name,
		PermissionMode: req.PermissionMode,
		CreatedAt:      time.Now().UTC(),
	}
	if err := p.Db().CreateEmployee(e); err != nil {
		_ = os.Remove(dir)
		if errors.Is(err, context.ErrExists) {
			return nil, errDetail(http.StatusConflict, "An employee with this folder already exists")
		}
		p.OffLog.Errorf("Failed to save employee %s: %v", e.ID, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to save the employee")
	}
	p.OffLog.Infof("Hired %s (%s, %s)", e.ID, e.Name, e.PermissionMode)
	p.recordEvent(model.ActivityHired, e.ID, e.Name, "")
	p.notify(TopicEmployees)

	started, errD := p.startLocked(e.ID, startOptions{})
	if errD != nil {
		return nil, errDetail(http.StatusInternalServerError, "The employee was created but could not start: %s", errD.Detail)
	}
	return started, nil
}

// StartEmployee runs the employee's claude in tmux (409 if already running).
func (p *Processor) StartEmployee(id string) (*model.ResponseEmployee, *model.ErrorDetail) {
	p.office.mu.Lock()
	defer p.office.mu.Unlock()
	return p.startLocked(id, startOptions{})
}

// transcriptPath is where the transcript of e's current session is: the
// path the hooks reported, else where claude would put it.
func (p *Processor) transcriptPath(e *model.Employee) string {
	if e.SessionID == "" {
		return ""
	}
	if e.TranscriptPath != "" {
		return e.TranscriptPath
	}
	return transcriptPathFor(p.office.home, filepath.Join(p.office.cfg.Root, e.ID), e.SessionID)
}

// transcriptPathFor is where claude keeps the transcript of sessionID for a
// session started in cwd: <home>/.claude/projects/<cwd with every character
// that is not a letter or digit replaced by '-'>/<sessionID>.jsonl. Only a
// fallback: the SessionStart hook's transcript_path is the real one.
func transcriptPathFor(home, cwd, sessionID string) string {
	return filepath.Join(transcriptsDir(home), mangledPath(cwd), sessionID+".jsonl")
}

// transcriptsDir is where claude keeps its transcripts, one folder per
// working directory.
func transcriptsDir(home string) string {
	return filepath.Join(home, ".claude", "projects")
}

// mangledPath is cwd with every character that is not a letter or digit
// replaced by '-': the name of cwd's folder under transcriptsDir.
func mangledPath(cwd string) string {
	var b strings.Builder
	for _, r := range cwd {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		} else {
			b.WriteByte('-')
		}
	}
	return b.String()
}

// isTranscriptPath reports whether path (from a hook) is a transcript file
// under ~/.claude/projects. The hook token is visible inside the employee's
// session, so the backend must not trust any other file it names (start
// checks whether it exists).
func (p *Processor) isTranscriptPath(path string) bool {
	if path == "" || !filepath.IsAbs(path) || filepath.Ext(path) != ".jsonl" {
		return false
	}
	rel, err := filepath.Rel(filepath.Join(p.office.home, ".claude", "projects"), filepath.Clean(path))
	return err == nil && rel != "." && !filepath.IsAbs(rel) && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func fileExists(path string) bool {
	if path == "" {
		return false
	}
	st, err := os.Stat(path)
	return err == nil && !st.IsDir()
}

// startCommand is the claude command line for e: --resume when its session
// has a transcript, --session-id otherwise (the first start, or a start
// that ended before claude saved anything, e.g. the trust prompt answered
// No).
func (p *Processor) startCommand(claude string, e *model.Employee) []string {
	cmd := []string{claude}
	if fileExists(p.transcriptPath(e)) {
		cmd = append(cmd, "--resume", e.SessionID)
	} else {
		cmd = append(cmd, "--session-id", e.SessionID)
	}
	return append(cmd, "--permission-mode", e.PermissionMode, "--settings", p.office.settingsPath)
}

// startOptions are how startLocked starts.
type startOptions struct {
	// detail is the detail of the "started" activity
	detail string
	// ignoreMax skips the office.maxActive check (restart, or the caller
	// checked)
	ignoreMax bool
}

func (p *Processor) startLocked(id string, opts startOptions) (*model.ResponseEmployee, *model.ErrorDetail) {
	e, errD := p.employee(id)
	if errD != nil {
		return nil, errD
	}
	if p.office.runner.Exists(id) {
		return nil, errDetail(http.StatusConflict, "Already running")
	}
	if !opts.ignoreMax {
		if errD := p.checkMaxActive(id); errD != nil {
			return nil, errD
		}
	}
	if !p.office.initialized {
		return nil, errDetail(http.StatusInternalServerError, "The office is not set up")
	}
	claude, err := exec.LookPath(p.office.cfg.ClaudePath)
	if err != nil {
		p.OffLog.Errorf("claude CLI %q not found: %v", p.office.cfg.ClaudePath, err)
		return nil, errDetail(http.StatusInternalServerError, "The claude CLI was not found (office.claudePath)")
	}
	if e.SessionID == "" {
		sessionID := uuid.NewString()
		if e, err = p.Db().UpdateEmployee(id, func(e *model.Employee) error {
			e.SessionID = sessionID
			e.TranscriptPath = ""
			return nil
		}); err != nil {
			p.OffLog.Errorf("Failed to save the session ID of %s: %v", id, err)
			return nil, errDetail(http.StatusInternalServerError, "Failed to save the employee")
		}
	}

	command := p.startCommand(claude, e)
	err = p.office.runner.Start(runner.StartOptions{
		ID:      id,
		Dir:     filepath.Join(p.office.cfg.Root, id),
		Command: command,
		Env: map[string]string{
			"CLAUFICE_EMPLOYEE":   id,
			"CLAUFICE_HOOK_TOKEN": p.office.hookToken,
		},
	})
	if err != nil {
		p.OffLog.Errorf("Failed to start %s: %v", id, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to start the session")
	}
	p.OffLog.Infof("Started %s: %s", id, strings.Join(command[1:3], " "))
	if e, err = p.Db().UpdateEmployee(id, func(e *model.Employee) error {
		e.OnDuty = true
		return nil
	}); err != nil {
		p.OffLog.Errorf("Failed to mark %s on duty: %v", id, err)
		return nil, errDetail(http.StatusInternalServerError, "Started, but failed to save the employee")
	}
	p.recordEvent(model.ActivityStarted, id, e.Name, opts.detail)
	p.notify(TopicEmployees)
	r := p.response(e)
	return &r, nil
}

// Attach opens a terminal on the employee's session.
func (p *Processor) Attach(id string, cols, rows uint16) (runner.Attachment, error) {
	return p.office.runner.Attach(id, cols, rows)
}

// attachCounter counts the open terminals of each employee.
type attachCounter struct {
	mu sync.Mutex
	n  map[string]int
}

func (a *attachCounter) add(id string, delta int) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.n[id] += delta; a.n[id] <= 0 {
		delete(a.n, id)
	}
}

func (a *attachCounter) count(id string) int {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.n[id]
}

// TerminalOpened records an open terminal of employee id: the employee is
// seen (unseen cleared) and stays so while it is open. Call the returned
// func when the terminal closes.
func (p *Processor) TerminalOpened(id string) (closed func()) {
	p.office.attached.add(id, 1)
	changed := false
	if _, err := p.Db().UpdateEmployee(id, func(e *model.Employee) error {
		changed = e.Unseen
		e.Unseen = false
		return nil
	}); err != nil && !errors.Is(err, context.ErrNotFound) {
		p.OffLog.Errorf("Failed to mark %s seen: %v", id, err)
	}
	if changed {
		p.notify(TopicEmployees)
	}
	var once sync.Once
	return func() { once.Do(func() { p.office.attached.add(id, -1) }) }
}

// TerminalsOpen is how many terminals of employee id are open.
func (p *Processor) TerminalsOpen(id string) int {
	return p.office.attached.count(id)
}

// HookTokenValid reports (in constant time) whether token is the hook token.
func (p *Processor) HookTokenValid(token string) bool {
	o := p.office
	return o.hookToken != "" && subtle.ConstantTimeCompare([]byte(token), []byte(o.hookToken)) == 1
}

// eventDetail is what an employee's status shows of a hook event besides
// its name: the type and message of a Notification (what the employee needs
// from the user), the tool of a PreToolUse / PostToolUse, else nothing.
func eventDetail(h *model.HookPayload) (detail, message string) {
	switch h.HookEventName {
	case "Notification":
		return h.NotificationType, truncateRunes(strings.TrimSpace(h.Message), maxEventMessageRunes)
	case "PreToolUse", "PostToolUse":
		return h.ToolName, ""
	}
	return "", ""
}

// truncateRunes keeps the first n runes of s, followed by "…" when cut.
func truncateRunes(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n]) + "…"
}

// HandleHook records a claude hook event of employee id.
func (p *Processor) HandleHook(id string, h *model.HookPayload) *model.ErrorDetail {
	if h.HookEventName == "" {
		return errDetail(http.StatusBadRequest, "Missing hook_event_name")
	}
	if _, errD := p.employee(id); errD != nil {
		return errD
	}
	// exited: claude ended on its own while on duty (stop clears OnDuty
	// before it ends claude)
	exited := false
	e, err := p.Db().UpdateEmployee(id, func(e *model.Employee) error {
		exited = false
		switch h.HookEventName {
		case "SessionStart":
			// /clear (and --resume) give a new session ID and transcript
			if h.SessionID != "" && h.SessionID != e.SessionID {
				e.SessionID = h.SessionID
				e.TranscriptPath = ""
			}
			if p.isTranscriptPath(h.TranscriptPath) {
				e.TranscriptPath = h.TranscriptPath
			}
		case "SessionEnd":
			// reason "clear" is not the end of the work day: a SessionStart
			// follows. Any other reason: claude ended (on its own, or
			// through stop, which already cleared OnDuty)
			if h.Reason != "clear" {
				exited = e.OnDuty
				e.OnDuty = false
			}
		case "Stop", "StopFailure":
			// done: to look at, unless a terminal is open
			if p.office.attached.count(id) == 0 {
				e.Unseen = true
			}
		}
		e.LastEventDetail, e.LastEventMessage = eventDetail(h)
		e.LastEvent = h.HookEventName
		e.LastEventAt = time.Now().UTC()
		return nil
	})
	if err != nil {
		p.OffLog.Errorf("Failed to record hook %s of %s: %v", h.HookEventName, id, err)
		return errDetail(http.StatusInternalServerError, "Failed to record the event")
	}
	p.OffLog.Debugf("Hook %s of %s (source %q, reason %q, notification %q, tool %q)", h.HookEventName, id, h.Source, h.Reason, h.NotificationType, h.ToolName)

	// a pending approval answered in the terminal: its hook keeps waiting,
	// so what follows closes it
	switch h.HookEventName {
	case "PostToolUse":
		if h.ToolName != "" {
			p.closeApprovals(id, h.ToolName)
		}
	case "UserPromptSubmit", "Stop", "StopFailure", "SessionEnd":
		p.closeApprovals(id, "")
	}

	switch {
	case h.HookEventName == "Stop":
		p.recordEvent(model.ActivityFinished, id, e.Name, "")
	case h.HookEventName == "StopFailure":
		p.recordEvent(model.ActivityFailed, id, e.Name, "")
	case h.HookEventName == "SessionEnd" && exited:
		p.OffLog.Infof("%s exited on its own (%s)", id, h.Reason)
		p.recordEvent(model.ActivityExited, id, e.Name, h.Reason)
	}
	p.notify(TopicEmployees)
	return nil
}
