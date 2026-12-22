package model

import "time"

// Former is a dismissed employee, stored in the former bucket under ID.
type Former struct {
	// ID is the folder name under <office.root>/.former:
	// <EmployeeID>-<YYYYMMDD-HHMMSS>
	ID string `json:"id"`
	// EmployeeID is the folder name (and id) the employee had
	EmployeeID     string `json:"employeeId"`
	Name           string `json:"name"`
	Title          string `json:"title"`
	PermissionMode string `json:"permissionMode"`
	SessionID      string `json:"sessionId"`
	// TranscriptPath: see Employee; never sent to the browser
	TranscriptPath string    `json:"transcriptPath,omitempty"`
	CreatedAt      time.Time `json:"createdAt"`
	DismissedAt    time.Time `json:"dismissedAt"`
}

// ResponseFormer is the FormerEmployee schema of web/openapi.yaml.
type ResponseFormer struct {
	ID             string    `json:"id"`
	EmployeeID     string    `json:"employeeId"`
	Name           string    `json:"name"`
	Title          string    `json:"title"`
	PermissionMode string    `json:"permissionMode"`
	SessionID      string    `json:"sessionId"`
	CreatedAt      time.Time `json:"createdAt"`
	DismissedAt    time.Time `json:"dismissedAt"`
	// SizeBytes is the size of the folder, computed when answered
	SizeBytes int64 `json:"sizeBytes"`
	// CanRehire is whether EmployeeID and its folder are free
	CanRehire bool `json:"canRehire"`
}

// NewResponseFormer is f as answered to the browser.
func NewResponseFormer(f *Former, sizeBytes int64, canRehire bool) ResponseFormer {
	return ResponseFormer{
		ID:             f.ID,
		EmployeeID:     f.EmployeeID,
		Name:           f.Name,
		Title:          f.Title,
		PermissionMode: f.PermissionMode,
		SessionID:      f.SessionID,
		CreatedAt:      f.CreatedAt,
		DismissedAt:    f.DismissedAt,
		SizeBytes:      sizeBytes,
		CanRehire:      canRehire,
	}
}

type ResponseFormerList struct {
	Former []ResponseFormer `json:"former"`
}

// Profile is the Profile schema of web/openapi.yaml (request and answer).
type Profile struct {
	Name  string `json:"name"`
	Title string `json:"title"`
	// Instructions is the content of the employee's CLAUDE.md
	Instructions string `json:"instructions"`
}

// RequestDeleteFormer is the DeleteFormerRequest schema of web/openapi.yaml.
type RequestDeleteFormer struct {
	// Confirm must be the former employee's EmployeeID
	Confirm          string `json:"confirm"`
	PurgeTranscripts bool   `json:"purgeTranscripts"`
}
