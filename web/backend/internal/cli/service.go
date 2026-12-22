package cli

import (
	"backend/config"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/free-ran-ue/util"
)

// Unit file names under the systemd user unit directory.
const (
	TmuxUnitName    = "claufice-tmux.service"
	BackendUnitName = "claufice.service"
)

const systemctlTimeout = 30 * time.Second

// UnitOptions is everything the two unit files are made of. Every path is
// absolute.
type UnitOptions struct {
	// TmuxPath is the tmux binary
	TmuxPath string
	// Socket is office.tmuxSocket (tmux -L)
	Socket string
	// BinaryPath is the claufice binary
	BinaryPath string
	// ConfigPath is the config file given to -c
	ConfigPath string
	// WorkDir is the backend's working directory (frontendFilePath and
	// other relative paths are resolved from it)
	WorkDir string
	// PATH is the PATH both services run with (so claude in ~/.local/bin
	// is found)
	PATH string
}

// TmuxUnit is claufice-tmux.service: the tmux server holding the
// employees' sessions, so restarting the backend never ends them.
func TmuxUnit(o UnitOptions) string {
	return fmt.Sprintf(`[Unit]
Description=Claude Office (claufice) tmux server for the employees' sessions

[Service]
Type=simple
ExecStart=%s -L %s -D
Environment=%s
Restart=on-failure

[Install]
WantedBy=default.target
`, execArg(o.TmuxPath), execArg(o.Socket), envAssignment("PATH", o.PATH))
}

// BackendUnit is claufice.service: the web backend.
func BackendUnit(o UnitOptions) string {
	return fmt.Sprintf(`[Unit]
Description=Claude Office (claufice) web backend
Wants=%[1]s
After=%[1]s network.target

[Service]
Type=simple
WorkingDirectory=%[2]s
ExecStart=%[3]s -c %[4]s
Environment=%[5]s
Restart=on-failure
RestartSec=2

[Install]
WantedBy=default.target
`, TmuxUnitName, escapeSpecifiers(o.WorkDir), execArg(o.BinaryPath), execArg(o.ConfigPath), envAssignment("PATH", o.PATH))
}

// escapeSpecifiers doubles "%", which systemd reads as a specifier (%h,
// %u, ...) in most settings.
func escapeSpecifiers(s string) string {
	return strings.ReplaceAll(s, "%", "%%")
}

