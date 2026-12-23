package processor

import (
	"backend/model"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	// DefaultApprovalTimeout is how long a PermissionRequest hook waits for
	// the web (the hook's curl gives up at 600 s, claude at 610 s)
	DefaultApprovalTimeout = 590 * time.Second

	maxApprovalsPerEmployee = 20
	maxApprovals            = 200

	maxSummaryRunes      = 300
	maxToolInputBytes    = 16 * 1024
	maxDenyMessageRunes  = 500
	defaultDenyMessage   = "The user denied this in Claude Office."
	approvalGoneMessage  = "This approval was already answered or has expired"
	permissionHookEvent  = "PermissionRequest"
	permissionDecidedEvt = "PermissionDecided"
)

var approvalIDPattern = regexp.MustCompile(`^[0-9a-f]{16}$`)

// terminalOnlyTools are answered in the terminal only: their dialog picks
// an answer or a plan, which allow / deny cannot say.
var terminalOnlyTools = map[string]bool{"AskUserQuestion": true, "ExitPlanMode": true}

// pendingApproval is a PermissionRequest hook waiting for an answer.
type pendingApproval struct {
	model.ResponseApproval
	// result gets the answer once, from whoever removed it from the store
	result chan *model.PermissionDecision
}

// approvalStore holds the pending approvals, oldest first (memory only).
type approvalStore struct {
	mu      sync.Mutex
	list    []*pendingApproval
	timeout time.Duration
}

func newApprovalStore() *approvalStore {
	return &approvalStore{timeout: DefaultApprovalTimeout}
}

// SetApprovalTimeout changes how long a PermissionRequest hook waits (tests
// shrink it).
func (p *Processor) SetApprovalTimeout(d time.Duration) {
	s := p.office.approvals
	s.mu.Lock()
	defer s.mu.Unlock()
	s.timeout = d
}

// removeLocked takes match out of the list; whoever removed it answers it.
func (s *approvalStore) removeLocked(match func(a *pendingApproval) bool, oldestOnly bool) []*pendingApproval {
	var removed []*pendingApproval
	kept := s.list[:0]
	for _, a := range s.list {
		if match(a) && (!oldestOnly || len(removed) == 0) {
			removed = append(removed, a)
			continue
		}
		kept = append(kept, a)
	}
	clear(s.list[len(kept):])
	s.list = kept
	return removed
}

func (s *approvalStore) remove(match func(a *pendingApproval) bool, oldestOnly bool) []*pendingApproval {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.removeLocked(match, oldestOnly)
}

// closeApprovals sends the pending approvals of employee id back to the
// terminal (their hooks answer nothing): only the oldest of tool if tool is
// not "", else all of them.
func (p *Processor) closeApprovals(id, tool string) {
	removed := p.office.approvals.remove(func(a *pendingApproval) bool {
		return a.EmployeeID == id && (tool == "" || a.ToolName == tool)
	}, tool != "")
	for _, a := range removed {
		a.result <- nil
	}
	if len(removed) > 0 {
		p.OffLog.Debugf("Closed %d pending approval(s) of %s", len(removed), id)
		p.notify(TopicApprovals)
	}
}

func newApprovalID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// oneLine is s on one line: every run of whitespace with a line break
// becomes one space.
func oneLine(s string) string {
	return strings.Join(strings.Fields(s), " ")
}

