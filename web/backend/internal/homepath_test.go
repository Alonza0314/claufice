package internal

import (
	"path/filepath"
	"testing"
)

func TestHomePath(t *testing.T) {
	t.Setenv("HOME", "/home/someone")
	for in, want := range map[string]string{
		"~":                                   "/home/someone",
		"~/.local/share/claufice/claufice.db": filepath.Join("/home/someone", ".local/share/claufice/claufice.db"),
		"/tmp/claufice.db":                    "/tmp/claufice.db",
		"db/claufice.db":                      "db/claufice.db",
		"~other/x":                            "~other/x",
	} {
		got, err := homePath(in)
		if err != nil || got != want {
			t.Errorf("homePath(%q) = %q, %v; want %q", in, got, err, want)
		}
	}
}
