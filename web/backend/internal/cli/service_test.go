package cli

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestExecArgEscaping(t *testing.T) {
	cases := map[string]string{
		"/usr/bin/tmux":      "/usr/bin/tmux",
		"/home/a b/claufice": `"/home/a b/claufice"`,
		`/x/"q"`:             `"/x/\"q\""`,
		`/x\y`:               `"/x\\y"`,
		"/x/100%":            "/x/100%%",
		"/x/$HOME":           "/x/$$HOME",
		"/a b/50%/$x":        `"/a b/50%%/$$x"`,
		"":                   `""`,
		"/semi;colon":        `"/semi;colon"`,
	}
	for in, want := range cases {
		if got := execArg(in); got != want {
			t.Errorf("execArg(%q) = %s, want %s", in, got, want)
		}
	}
	if got := envAssignment("PATH", "/a b:/usr/bin"); got != `"PATH=/a b:/usr/bin"` {
		t.Errorf("envAssignment = %s", got)
	}
}

func testOptions() UnitOptions {
	return UnitOptions{
		TmuxPath:   "/usr/bin/tmux",
		Socket:     "claufice",
		BinaryPath: "/home/u/my apps/claufice/build/claufice",
		ConfigPath: "/home/u/my apps/claufice/config.yaml",
		WorkDir:    "/home/u/my apps/claufice",
		PATH:       "/home/u/.local/bin:/usr/bin",
	}
}

func TestUnits(t *testing.T) {
	o := testOptions()
	tmux := TmuxUnit(o)
	for _, want := range []string{
		"Type=simple\n",
		"ExecStart=/usr/bin/tmux -L claufice -D\n",
		`Environment="PATH=/home/u/.local/bin:/usr/bin"` + "\n",
		"Restart=on-failure\n",
		"WantedBy=default.target\n",
	} {
		if !strings.Contains(tmux, want) {
			t.Errorf("tmux unit lacks %q:\n%s", want, tmux)
		}
	}
	backend := BackendUnit(o)
	for _, want := range []string{
		"Wants=claufice-tmux.service\n",
		"After=claufice-tmux.service network.target\n",
		"WorkingDirectory=/home/u/my apps/claufice\n",
		`ExecStart="/home/u/my apps/claufice/build/claufice" -c "/home/u/my apps/claufice/config.yaml"` + "\n",
		`Environment="PATH=/home/u/.local/bin:/usr/bin"` + "\n",
		"Restart=on-failure\n",
		"RestartSec=2\n",
		"WantedBy=default.target\n",
	} {
		if !strings.Contains(backend, want) {
			t.Errorf("backend unit lacks %q:\n%s", want, backend)
		}
	}
}

func serviceExec() *fakeExec {
	return &fakeExec{
		paths: map[string]string{"tmux": "/usr/bin/tmux"},
		results: map[string]fakeResult{
			"systemctl --user daemon-reload":                                        {},
			"systemctl --user enable --now claufice-tmux.service claufice.service":  {},
			"systemctl --user disable --now claufice.service claufice-tmux.service": {},
			"/usr/bin/tmux -L claufice ls":                                          {stderr: "no server running on /tmp/tmux-1000/claufice", err: errors.New("exit status 1")},
		},
	}
}

func newTestService(t *testing.T, fe *fakeExec) (*Service, *bytes.Buffer, string) {
	dir := t.TempDir()
	var out bytes.Buffer
	return &Service{
		Exec:       fe,
		Out:        &out,
		UnitDir:    filepath.Join(dir, "systemd", "user"),
		Executable: "/opt/claufice/claufice",
		WorkDir:    "/opt/claufice",
		PATH:       "/usr/local/bin:/usr/bin",
		User:       "u",
	}, &out, writeConfig(t, dir)
}