// approvalSummary is one line about what the tool is about to do.
func approvalSummary(tool string, input json.RawMessage) string {
	var field string
	switch tool {
	case "Bash":
		field = "command"
	case "Edit", "Write", "MultiEdit":
		field = "file_path"
	case "NotebookEdit":
		field = "notebook_path"
	case "WebFetch":
		field = "url"
	case "WebSearch":
		field = "query"
	default:
		return ""
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(input, &fields) != nil {
		return ""
	}
	var value string
	if json.Unmarshal(fields[field], &value) != nil {
		return ""
	}
	return truncateRunes(oneLine(value), maxSummaryRunes)
}

// approvalToolInput is the tool input as indented JSON, at most 16 KB
// (cut on a character boundary, then "…").
func approvalToolInput(input json.RawMessage) string {
	if len(bytes.TrimSpace(input)) == 0 {
		return ""
	}
	var out bytes.Buffer
	text := string(input)
	if json.Indent(&out, input, "", "  ") == nil {
		text = out.String()
	}
	if len(text) <= maxToolInputBytes {
		return text
	}
	cut := maxToolInputBytes - len("…")
	for cut > 0 && !utf8.RuneStart(text[cut]) {
		cut--
	}
	return text[:cut] + "…"
}

// HandlePermissionRequest is the PermissionRequest hook of employee id: it
// waits until the user decides on the web (the decision for claude), or
// the approval is closed, expires or ctx ends (nil: claude keeps asking in
// the terminal).
func (p *Processor) HandlePermissionRequest(ctx context.Context, id string, h *model.HookPayload) (*model.PermissionHookOutput, *model.ErrorDetail) {
	e, errD := p.employee(id)
	if errD != nil {
		return nil, errD
	}
	if h.ToolName == "" || terminalOnlyTools[h.ToolName] {
		return nil, nil
	}

	store := p.office.approvals
	now := time.Now().UTC()
	a := &pendingApproval{
		ResponseApproval: model.ResponseApproval{
			ID:           newApprovalID(),
			EmployeeID:   id,
			EmployeeName: e.Name,
			ToolName:     h.ToolName,
			Summary:      approvalSummary(h.ToolName, h.ToolInput),
			ToolInput:    approvalToolInput(h.ToolInput),
			CreatedAt:    now,
		},
		result: make(chan *model.PermissionDecision, 1),
	}

	store.mu.Lock()
	timeout := store.timeout
	a.ExpiresAt = now.Add(timeout)
	mine := 0
	for _, other := range store.list {
		if other.EmployeeID == id {
			mine++
		}
	}
	if mine >= maxApprovalsPerEmployee || len(store.list) >= maxApprovals {
		store.mu.Unlock()
		p.OffLog.Warnf("Too many pending approvals: %s asks in the terminal only", id)
		return nil, nil
	}
	store.list = append(store.list, a)
	store.mu.Unlock()

	if _, err := p.Db().UpdateEmployee(id, func(e *model.Employee) error {
		e.LastEvent = permissionHookEvent
		e.LastEventDetail = h.ToolName
		e.LastEventMessage = a.Summary
		e.LastEventAt = now
		return nil
	}); err != nil {
		p.OffLog.Errorf("Failed to record the permission request of %s: %v", id, err)
	}
	detail := h.ToolName
	if a.Summary != "" {
		detail += ": " + a.Summary
	}
	p.OffLog.Infof("%s asks to use %s (approval %s)", id, detail, a.ID)
	p.recordEvent(model.ActivityApprovalRequested, id, e.Name, detail)
	p.notify(TopicEmployees, TopicApprovals)

	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case d := <-a.result:
		if d == nil {
			return nil, nil
		}
		return &model.PermissionHookOutput{HookSpecificOutput: model.PermissionHookSpecific{
			HookEventName: permissionHookEvent,
			Decision:      *d,
		}}, nil
	case <-timer.C:
	case <-ctx.Done():
	}
	// expired, or the hook went away: take it out, unless someone else
	// just did (then their answer is in a.result, and it is too late)
	if removed := store.remove(func(x *pendingApproval) bool { return x == a }, true); len(removed) > 0 {
		p.notify(TopicApprovals)
	}
	return nil, nil
}

// ListApprovals is the pending approvals, oldest first.
func (p *Processor) ListApprovals() *model.ResponseApprovalList {
	s := p.office.approvals
	s.mu.Lock()
	defer s.mu.Unlock()
	out := &model.ResponseApprovalList{Approvals: make([]model.ResponseApproval, 0, len(s.list))}
	for _, a := range s.list {
		out.Approvals = append(out.Approvals, a.ResponseApproval)
	}
	return out
}

// DecideApproval answers a pending approval from the web; 404 when it is
// gone (answered in the terminal, expired, closed).
func (p *Processor) DecideApproval(approvalID string, req *model.RequestApprovalDecision) *model.ErrorDetail {
	if req.Decision != model.DecisionAllow && req.Decision != model.DecisionDeny {
		return errDetail(http.StatusBadRequest, "decision must be allow or deny")
	}
	message := strings.TrimSpace(req.Message)
	if utf8.RuneCountInString(message) > maxDenyMessageRunes {
		return errDetail(http.StatusBadRequest, "The message must be at most %d characters", maxDenyMessageRunes)
	}
	if !approvalIDPattern.MatchString(approvalID) {
		return errDetail(http.StatusNotFound, approvalGoneMessage)
	}
	removed := p.office.approvals.remove(func(a *pendingApproval) bool { return a.ID == approvalID }, true)
	if len(removed) == 0 {
		return errDetail(http.StatusNotFound, approvalGoneMessage)
	}
	a := removed[0]
	d := &model.PermissionDecision{Behavior: req.Decision}
	kind := model.ActivityApproved
	if req.Decision == model.DecisionDeny {
		kind = model.ActivityDenied
		d.Message = message
		if d.Message == "" {
			d.Message = defaultDenyMessage
		}
	}
	a.result <- d

	if _, err := p.Db().UpdateEmployee(a.EmployeeID, func(e *model.Employee) error {
		e.LastEvent = permissionDecidedEvt
		e.LastEventDetail = req.Decision
		e.LastEventMessage = ""
		e.LastEventAt = time.Now().UTC()
		return nil
	}); err != nil {
		p.OffLog.Errorf("Failed to record the decision on %s: %v", a.EmployeeID, err)
	}
	p.OffLog.Infof("%s: %s %s on the web (approval %s)", a.EmployeeID, req.Decision, a.ToolName, a.ID)
	p.recordEvent(kind, a.EmployeeID, a.EmployeeName, a.ToolName)
	p.notify(TopicEmployees, TopicApprovals)
	return nil
}
