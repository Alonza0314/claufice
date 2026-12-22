package transcript

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

var ts = time.Date(2026, 1, 2, 3, 4, 5, 678000000, time.UTC)

const tsJSON = `"2026-01-02T03:04:05.678Z"`

func userLine(uuid, extra, content string) string {
	return `{"parentUuid":null,"isSidechain":false,"type":"user","uuid":"` + uuid + `","timestamp":` + tsJSON +
		extra + `,"message":{"role":"user","content":` + content + `}}`
}

func assistantLine(uuid, extra, content string) string {
	return `{"parentUuid":"p","isSidechain":false,"type":"assistant","uuid":"` + uuid + `","timestamp":` + tsJSON +
		extra + `,"message":{"model":"m","id":"msg_1","type":"message","role":"assistant","content":` + content + `}}`
}

func TestParseLine(t *testing.T) {
	long := strings.Repeat("é", 2500)
	tests := []struct {
		name string
		line string
		want []ChatMessage
	}{
		{
			name: "typed prompt",
			line: userLine("u1", `,"promptSource":"typed"`, `"hello there"`),
			want: []ChatMessage{{ID: "u1", Role: "user", Kind: "text", Text: "hello there", Timestamp: ts}},
		},
		{
			name: "user text blocks",
			line: userLine("u2", "", `[{"type":"text","text":"from blocks"}]`),
			want: []ChatMessage{{ID: "u2", Role: "user", Kind: "text", Text: "from blocks", Timestamp: ts}},
		},
		{
			name: "meta user line",
			line: userLine("u3", `,"isMeta":true`, `"<system-reminder>x</system-reminder>"`),
		},
		{
			name: "compact summary",
			line: userLine("u4", `,"isCompactSummary":true,"isVisibleInTranscriptOnly":true`, `"summary"`),
		},
		{
			name: "slash command",
			line: userLine("u5", "", `"<command-name>/model</command-name>\n<command-message>model</command-message>\n<command-args>opus</command-args>"`),
			want: []ChatMessage{{ID: "u5", Role: "user", Kind: "text", Text: "/model opus", Timestamp: ts}},
		},
		{
			name: "slash command message first, no slash",
			line: userLine("u6", "", `"<command-message>clear</command-message>\n<command-name>clear</command-name>\n<command-args></command-args>"`),
			want: []ChatMessage{{ID: "u6", Role: "user", Kind: "text", Text: "/clear", Timestamp: ts}},
		},
		{
			name: "local command stdout",
			line: userLine("u7", "", `"<local-command-stdout>done</local-command-stdout>"`),
		},
		{
			name: "task notification",
			line: userLine("u8", "", `"<task-notification>\n<task-id>1</task-id>\n</task-notification>"`),
		},
		{
			name: "interrupt marker",
			line: userLine("u9", "", `[{"type":"text","text":"[Request interrupted by user for tool use]"}]`),
		},
		{
			name: "tool result string",
			line: userLine("u10", `,"toolUseResult":{}`, `[{"tool_use_id":"t1","type":"tool_result","content":"ok output","is_error":false}]`),
			want: []ChatMessage{{ID: "u10", Role: "tool", Kind: "tool_result", Text: "ok output", Timestamp: ts}},
		},
		{
			name: "tool result blocks error",
			line: userLine("u11", "", `[{"tool_use_id":"t1","type":"tool_result","content":[{"type":"text","text":"a"},{"type":"image","source":{}},{"type":"text","text":"b"}],"is_error":true}]`),
			want: []ChatMessage{{ID: "u11", Role: "tool", Kind: "tool_result", Text: "a\n[image]\nb", IsError: true, Timestamp: ts}},
		},
		{
			name: "tool result truncated",
			line: userLine("u12", "", `[{"tool_use_id":"t1","type":"tool_result","content":"`+long+`"}]`),
			want: []ChatMessage{{ID: "u12", Role: "tool", Kind: "tool_result", Text: strings.Repeat("é", 2000) + "…", Timestamp: ts}},
		},
		{
			name: "assistant text",
			line: assistantLine("a1", "", `[{"type":"text","text":"Sure."}]`),
			want: []ChatMessage{{ID: "a1", Role: "assistant", Kind: "text", Text: "Sure.", Timestamp: ts}},
		},
		{
			name: "thinking skipped",
			line: assistantLine("a2", "", `[{"type":"thinking","thinking":"hmm","signature":"s"}]`),
		},
		{
			name: "bash with description",
			line: assistantLine("a3", "", `[{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"ls -la","description":"List files"}}]`),
			want: []ChatMessage{{ID: "a3", Role: "assistant", Kind: "tool_use", ToolName: "Bash", Text: "List files", Timestamp: ts}},
		},
		{
			name: "bash multi-line command",
			line: assistantLine("a4", "", `[{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"cd x\nmake"}}]`),
			want: []ChatMessage{{ID: "a4", Role: "assistant", Kind: "tool_use", ToolName: "Bash", Text: "cd x", Timestamp: ts}},
		},
		{
			name: "read path",
			line: assistantLine("a5", "", `[{"type":"tool_use","id":"t1","name":"Read","input":{"file_path":"/tmp/a.go","limit":5}}]`),
			want: []ChatMessage{{ID: "a5", Role: "assistant", Kind: "tool_use", ToolName: "Read", Text: "/tmp/a.go", Timestamp: ts}},
		},
		{
			name: "grep pattern",
			line: assistantLine("a6", "", `[{"type":"tool_use","id":"t1","name":"Grep","input":{"pattern":"func main"}}]`),
			want: []ChatMessage{{ID: "a6", Role: "assistant", Kind: "tool_use", ToolName: "Grep", Text: "func main", Timestamp: ts}},
		},
		{
			name: "unknown tool compact json",
			line: assistantLine("a7", "", `[{"type":"tool_use","id":"t1","name":"mcp__x__y","input":{ "a" : 1 }}]`),
			want: []ChatMessage{{ID: "a7", Role: "assistant", Kind: "tool_use", ToolName: "mcp__x__y", Text: `{"a":1}`, Timestamp: ts}},
		},
		{
			name: "multi-block id suffixes",
			line: assistantLine("a8", "", `[{"type":"thinking","thinking":"x"},{"type":"text","text":"one"},{"type":"redacted_thinking","data":"x"},{"type":"tool_use","id":"t","name":"Glob","input":{"pattern":"*.go"}},{"type":"text","text":"two"},{"type":"future_block"}]`),
			want: []ChatMessage{
				{ID: "a8", Role: "assistant", Kind: "text", Text: "one", Timestamp: ts},
				{ID: "a8#1", Role: "assistant", Kind: "tool_use", ToolName: "Glob", Text: "*.go", Timestamp: ts},
				{ID: "a8#2", Role: "assistant", Kind: "text", Text: "two", Timestamp: ts},
			},
		},
		{
			name: "sidechain skipped",
			line: `{"isSidechain":true,"type":"assistant","uuid":"s1","timestamp":` + tsJSON + `,"message":{"role":"assistant","content":[{"type":"text","text":"x"}]}}`,
		},
		{
			name: "other line type",
			line: `{"type":"attachment","uuid":"x","timestamp":` + tsJSON + `}`,
		},
		{
			name: "missing timestamp",
			line: `{"type":"user","uuid":"u13","message":{"role":"user","content":"hi"}}`,
			want: []ChatMessage{{ID: "u13", Role: "user", Kind: "text", Text: "hi"}},
		},
		{name: "malformed", line: `{"type":"user",`},
		{name: "empty", line: ``},
		{name: "wrong shapes", line: `{"type":"assistant","uuid":"x","message":{"content":{"a":1}}}`},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := ParseLine([]byte(tc.line))
			if len(got) != len(tc.want) {
				t.Fatalf("got %d messages %+v, want %d", len(got), got, len(tc.want))
			}
			for i := range got {
				if got[i] != tc.want[i] {
					t.Errorf("message %d:\n got  %+v\n want %+v", i, got[i], tc.want[i])
				}
			}
		})
	}
}