// quoteUnitValue puts s in double quotes for systemd, escaping "\" and
// "\"" and doubling "%".
func quoteUnitValue(s string) string {
	s = strings.ReplaceAll(s, `\`, `\\`)
	s = strings.ReplaceAll(s, `"`, `\"`)
	return `"` + escapeSpecifiers(s) + `"`
}

// execArg is one ExecStart= argument: "$" is doubled (systemd expands
// $VAR there), and the argument is quoted if it holds whitespace, quotes,
// a backslash or a ";".
func execArg(s string) string {
	s = strings.ReplaceAll(s, "$", "$$")
	if s != "" && !strings.ContainsAny(s, " \t\n\"'\\;") {
		return escapeSpecifiers(s)
	}
	return quoteUnitValue(s)
}

// envAssignment is an Environment= value setting name to value, quoted as
// a whole so a value with spaces stays one variable.
func envAssignment(name, value string) string {
	return quoteUnitValue(name + "=" + value)
}

// UserUnitDir is $XDG_CONFIG_HOME/systemd/user, or ~/.config/systemd/user.
func UserUnitDir() (string, error) {
	if x := os.Getenv("XDG_CONFIG_HOME"); x != "" && filepath.IsAbs(x) {
		return filepath.Join(x, "systemd", "user"), nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, ".config", "systemd", "user"), nil
}

// Service installs and uninstalls the systemd user units.
type Service struct {
	Exec Executor
	Out  io.Writer
	// UnitDir is where the unit files go
	UnitDir string
	// Executable is this binary (os.Executable when empty)
	Executable string
	// WorkDir is the working directory (os.Getwd when empty)
	WorkDir string
	// PATH for the units (the PATH variable when empty)
	PATH string
	// User for the linger hint
	User string
}

// NewService is a Service on the real host, printing to out.
func NewService(out io.Writer) (*Service, error) {
	dir, err := UserUnitDir()
	if err != nil {
		return nil, fmt.Errorf("systemd user unit directory: %w", err)
	}
	return &Service{Exec: OSExecutor{}, Out: out, UnitDir: dir, User: currentUser()}, nil
}

func (s *Service) printf(format string, a ...any) {
	_, _ = fmt.Fprintf(s.Out, format, a...)
}

// Options resolves the unit options from the config at configPath.
func (s *Service) Options(configPath string) (UnitOptions, error) {
	cfg := config.Config{}
	if err := util.LoadFromYaml(configPath, &cfg); err != nil {
		return UnitOptions{}, fmt.Errorf("load %s: %w", configPath, err)
	}
	office := cfg.Office.WithDefaults()

	var o UnitOptions
	var err error
	if o.ConfigPath, err = filepath.Abs(configPath); err != nil {
		return o, err
	}
	tmux, err := s.Exec.LookPath(office.TmuxPath)
	if err != nil {
		return o, fmt.Errorf("tmux (office.tmuxPath %q) not found: %w", office.TmuxPath, err)
	}
	if o.TmuxPath, err = filepath.Abs(tmux); err != nil {
		return o, err
	}
	o.Socket = office.TmuxSocket

	o.BinaryPath = s.Executable
	if o.BinaryPath == "" {
		if o.BinaryPath, err = os.Executable(); err != nil {
			return o, fmt.Errorf("claufice binary: %w", err)
		}
	}
	if resolved, err := filepath.EvalSymlinks(o.BinaryPath); err == nil {
		o.BinaryPath = resolved
	}
	if o.BinaryPath, err = filepath.Abs(o.BinaryPath); err != nil {
		return o, err
	}

	o.WorkDir = s.WorkDir
	if o.WorkDir == "" {
		if o.WorkDir, err = os.Getwd(); err != nil {
			return o, err
		}
	}
	if o.WorkDir, err = filepath.Abs(o.WorkDir); err != nil {
		return o, err
	}

	o.PATH = s.PATH
	if o.PATH == "" {
		o.PATH = os.Getenv("PATH")
	}
	return o, nil
}

// InstallOptions are the flags of `service install`.
type InstallOptions struct {
	// Enable starts both services now and at login
	Enable bool
	// DryRun only prints the unit files
	DryRun bool
}

// Install writes the two unit files and reloads systemd; with Enable it
// also enables and starts them.
func (s *Service) Install(configPath string, opts InstallOptions) error {
	o, err := s.Options(configPath)
	if err != nil {
		return err
	}
	units := []struct{ name, content string }{
		{TmuxUnitName, TmuxUnit(o)},
		{BackendUnitName, BackendUnit(o)},
	}
	if strings.Contains(o.BinaryPath, "go-build") {
		s.printf("[WARN] %s 看起來是 go run 的暫存檔，請先 make 再用 ./build/claufice 安裝\n\n", o.BinaryPath)
	}

	if opts.DryRun {
		for _, u := range units {
			s.printf("# %s\n%s\n", filepath.Join(s.UnitDir, u.name), u.content)
		}
		s.printf("(dry run：沒有寫入檔案，也沒有執行 systemctl)\n")
		return nil
	}

	if err := os.MkdirAll(s.UnitDir, 0755); err != nil {
		return fmt.Errorf("create %s: %w", s.UnitDir, err)
	}
	for _, u := range units {
		path := filepath.Join(s.UnitDir, u.name)
		if err := writeFileAtomic(path, []byte(u.content), 0644); err != nil {
			return fmt.Errorf("write %s: %w", path, err)
		}
		s.printf("已寫入 %s:\n%s\n", path, u.content)
	}

	if err := s.systemctl("daemon-reload"); err != nil {
		return err
	}
	s.printf("已執行 systemctl --user daemon-reload\n")

	if opts.Enable {
		if s.tmuxServerRunning(o) {
			s.printf(`
[WARN] tmux server %[1]q 已經在執行 (可能是之前用 make run 啟動的)，claufice-tmux.service 會啟動失敗，所以這次沒有 enable 任何 service。
       請先讓員工下班，或執行 %[2]s -L %[1]s kill-server (會結束所有員工的 session)，
       並停止正在執行的 claufice，然後執行:
         systemctl --user enable --now %[3]s %[4]s
`, o.Socket, o.TmuxPath, TmuxUnitName, BackendUnitName)
		} else {
			if err := s.systemctl("enable", "--now", TmuxUnitName, BackendUnitName); err != nil {
				return err
			}
			s.printf("已執行 systemctl --user enable --now %s %s\n", TmuxUnitName, BackendUnitName)
		}
	} else {
		s.printf("\n啟用並啟動: systemctl --user enable --now %s %s\n", TmuxUnitName, BackendUnitName)
	}

	user := s.User
	if user == "" {
		user = "$USER"
	}
	s.printf("\n提示：要讓 service 在登出後繼續執行、開機自動啟動，請執行 loginctl enable-linger %s\n", user)
	return nil
}

// Uninstall stops and disables both services, removes the unit files
// and reloads systemd.
func (s *Service) Uninstall() error {
	s.printf("[WARN] 停止 %s 會結束所有員工的 claude session (資料夾不受影響)。\n", TmuxUnitName)
	if err := s.systemctl("disable", "--now", BackendUnitName, TmuxUnitName); err != nil {
		// not installed or already gone: keep going
		s.printf("(略過) %v\n", err)
	} else {
		s.printf("已停止並 disable %s %s\n", BackendUnitName, TmuxUnitName)
	}
	for _, name := range []string{BackendUnitName, TmuxUnitName} {
		path := filepath.Join(s.UnitDir, name)
		switch err := os.Remove(path); {
		case err == nil:
			s.printf("已刪除 %s\n", path)
		case os.IsNotExist(err):
		default:
			return fmt.Errorf("remove %s: %w", path, err)
		}
	}
	if err := s.systemctl("daemon-reload"); err != nil {
		return err
	}
	s.printf("已執行 systemctl --user daemon-reload\n")
	return nil
}

// systemctl runs systemctl --user args.
func (s *Service) systemctl(args ...string) error {
	full := append([]string{"--user"}, args...)
	_, stderr, err := runTimeout(s.Exec, systemctlTimeout, "systemctl", full...)
	if err != nil {
		return fmt.Errorf("systemctl %s: %w %s", strings.Join(full, " "), err, strings.TrimSpace(string(stderr)))
	}
	return nil
}

// tmuxServerRunning: a tmux server already answers on the socket (an
// empty one may say "no sessions").
func (s *Service) tmuxServerRunning(o UnitOptions) bool {
	_, stderr, err := runTimeout(s.Exec, versionTimeout, o.TmuxPath, "-L", o.Socket, "ls")
	return err == nil || strings.Contains(string(stderr), "no sessions")
}

// writeFileAtomic writes data to a temporary file next to path and
// renames it over path.
func writeFileAtomic(path string, data []byte, perm os.FileMode) error {
	f, err := os.CreateTemp(filepath.Dir(path), "."+filepath.Base(path)+".tmp-*")
	if err != nil {
		return err
	}
	tmp := f.Name()
	defer func() { _ = os.Remove(tmp) }()
	if _, err := f.Write(data); err != nil {
		_ = f.Close()
		return err
	}
	if err := f.Chmod(perm); err != nil {
		_ = f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
