package processor

import (
	"path/filepath"
	"strings"
	"testing"
)

func TestValidateFolder(t *testing.T) {
	root := filepath.Join(t.TempDir(), "office")
	for _, ok := range []string{"a", "bob", "team-1", "0", strings.Repeat("a", 40)} {
		dir, errD := ValidateFolder(root, ok)
		if errD != nil {
			t.Errorf("%q refused: %s", ok, errD.Detail)
			continue
		}
		if dir != filepath.Join(root, ok) {
			t.Errorf("%q: %s", ok, dir)
		}
	}
	for _, bad := range []string{"", "-a", "A", "a_b", "a.b", ".", "..", "../x", "a/b", "/abs", "a b", "é", strings.Repeat("a", 41), "a\n"} {
		if _, errD := ValidateFolder(root, bad); errD == nil || errD.HttpStatus != 400 {
			t.Errorf("%q accepted", bad)
		}
	}
}

func TestExpandHome(t *testing.T) {
	for in, want := range map[string]string{
		"~":           "/home/u",
		"~/office":    "/home/u/office",
		"/srv/x/../y": "/srv/y",
	} {
		if got, err := expandHome(in, "/home/u"); err != nil || got != want {
			t.Errorf("expandHome(%q) = %q, %v; want %q", in, got, err, want)
		}
	}
}