func TestToolSummaryTruncated(t *testing.T) {
	cmd := strings.Repeat("a", 300)
	got := ParseLine([]byte(assistantLine("a", "", `[{"type":"tool_use","id":"t","name":"Bash","input":{"command":"`+cmd+`"}}]`)))
	if len(got) != 1 || got[0].Text != strings.Repeat("a", 120)+"…" {
		t.Fatalf("got %+v", got)
	}
}

func TestReadFrom(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "s.jsonl")

	// missing file
	msgs, next, reset, err := ReadFrom(path, 42)
	if err != nil || msgs != nil || next != 42 || reset {
		t.Fatalf("missing: %v %v %d %v", msgs, err, next, reset)
	}

	l1 := userLine("u1", "", `"first"`) + "\n"
	l2 := `{"type":"last-prompt"}` + "\n"
	l3 := assistantLine("a1", "", `[{"type":"text","text":"second"}]`)
	half := len(l3) / 2
	if err := os.WriteFile(path, []byte(l1+l2+l3[:half]), 0o600); err != nil {
		t.Fatal(err)
	}

	msgs, next, reset, err = ReadFrom(path, 0)
	if err != nil || reset || len(msgs) != 1 || msgs[0].Text != "first" || next != int64(len(l1+l2)) {
		t.Fatalf("first read: %+v %v %d %v", msgs, err, next, reset)
	}

	// nothing new yet
	msgs, next2, _, err := ReadFrom(path, next)
	if err != nil || len(msgs) != 0 || next2 != next {
		t.Fatalf("no-op read: %+v %v %d", msgs, err, next2)
	}

	// complete the partial line
	f, err := os.OpenFile(path, os.O_APPEND|os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.WriteString(l3[half:] + "\n"); err != nil {
		t.Fatal(err)
	}
	_ = f.Close()

	msgs, next, reset, err = ReadFrom(path, next)
	if err != nil || reset || len(msgs) != 1 || msgs[0].Text != "second" || next != int64(len(l1+l2+l3)+1) {
		t.Fatalf("append read: %+v %v %d %v", msgs, err, next, reset)
	}

	// file replaced by a shorter one
	if err := os.WriteFile(path, []byte(l1), 0o600); err != nil {
		t.Fatal(err)
	}
	msgs, next, reset, err = ReadFrom(path, next)
	if err != nil || !reset || len(msgs) != 1 || msgs[0].Text != "first" || next != int64(len(l1)) {
		t.Fatalf("reset read: %+v %v %d %v", msgs, err, next, reset)
	}
}

