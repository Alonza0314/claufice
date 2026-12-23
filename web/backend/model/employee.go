package model

import (
	"encoding/json"
	"time"
)

// Permission modes an employee's claude session can run in (never
// bypassPermissions).
const (
	PermissionManual      = "manual"
	PermissionAcceptEdits = "acceptEdits"
	PermissionPlan        = "plan"
)

// Employee is one employee, stored in the employees bucket under ID.
type Employee struct {
	// ID is the folder name under office.root and the tmux session name
	ID string `json:"id"`
	// Name is the display name, 1–40 characters
	Name string `json:"name"`
	// Title is the job title shown on the seat, at most 40 characters
	Title string `json:"title"`
	// PermissionMode is manual, acceptEdits or plan
	PermissionMode string `json:"permissionMode"`
	// SessionID is the current claude session ID; "" before the first start
	SessionID string `json:"sessionId"`
	// TranscriptPath is the transcript_path the hooks reported; never sent
	// to the browser (the DB stores it apart, see internal/context)
	TranscriptPath string `json:"-"`
	LastEvent      string `json:"lastEvent"`
	// LastEventDetail is the notification_type of a Notification, the
	// tool_name of a PreToolUse / PostToolUse, else ""
	LastEventDetail string `json:"lastEventDetail"`
	// LastEventMessage is the message of a Notification, else ""
	LastEventMessage string    `json:"lastEventMessage"`
	LastEventAt      time.Time `json:"lastEventAt"`
	// OnDuty is whether the employee should be at work: set by start,
	// cleared by stop, dismiss and claude ending on its own
	OnDuty bool `json:"onDuty"`
	// Unseen is set by Stop / StopFailure while no terminal of the
	// employee is open, cleared when one opens
	Unseen    bool      `json:"unseen"`
	CreatedAt time.Time `json:"createdAt"`
}

// ResponseEmployee is the Employee schema of web/openapi.yaml.
type ResponseEmployee struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Title          string `json:"title"`
	PermissionMode string `json:"permissionMode"`
	SessionID      string `json:"sessionId"`
	LastEvent      string `json:"lastEvent"`
	// LastEventDetail / LastEventMessage: see Employee
	LastEventDetail  string     `json:"lastEventDetail"`
	LastEventMessage string     `json:"lastEventMessage"`
	LastEventAt      *time.Time `json:"lastEventAt,omitempty"`
	// Running is whether the tmux session exists right now (asked from
	// tmux, never stored)
	Running bool `json:"running"`
	// OnDuty: see Employee. OnDuty without Running means claude ended
	// unexpectedly
	OnDuty bool `json:"onDuty"`
	// Unseen: see Employee
	Unseen bool `json:"unseen"`
	// Shells are the numbers of the employee's open shells, smallest first
	// (asked from tmux, never stored)
	Shells    []int     `json:"shells"`
	CreatedAt time.Time `json:"createdAt"`
}

// NewResponseEmployee is e as answered to the browser.
func NewResponseEmployee(e *Employee, running bool, shells []int) ResponseEmployee {
	r := ResponseEmployee{
		ID:               e.ID,
		Name:             e.Name,
		Title:            e.Title,
		PermissionMode:   e.PermissionMode,
		SessionID:        e.SessionID,
		LastEvent:        e.LastEvent,
		LastEventDetail:  e.LastEventDetail,
		LastEventMessage: e.LastEventMessage,
		Running:          running,
		OnDuty:           e.OnDuty,
		Shells:           shells,
		Unseen:           e.Unseen,
		CreatedAt:        e.CreatedAt,
	}
	if !e.LastEventAt.IsZero() {
		t := e.LastEventAt
		r.LastEventAt = &t
	}
	return r
}

type ResponseEmployeeList struct {
	// MaxActive is office.maxActive (0 = no limit)
	MaxActive int `json:"maxActive"`
	// Active is how many sessions run right now
	Active    int                `json:"active"`
	Employees []ResponseEmployee `json:"employees"`
}

type RequestCreateEmployee struct {
	Name           string `json:"name"`
	Folder         string `json:"folder"`
	PermissionMode string `json:"permissionMode"`
}

// HookPayload is the part of a claude hook's JSON input the backend reads.
type HookPayload struct {
	HookEventName    string `json:"hook_event_name"`
	SessionID        string `json:"session_id"`
	TranscriptPath   string `json:"transcript_path"`
	Cwd              string `json:"cwd"`
	Source           string `json:"source"`
	Reason           string `json:"reason"`
	NotificationType string `json:"notification_type"`
	Message          string `json:"message"`
	ToolName         string `json:"tool_name"`
	// ToolInput is the tool's input (PermissionRequest, PreToolUse, ...)
	ToolInput json.RawMessage `json:"tool_input"`
}

// ResponseShell is the Shell schema of web/openapi.yaml.
type ResponseShell struct {
	Number int `json:"number"`
}
