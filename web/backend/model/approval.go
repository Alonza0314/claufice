package model

import "time"

// ResponseApproval is the Approval schema of web/openapi.yaml: a
// PermissionRequest hook waiting for an answer.
type ResponseApproval struct {
	ID           string `json:"id"`
	EmployeeID   string `json:"employeeId"`
	EmployeeName string `json:"employeeName"`
	ToolName     string `json:"toolName"`
	// Summary is one line (the Bash command, the file path, ...); may be ""
	Summary string `json:"summary"`
	// ToolInput is the tool's input as indented JSON, at most 16 KB
	ToolInput string    `json:"toolInput"`
	CreatedAt time.Time `json:"createdAt"`
	ExpiresAt time.Time `json:"expiresAt"`
}

type ResponseApprovalList struct {
	Approvals []ResponseApproval `json:"approvals"`
}

// Decisions of an approval.
const (
	DecisionAllow = "allow"
	DecisionDeny  = "deny"
)

// RequestApprovalDecision is the ApprovalDecision schema.
type RequestApprovalDecision struct {
	Decision string `json:"decision"`
	// Message is why it was denied (deny only), at most 500 characters
	Message string `json:"message"`
}

// PermissionHookOutput is what the PermissionRequest hook prints for
// claude when the user decided on the web.
type PermissionHookOutput struct {
	HookSpecificOutput PermissionHookSpecific `json:"hookSpecificOutput"`
}

type PermissionHookSpecific struct {
	HookEventName string             `json:"hookEventName"`
	Decision      PermissionDecision `json:"decision"`
}

type PermissionDecision struct {
	Behavior string `json:"behavior"`
	Message  string `json:"message,omitempty"`
}
