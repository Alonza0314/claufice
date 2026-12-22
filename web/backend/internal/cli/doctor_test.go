package cli

import (
	"backend/config"
	"bytes"
	"errors"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestParseTmuxVersion(t *testing.T) {
	cases := []struct {
		in           string
		major, minor int
		wantErr      bool
	}{
		{"tmux 3.6", 3, 6, false},
		{"tmux 3.3a", 3, 3, false},
		{"tmux next-3.5", 3, 5, false},
		{"tmux 3.2", 3, 2, false},
		{"tmux 2.9a", 2, 9, false},
		{"tmux 10.12", 10, 12, false},
		{"tmux master", 0, 0, true},
		{"", 0, 0, true},
	}
	for _, c := range cases {
		major, minor, err := ParseTmuxVersion(c.in)
		if (err != nil) != c.wantErr || major != c.major || minor != c.minor {
			t.Errorf("ParseTmuxVersion(%q) = %d, %d, %v; want %d, %d, err %v", c.in, major, minor, err, c.major, c.minor, c.wantErr)
		}
	}
}

func levels(rs []Result) []Level {
	var ls []Level
	for _, r := range rs {
		ls = append(ls, r.Level)
	}
	return ls
}

func TestSecurityChecks(t *testing.T) {
	mk := func(user, pass, secret string) *config.Config {
		c := &config.Config{}
		c.Backend.Username, c.Backend.Password, c.Backend.JWT.Secret, c.Backend.Port = user, pass, secret, 8888
		return c
	}
	cases := []struct {
		name string
		cfg  *config.Config
		want []Level
	}{
		{"defaults", mk("admin", "0000", "claufice"), []Level{LevelWarn, LevelWarn, LevelWarn}},
		{"short secret", mk("boss", "s3cret!", "0123456789abcde"), []Level{LevelOK, LevelWarn, LevelWarn}},
		{"admin with other password", mk("admin", "long-pass", "0123456789abcdef"), []Level{LevelOK, LevelOK, LevelWarn}},
		{"good", mk("boss", "s3cret!", "0123456789abcdef0123"), []Level{LevelOK, LevelOK, LevelWarn}},
	}
	for _, c := range cases {
		rs := SecurityChecks(c.cfg)
		got := levels(rs)
		if len(got) != len(c.want) {
			t.Fatalf("%s: got %v", c.name, rs)
		}
		for i := range got {
			if got[i] != c.want[i] {
				t.Errorf("%s: result %d = %v (%s), want %v", c.name, i, got[i], rs[i].Message, c.want[i])
			}
		}
		// the last line is always the bind reminder
		if !strings.Contains(rs[len(rs)-1].Message, "Tailscale") {
			t.Errorf("%s: no bind reminder: %v", c.name, rs[len(rs)-1])
		}
	}
}

const testConfig = `backend:
  username: "boss"
  password: "s3cret!"
  port: 18889
  jwt:
    secret: "0123456789abcdef0123"
    expiresIn: 15m
  db:
    type: "bbolt"
    path: "/tmp/x.db"
  frontendFilePath: "%s"
office:
  root: "~/office"
  dataDir: "~/data"
logger:
  level: "info"
`

func writeConfig(t *testing.T, dir string) string {
	t.Helper()
	front := filepath.Join(dir, "front")
	if err := os.MkdirAll(front, 0755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "config.yaml")
	if err := os.WriteFile(path, []byte(strings.Replace(testConfig, "%s", front, 1)), 0600); err != nil {
		t.Fatal(err)
	}
	return path
}

// healthyExec is a host where everything is fine.
func healthyExec() *fakeExec {
	return &fakeExec{
		paths: map[string]string{
			"tmux": "/usr/bin/tmux", "claude": "/home/u/.local/bin/claude",
			"systemctl": "/usr/bin/systemctl", "loginctl": "/usr/bin/loginctl",
		},
		results: map[string]fakeResult{
			"/usr/bin/tmux -V":                                        {stdout: "tmux 3.3a\n"},
			"/home/u/.local/bin/claude --version":                     {stdout: "2.1.355 (Claude Code)\n"},
			"/home/u/.local/bin/claude auth status":                   {stdout: `{"loggedIn": true, "authMethod": "claude.ai", "email": "secret@example.com"}`},
			"/usr/bin/systemctl --user is-system-running":             {stdout: "degraded\n", err: errors.New("exit status 1")},
			"/usr/bin/loginctl show-user u --property=Linger --value": {stdout: "yes\n"},
		},
	}
}

func freeListen(network, addr string) (net.Listener, error) {
	return net.Listen("tcp", "127.0.0.1:0")
}

func runDoctor(t *testing.T, fe *fakeExec, listen func(string, string) (net.Listener, error)) (bool, string) {
	t.Helper()
	dir := t.TempDir()
	var out bytes.Buffer
	d := &Doctor{Exec: fe, Out: &out, Home: dir, User: "u", Listen: listen}
	return d.Run(writeConfig(t, dir)), out.String()
}

func TestDoctorHealthy(t *testing.T) {
	passed, out := runDoctor(t, healthyExec(), freeListen)
	if !passed {
		t.Fatalf("doctor failed:\n%s", out)
	}
	for _, want := range []string{"tmux 3.3a", "2.1.355", "authMethod: claude.ai", "systemd user manager: degraded", "linger 已開啟", "port 18889 可以綁定"} {
		if !strings.Contains(out, want) {
			t.Errorf("output lacks %q:\n%s", want, out)
		}
	}
	if strings.Contains(out, "secret@example.com") {
		t.Errorf("doctor printed the email:\n%s", out)
	}
	if strings.Contains(out, "[FAIL]") {
		t.Errorf("unexpected FAIL:\n%s", out)
	}
}

func TestDoctorFailures(t *testing.T) {
	cases := []struct {
		name   string
		change func(fe *fakeExec)
		want   string
		failed bool
	}{
		{"old tmux", func(fe *fakeExec) { fe.results["/usr/bin/tmux -V"] = fakeResult{stdout: "tmux 3.1c\n"} }, "[FAIL] tmux 3.1c 太舊", true},
		{"no tmux", func(fe *fakeExec) { delete(fe.paths, "tmux") }, "[FAIL] 找不到 tmux", true},
		{"no claude", func(fe *fakeExec) { delete(fe.paths, "claude") }, "[FAIL] 找不到 claude", true},
		{"logged out", func(fe *fakeExec) {
			fe.results["/home/u/.local/bin/claude auth status"] = fakeResult{stdout: `{"loggedIn": false}`, err: errors.New("exit status 1")}
		}, "[FAIL] claude 尚未登入", true},
		{"auth garbage", func(fe *fakeExec) {
			fe.results["/home/u/.local/bin/claude auth status"] = fakeResult{stdout: "error: unknown command"}
		}, "[FAIL] 無法讀取 claude auth status", true},
		{"no linger", func(fe *fakeExec) {
			fe.results["/usr/bin/loginctl show-user u --property=Linger --value"] = fakeResult{stdout: "no\n"}
		}, "[WARN] linger 沒有開啟", false},
		{"no systemctl", func(fe *fakeExec) { delete(fe.paths, "systemctl") }, "[WARN] 找不到 systemctl", false},
		{"no user manager", func(fe *fakeExec) {
			fe.results["/usr/bin/systemctl --user is-system-running"] = fakeResult{stderr: "Failed to connect to bus", err: errors.New("exit status 1")}
		}, "[WARN] systemd user manager 無法使用", false},
	}
	for _, c := range cases {
		fe := healthyExec()
		c.change(fe)
		passed, out := runDoctor(t, fe, freeListen)
		if passed == c.failed {
			t.Errorf("%s: passed = %v:\n%s", c.name, passed, out)
		}
		if !strings.Contains(out, c.want) {
			t.Errorf("%s: output lacks %q:\n%s", c.name, c.want, out)
		}
	}
}

func TestDoctorPortInUse(t *testing.T) {
	inUse := func(network, addr string) (net.Listener, error) {
		return nil, errors.New("address already in use")
	}
	passed, out := runDoctor(t, healthyExec(), inUse)
	if !passed || !strings.Contains(out, "[WARN] backend.port 18889 無法綁定") {
		t.Errorf("passed = %v:\n%s", passed, out)
	}
}

func TestDoctorBadConfig(t *testing.T) {
	var out bytes.Buffer
	d := &Doctor{Exec: healthyExec(), Out: &out, Home: t.TempDir()}
	if d.Run(filepath.Join(t.TempDir(), "missing.yaml")) {
		t.Fatal("passed with a missing config")
	}
	if !strings.HasPrefix(out.String(), "[FAIL] 設定檔") || strings.Count(out.String(), "\n") != 1 {
		t.Errorf("want one FAIL line, got:\n%s", out.String())
	}
}

func TestDoctorDirNotWritable(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root writes everywhere")
	}
	dir := t.TempDir()
	ro := filepath.Join(dir, "ro")
	if err := os.Mkdir(ro, 0500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(ro, 0700) })
	d := &Doctor{Home: dir}
	if r := d.checkDir("office.root", filepath.Join(ro, "office"), 0755); r.Level != LevelFail {
		t.Errorf("got %v", r)
	}
	if r := d.checkDir("office.root", "~/fine", 0755); r.Level != LevelOK || !strings.Contains(r.Message, filepath.Join(dir, "fine")) {
		t.Errorf("got %v", r)
	}
}
