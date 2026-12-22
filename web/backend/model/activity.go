package model

import "time"

// Kinds of an ActivityEvent (the ActivityKind schema).
const (
	ActivityHired             = "hired"
	ActivityStarted           = "started"
	ActivityStopped           = "stopped"
	ActivityExited            = "exited"
	ActivityFinished          = "finished"
	ActivityFailed            = "failed"
	ActivityApprovalRequested = "approvalRequested"
	ActivityApproved          = "approved"
	ActivityDenied            = "denied"
	ActivityDismissed         = "dismissed"
	ActivityRehired           = "rehired"
	ActivityDeleted           = "deleted"
)

// ActivityEvent is one entry of the activity log, stored in the events
// bucket under ID; also the ActivityEvent schema.
type ActivityEvent struct {
	ID   int64     `json:"id"`
	At   time.Time `json:"at"`
	Kind string    `json:"kind"`
	// EmployeeID / EmployeeName are the employee's at the time
	EmployeeID   string `json:"employeeId"`
	EmployeeName string `json:"employeeName"`
	Detail       string `json:"detail"`
}

type ResponseActivityEventList struct {
	Events []*ActivityEvent `json:"events"`
}