func TestInstallDryRun(t *testing.T) {
	fe := serviceExec()
	s, out, cfg := newTestService(t, fe)
	if err := s.Install(cfg, InstallOptions{DryRun: true, Enable: true}); err != nil {
		t.Fatal(err)
	}
	if len(fe.calls) != 0 {
		t.Errorf("dry run ran %v", fe.calls)
	}
	if _, err := os.Stat(s.UnitDir); !os.IsNotExist(err) {
		t.Errorf("dry run created %s", s.UnitDir)
	}
	absCfg, _ := filepath.Abs(cfg)
	for _, want := range []string{"ExecStart=/usr/bin/tmux -L claufice -D", "ExecStart=/opt/claufice/claufice -c " + absCfg} {
		if !strings.Contains(out.String(), want) {
			t.Errorf("output lacks %q:\n%s", want, out)
		}
	}
}

func TestInstallEnable(t *testing.T) {
	fe := serviceExec()
	s, out, cfg := newTestService(t, fe)
	if err := s.Install(cfg, InstallOptions{Enable: true}); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{TmuxUnitName, BackendUnitName} {
		st, err := os.Stat(filepath.Join(s.UnitDir, name))
		if err != nil {
			t.Fatal(err)
		}
		if st.Mode().Perm() != 0644 {
			t.Errorf("%s mode %v", name, st.Mode())
		}
	}
	want := []string{
		"systemctl --user daemon-reload",
		"/usr/bin/tmux -L claufice ls",
		"systemctl --user enable --now claufice-tmux.service claufice.service",
	}
	if strings.Join(fe.calls, "|") != strings.Join(want, "|") {
		t.Errorf("calls = %v, want %v", fe.calls, want)
	}
	if !strings.Contains(out.String(), "loginctl enable-linger u") {
		t.Errorf("no linger hint:\n%s", out)
	}
	entries, _ := os.ReadDir(s.UnitDir)
	if len(entries) != 2 {
		t.Errorf("unit dir holds %d entries (leftover temp file?)", len(entries))
	}
}

func TestInstallEnableTmuxRunning(t *testing.T) {
	fe := serviceExec()
	fe.results["/usr/bin/tmux -L claufice ls"] = fakeResult{stdout: "alice: 1 windows\n"}
	s, out, cfg := newTestService(t, fe)
	if err := s.Install(cfg, InstallOptions{Enable: true}); err != nil {
		t.Fatal(err)
	}
	for _, c := range fe.calls {
		if strings.Contains(c, "enable") {
			t.Errorf("enabled although tmux runs: %v", fe.calls)
		}
	}
	if !strings.Contains(out.String(), "kill-server") {
		t.Errorf("no warning:\n%s", out)
	}
}

func TestUninstall(t *testing.T) {
	fe := serviceExec()
	s, out, cfg := newTestService(t, fe)
	if err := s.Install(cfg, InstallOptions{}); err != nil {
		t.Fatal(err)
	}
	// not loaded: still removes the files
	fe.results["systemctl --user disable --now claufice.service claufice-tmux.service"] = fakeResult{stderr: "Unit claufice.service not loaded.", err: errors.New("exit status 5")}
	fe.calls = nil
	out.Reset()
	if err := s.Uninstall(); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{TmuxUnitName, BackendUnitName} {
		if _, err := os.Stat(filepath.Join(s.UnitDir, name)); !os.IsNotExist(err) {
			t.Errorf("%s still there", name)
		}
	}
	if fe.calls[len(fe.calls)-1] != "systemctl --user daemon-reload" {
		t.Errorf("calls = %v", fe.calls)
	}
	if !strings.Contains(out.String(), "結束所有員工") {
		t.Errorf("no warning:\n%s", out)
	}
}

func TestUserUnitDir(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", "/xdg")
	if d, _ := UserUnitDir(); d != "/xdg/systemd/user" {
		t.Errorf("got %s", d)
	}
	t.Setenv("XDG_CONFIG_HOME", "")
	t.Setenv("HOME", "/home/u")
	if d, _ := UserUnitDir(); d != "/home/u/.config/systemd/user" {
		t.Errorf("got %s", d)
	}
}
