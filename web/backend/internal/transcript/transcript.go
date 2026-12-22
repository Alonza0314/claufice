// Package transcript turns a claude CLI transcript (the session's JSONL
// file under ~/.claude/projects) into chat bubbles.
//
// The JSONL format is claude's own and may change between CLI versions:
// unknown line types and content blocks are skipped, never an error.
//
// Parsing rules:
//   - only lines of type "user" / "assistant" that are not sidechains count;
//   - user lines marked isMeta, isCompactSummary or isVisibleInTranscriptOnly
//     are internal (system reminders, skill expansions, peer agent messages,
//     the compaction summary) and skipped;
//   - a user string that is a slash command wrapper becomes "/name args";
//     other injected wrappers (command output, task notifications, artifact
//     comments, system reminders) and "[Request interrupted by user...]"
//     markers are skipped;
//   - tool_result blocks become role "tool" messages with truncated output;
//   - assistant text / tool_use blocks become role "assistant" messages;
//     thinking and unknown blocks are skipped.
package transcript

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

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

const (
	// maxResultRunes is how much of a tool result is kept
	maxResultRunes = 2000
	// maxSummaryRunes is the length of a tool_use summary
	maxSummaryRunes = 120
)

const (
	roleUser      = "user"
	roleAssistant = "assistant"
	roleTool      = "tool"

	kindText       = "text"
	kindToolUse    = "tool_use"
	kindToolResult = "tool_result"
)

// line is the part of a transcript line this package reads.
type line struct {
	Type                      string          `json:"type"`
	UUID                      string          `json:"uuid"`
	Timestamp                 string          `json:"timestamp"`
	IsSidechain               bool            `json:"isSidechain"`
	IsMeta                    bool            `json:"isMeta"`
	IsCompactSummary          bool            `json:"isCompactSummary"`
	IsVisibleInTranscriptOnly bool            `json:"isVisibleInTranscriptOnly"`
	Message                   json.RawMessage `json:"message"`
}

type message struct {
	Role    string          `json:"role"`
	Content json.RawMessage `json:"content"`
}

type block struct {
	Type      string          `json:"type"`
	Text      string          `json:"text"`
	Name      string          `json:"name"`
	Input     json.RawMessage `json:"input"`
	Content   json.RawMessage `json:"content"`
	IsError   bool            `json:"is_error"`
	ToolUseID string          `json:"tool_use_id"`
}

// injectedPrefixes start user strings that claude (not the person) wrote.
var injectedPrefixes = []string{
	"<local-command-stdout>",
	"<local-command-stderr>",
	"<local-command-caveat>",
	"<system-reminder>",
	"<task-notification>",
	"<agent-message",
	"<artifact-content-authored-by-",
	"<user-prompt-submit-hook>",
	"[Request interrupted by user",
}

var (
	commandNameRe = regexp.MustCompile(`(?s)<command-name>(.*?)</command-name>`)
	commandArgsRe = regexp.MustCompile(`(?s)<command-args>(.*?)</command-args>`)
)

// ParseLine turns one JSONL line into zero or more chat messages.
func ParseLine(raw []byte) []ChatMessage {
	var l line
	if err := json.Unmarshal(raw, &l); err != nil {
		return nil
	}
	if (l.Type != roleUser && l.Type != roleAssistant) || l.IsSidechain || len(l.Message) == 0 {
		return nil
	}
	if l.Type == roleUser && (l.IsMeta || l.IsCompactSummary || l.IsVisibleInTranscriptOnly) {
		return nil
	}
	var m message
	if err := json.Unmarshal(l.Message, &m); err != nil {
		return nil
	}

	var out []ChatMessage
	if l.Type == roleUser {
		out = userMessages(m.Content)
	} else {
		out = assistantMessages(m.Content)
	}

	ts, err := time.Parse(time.RFC3339Nano, l.Timestamp)
	if err != nil {
		ts = time.Time{}
	}
	for i := range out {
		out[i].ID = l.UUID
		if i > 0 {
			out[i].ID = fmt.Sprintf("%s#%d", l.UUID, i)
		}
		out[i].Timestamp = ts
	}
	return out
}

// userMessages handles the content of a user line: a typed string or blocks.
func userMessages(content json.RawMessage) []ChatMessage {
	var s string
	if json.Unmarshal(content, &s) == nil {
		if text, ok := userText(s); ok {
			return []ChatMessage{{Role: roleUser, Kind: kindText, Text: text}}
		}
		return nil
	}
	var blocks []block
	if json.Unmarshal(content, &blocks) != nil {
		return nil
	}
	var out []ChatMessage
	for _, b := range blocks {
		switch b.Type {
		case "text":
			if text, ok := userText(b.Text); ok {
				out = append(out, ChatMessage{Role: roleUser, Kind: kindText, Text: text})
			}
		case "tool_result":
			out = append(out, ChatMessage{
				Role:    roleTool,
				Kind:    kindToolResult,
				Text:    truncate(resultText(b.Content), maxResultRunes),
				IsError: b.IsError,
			})
		}
	}
	return out
}

// userText is what to show for a user string, false when it is not the
// person's own words.
func userText(s string) (string, bool) {
	trimmed := strings.TrimSpace(s)
	if trimmed == "" {
		return "", false
	}
	if m := commandNameRe.FindStringSubmatch(trimmed); m != nil && strings.HasPrefix(trimmed, "<command-") {
		name := strings.TrimSpace(m[1])
		if name == "" {
			return "", false
		}
		if !strings.HasPrefix(name, "/") {
			name = "/" + name
		}
		if a := commandArgsRe.FindStringSubmatch(trimmed); a != nil {
			if args := strings.TrimSpace(a[1]); args != "" {
				name += " " + args
			}
		}
		return name, true
	}
	for _, p := range injectedPrefixes {
		if strings.HasPrefix(trimmed, p) {
			return "", false
		}
	}
	return s, true
}

