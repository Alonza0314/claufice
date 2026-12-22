// Package transcript turns a claude CLI transcript (the session's JSONL
// file under ~/.claude/projects) into chat bubbles.
//
// The JSONL format is claude's own and may change between CLI versions:
// unknown line types and content blocks are skipped, never an error.
package transcript

import "time"

// ChatMessage is one bubble of the chat feed (the ChatMessage schema of
// web/openapi.yaml).
type ChatMessage struct {
	// ID is the transcript line's uuid; "#<n>" is appended when one line
	// gives several messages (n counts from 1 for the second one)
	ID string `json:"id"`
	// Role is "user", "assistant" or "tool"
	Role string `json:"role"`
	// Kind is "text", "tool_use" or "tool_result"
	Kind string `json:"kind"`
	// Text is the text; for tool_use a one-line summary of the call, for
	// tool_result the (truncated) output
	Text      string    `json:"text"`
	ToolName  string    `json:"toolName,omitempty"`
	IsError   bool      `json:"isError,omitempty"`
	Timestamp time.Time `json:"timestamp"`
}

// ParseLine turns one JSONL line into zero or more chat messages.
func ParseLine(line []byte) []ChatMessage {
	// TODO(transcript agent)
	return nil
}

// ReadFrom parses the complete lines of the file at path that start at
// byte offset, and returns their messages and the offset just past the last
// complete line (a partial last line is left for the next call). A missing
// file is no error: no messages, offset unchanged. If the file is shorter
// than offset (replaced or truncated), it is read again from 0 and reset
// is true.
func ReadFrom(path string, offset int64) (messages []ChatMessage, next int64, reset bool, err error) {
	// TODO(transcript agent)
	return nil, offset, false, nil
}

// PathFor is where claude keeps the transcript of sessionID for a session
// started in cwd: <home>/.claude/projects/<cwd with every character that is
// not a letter or digit replaced by '-'>/<sessionID>.jsonl. Only a fallback:
// the SessionStart hook's transcript_path is the real one.
func PathFor(home, cwd, sessionID string) string {
	// TODO(transcript agent)
	return ""
}