func TestReadFromLargeLine(t *testing.T) {
	path := filepath.Join(t.TempDir(), "s.jsonl")
	big := strings.Repeat("x", 3<<20)
	content := userLine("u1", "", `[{"tool_use_id":"t","type":"tool_result","content":"`+big+`"}]`) + "\n"
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	msgs, next, _, err := ReadFrom(path, 0)
	if err != nil || len(msgs) != 1 || next != int64(len(content)) || len([]rune(msgs[0].Text)) != 2001 {
		t.Fatalf("got %d msgs, next %d, err %v", len(msgs), next, err)
	}
}

func TestPathFor(t *testing.T) {
	tests := []struct{ cwd, want string }{
		{"/home/alonza/claufice", "/h/.claude/projects/-home-alonza-claufice/sid.jsonl"},
		{"/home/a/free5gc.github.io", "/h/.claude/projects/-home-a-free5gc-github-io/sid.jsonl"},
		{"/home/a/5GC_APIs", "/h/.claude/projects/-home-a-5GC-APIs/sid.jsonl"},
		{"/srv/dir with space/é", "/h/.claude/projects/-srv-dir-with-space--/sid.jsonl"},
	}
	for _, tc := range tests {
		if got := PathFor("/h", tc.cwd, "sid"); got != tc.want {
			t.Errorf("PathFor(%q) = %q, want %q", tc.cwd, got, tc.want)
		}
	}
}