// resultText flattens a tool_result's content: a string or an array of
// blocks (text, image, ...).
func resultText(content json.RawMessage) string {
	if len(content) == 0 {
		return ""
	}
	var s string
	if json.Unmarshal(content, &s) == nil {
		return s
	}
	var blocks []block
	if json.Unmarshal(content, &blocks) != nil {
		return ""
	}
	parts := make([]string, 0, len(blocks))
	for _, b := range blocks {
		switch b.Type {
		case "text":
			parts = append(parts, b.Text)
		case "image":
			parts = append(parts, "[image]")
		case "document":
			parts = append(parts, "[document]")
		}
	}
	return strings.Join(parts, "\n")
}

// assistantMessages handles the blocks of an assistant line.
func assistantMessages(content json.RawMessage) []ChatMessage {
	var blocks []block
	if json.Unmarshal(content, &blocks) != nil {
		var s string
		if json.Unmarshal(content, &s) == nil && strings.TrimSpace(s) != "" {
			return []ChatMessage{{Role: roleAssistant, Kind: kindText, Text: s}}
		}
		return nil
	}
	var out []ChatMessage
	for _, b := range blocks {
		switch b.Type {
		case "text":
			if strings.TrimSpace(b.Text) == "" {
				continue
			}
			out = append(out, ChatMessage{Role: roleAssistant, Kind: kindText, Text: b.Text})
		case "tool_use":
			out = append(out, ChatMessage{
				Role:     roleAssistant,
				Kind:     kindToolUse,
				ToolName: b.Name,
				Text:     toolSummary(b.Name, b.Input),
			})
		}
	}
	return out
}

// summaryKeys is, per tool, the input fields tried in order for its summary.
var summaryKeys = map[string][]string{
	"Bash":         {"description", "command"},
	"Monitor":      {"description", "command"},
	"Read":         {"file_path"},
	"Edit":         {"file_path"},
	"MultiEdit":    {"file_path"},
	"Write":        {"file_path"},
	"NotebookEdit": {"notebook_path"},
	"Grep":         {"pattern"},
	"Glob":         {"pattern"},
	"Agent":        {"description"},
	"Task":         {"description"},
	"WebFetch":     {"url"},
	"WebSearch":    {"query"},
	"Skill":        {"skill"},
}

// toolSummary is a one-line description of a tool call.
func toolSummary(name string, input json.RawMessage) string {
	if keys, ok := summaryKeys[name]; ok {
		var fields map[string]any
		if json.Unmarshal(input, &fields) == nil {
			for _, k := range keys {
				if v, ok := fields[k].(string); ok && strings.TrimSpace(v) != "" {
					return truncate(firstLine(v), maxSummaryRunes)
				}
			}
		}
	}
	var buf bytes.Buffer
	if len(input) == 0 || json.Compact(&buf, input) != nil {
		return ""
	}
	return truncate(firstLine(buf.String()), maxSummaryRunes)
}

func firstLine(s string) string {
	s = strings.TrimSpace(s)
	if i := strings.IndexByte(s, '\n'); i >= 0 {
		return strings.TrimSpace(s[:i])
	}
	return s
}

// truncate keeps at most n runes of s, appending "…" when it cut.
func truncate(s string, n int) string {
	count := 0
	for i := range s {
		if count == n {
			return s[:i] + "…"
		}
		count++
	}
	return s
}

// ReadFrom parses the complete lines of the file at path that start at
// byte offset, and returns their messages and the offset just past the last
// complete line (a partial last line is left for the next call). A missing
// file is no error: no messages, offset unchanged. If the file is shorter
// than offset (replaced or truncated), it is read again from 0 and reset
// is true.
func ReadFrom(path string, offset int64) (messages []ChatMessage, next int64, reset bool, err error) {
	f, err := os.Open(path)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return nil, offset, false, nil
		}
		return nil, offset, false, err
	}
	defer func() { _ = f.Close() }()

	info, err := f.Stat()
	if err != nil {
		return nil, offset, false, err
	}
	if offset < 0 || info.Size() < offset {
		offset = 0
		reset = true
	}
	if _, err := f.Seek(offset, io.SeekStart); err != nil {
		return nil, offset, reset, err
	}

	next = offset
	r := bufio.NewReaderSize(f, 64*1024)
	for {
		raw, readErr := r.ReadBytes('\n')
		if readErr == nil {
			next += int64(len(raw))
			messages = append(messages, ParseLine(raw)...)
			continue
		}
		if readErr == io.EOF {
			// raw is a partial last line: leave it for the next call
			return messages, next, reset, nil
		}
		return messages, next, reset, readErr
	}
}

// PathFor is where claude keeps the transcript of sessionID for a session
// started in cwd: <home>/.claude/projects/<cwd with every character that is
// not a letter or digit replaced by '-'>/<sessionID>.jsonl. Only a fallback:
// the SessionStart hook's transcript_path is the real one.
func PathFor(home, cwd, sessionID string) string {
	var b strings.Builder
	for _, r := range cwd {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		} else {
			b.WriteByte('-')
		}
	}
	return filepath.Join(home, ".claude", "projects", b.String(), sessionID+".jsonl")
}
