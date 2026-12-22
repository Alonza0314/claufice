package cli

import (
	"backend/config"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"os/user"
	"regexp"
	"strconv"
	"time"

	"github.com/free-ran-ue/util"
)

// Level is the outcome of one check.
type Level int

const (
	LevelOK Level = iota
	LevelWarn
	LevelFail
)

func (l Level) String() string {
	switch l {
	case LevelOK:
		return "[ OK ]"
	case LevelWarn:
		return "[WARN]"
	default:
		return "[FAIL]"
	}
}

// Result is one line of the doctor's report.
type Result struct {
	Level   Level
	Message string
}

func ok(format string, a ...any) Result   { return Result{LevelOK, fmt.Sprintf(format, a...)} }
func warn(format string, a ...any) Result { return Result{LevelWarn, fmt.Sprintf(format, a...)} }
func fail(format string, a ...any) Result { return Result{LevelFail, fmt.Sprintf(format, a...)} }

// Minimum tmux version: new-session -e and the server's -D need 3.2.
const minTmuxMajor, minTmuxMinor = 3, 2

const (
	versionTimeout = 10 * time.Second
	authTimeout    = 15 * time.Second
	systemdTimeout = 5 * time.Second
)

// Doctor checks that the host is ready to run claufice.
type Doctor struct {
	Exec Executor
	Out  io.Writer
	// Home expands "~" in the office paths
	Home string
	// User is the login name for the linger check
	User string
	// Listen binds the port check (net.Listen when nil)
	Listen func(network, addr string) (net.Listener, error)
}

// NewDoctor is a Doctor on the real host, printing to out.
func NewDoctor(out io.Writer) *Doctor {
	home, _ := os.UserHomeDir()
	return &Doctor{Exec: OSExecutor{}, Out: out, Home: home, User: currentUser()}
}

// Run loads the config at configPath, runs every check, prints one line
// per result, and reports whether none failed.
func (d *Doctor) Run(configPath string) bool {
	passed := true
	emit := func(rs ...Result) {
		for _, r := range rs {
			_, _ = fmt.Fprintf(d.Out, "%s %s\n", r.Level, r.Message)
			if r.Level == LevelFail {
				passed = false
			}
		}
	}

	cfg := config.Config{}
	if err := util.LoadFromYaml(configPath, &cfg); err != nil {
		emit(fail("設定檔 %s 讀取失敗: %v", configPath, err))
		return false
	}
	emit(ok("設定檔 %s", configPath))

	office := cfg.Office.WithDefaults()
	emit(d.checkDir("office.root", office.Root, 0755))
	emit(d.checkDir("office.dataDir", office.DataDir, 0700))
	emit(d.checkFrontend(cfg.Backend.FrontendFilePath))
	emit(d.checkTmux(office.TmuxPath))
	emit(d.checkClaude(office.ClaudePath)...)
	emit(d.checkPort(cfg.Backend.Port))
	emit(d.checkSystemd()...)
	emit(SecurityChecks(&cfg)...)
	return passed
}

// checkDir: the directory exists or can be created, and is writable.
func (d *Doctor) checkDir(name, path string, perm os.FileMode) Result {
	abs, err := ExpandHome(path, d.Home)
	if err != nil {
		return fail("%s %s: %v", name, path, err)
	}
	if err := os.MkdirAll(abs, perm); err != nil {
		return fail("%s %s 無法建立: %v", name, abs, err)
	}
	f, err := os.CreateTemp(abs, ".claufice-doctor-*")
	if err != nil {
		return fail("%s %s 無法寫入: %v", name, abs, err)
	}
	_ = f.Close()
	if err := os.Remove(f.Name()); err != nil {
		return fail("%s %s 無法刪除測試檔: %v", name, abs, err)
	}
	return ok("%s %s 可寫入", name, abs)
}

// checkFrontend: the built frontend is there (relative to the working
// directory, which the systemd unit sets to the install directory).
func (d *Doctor) checkFrontend(path string) Result {
	if path == "" {
		return warn("backend.frontendFilePath 沒有設定")
	}
	if _, err := os.Stat(path); err != nil {
		return warn("backend.frontendFilePath %s 找不到 (先執行 make；相對路徑以目前目錄為準)", path)
	}
	return ok("backend.frontendFilePath %s", path)
}

func (d *Doctor) checkTmux(tmuxPath string) Result {
	path, err := d.Exec.LookPath(tmuxPath)
	if err != nil {
		return fail("找不到 tmux (office.tmuxPath %q): %v", tmuxPath, err)
	}
	stdout, stderr, err := runTimeout(d.Exec, versionTimeout, path, "-V")
	if err != nil {
		return fail("%s -V 失敗: %v %s", path, err, firstLine(stderr))
	}
	line := firstLine(stdout)
	major, minor, perr := ParseTmuxVersion(line)
	if perr != nil {
		return warn("無法判斷 tmux 版本 %q (%s)，需要 ≥ %d.%d", line, path, minTmuxMajor, minTmuxMinor)
	}
	if major < minTmuxMajor || (major == minTmuxMajor && minor < minTmuxMinor) {
		return fail("%s 太舊 (%s)，需要 tmux ≥ %d.%d (new-session -e、-D)", line, path, minTmuxMajor, minTmuxMinor)
	}
	return ok("%s (%s)", line, path)
}

var tmuxVersionRe = regexp.MustCompile(`(\d+)\.(\d+)`)

// ParseTmuxVersion reads the major and minor version out of `tmux -V`,
// e.g. "tmux 3.6", "tmux 3.3a" (a patch letter) or "tmux next-3.5" (a
// development build).
func ParseTmuxVersion(s string) (major, minor int, err error) {
	m := tmuxVersionRe.FindStringSubmatch(s)
	if m == nil {
		return 0, 0, fmt.Errorf("no version in %q", s)
	}
	major, _ = strconv.Atoi(m[1])
	minor, _ = strconv.Atoi(m[2])
	return major, minor, nil
}

// claudeAuthStatus is the only part of `claude auth status` we read: no
// email, organization or credential is kept or printed.
type claudeAuthStatus struct {
	LoggedIn   *bool  `json:"loggedIn"`
	AuthMethod string `json:"authMethod"`
}

func (d *Doctor) checkClaude(claudePath string) []Result {
	path, err := d.Exec.LookPath(claudePath)
	if err != nil {
		return []Result{fail("找不到 claude (office.claudePath %q): %v", claudePath, err)}
	}
	var rs []Result
	stdout, stderr, err := runTimeout(d.Exec, versionTimeout, path, "--version")
	if err != nil {
		rs = append(rs, fail("%s --version 失敗: %v %s", path, err, firstLine(stderr)))
	} else {
		rs = append(rs, ok("claude %s (%s)", firstLine(stdout), path))
	}

	stdout, _, err = runTimeout(d.Exec, authTimeout, path, "auth", "status")
	var st claudeAuthStatus
	// not logged in may exit non-zero and still print the JSON
	if jerr := json.Unmarshal(stdout, &st); jerr != nil || st.LoggedIn == nil {
		if errors.Is(err, context.DeadlineExceeded) {
			return append(rs, fail("claude auth status 逾時"))
		}
		return append(rs, fail("無法讀取 claude auth status 的結果 (err: %v)，請確認 claude 版本", err))
	}
	if !*st.LoggedIn {
		return append(rs, fail("claude 尚未登入：請執行 claude 並登入 (或 claude auth login)"))
	}
	if st.AuthMethod != "" {
		return append(rs, ok("claude 已登入 (authMethod: %s)", st.AuthMethod))
	}
	return append(rs, ok("claude 已登入"))
}

func (d *Doctor) checkPort(port int) Result {
	if port <= 0 || port > 65535 {
		return fail("backend.port %d 不是有效的 port", port)
	}
	listen := d.Listen
	if listen == nil {
		listen = net.Listen
	}
	l, err := listen("tcp", fmt.Sprintf(":%d", port))
	if err != nil {
		return warn("backend.port %d 無法綁定 (可能 claufice 已經在執行): %v", port, err)
	}
	_ = l.Close()
	return ok("backend.port %d 可以綁定", port)
}

func (d *Doctor) checkSystemd() []Result {
	var rs []Result
	systemctl, err := d.Exec.LookPath("systemctl")
	if err != nil {
		rs = append(rs, warn("找不到 systemctl：claufice service install 無法使用"))
	} else {
		// any state (running, degraded, ...) means the user manager answers
		stdout, _, err := runTimeout(d.Exec, systemdTimeout, systemctl, "--user", "is-system-running")
		if state := firstLine(stdout); state != "" && state != "offline" {
			rs = append(rs, ok("systemd user manager: %s", state))
		} else {
			rs = append(rs, warn("systemd user manager 無法使用 (%v)：claufice service install 無法使用", err))
		}
	}

	loginctl, err := d.Exec.LookPath("loginctl")
	if err != nil {
		return append(rs, warn("找不到 loginctl：無法確認 linger，登出後 user service 可能會停止"))
	}
	if d.User == "" {
		return append(rs, warn("無法判斷目前的使用者，略過 linger 檢查"))
	}
	stdout, _, _ := runTimeout(d.Exec, systemdTimeout, loginctl, "show-user", d.User, "--property=Linger", "--value")
	if firstLine(stdout) == "yes" {
		return append(rs, ok("linger 已開啟 (登出後 service 仍會執行、開機自動啟動)"))
	}
	return append(rs, warn("linger 沒有開啟：登出後 user service 會停止、開機不會啟動。執行 loginctl enable-linger %s", d.User))
}

// Default credentials and secret shipped in config.yaml.
const (
	defaultUsername  = "admin"
	defaultPassword  = "0000"
	defaultJWTSecret = "claufice"
	minJWTSecretLen  = 16
)

// SecurityChecks warns about default credentials and a weak JWT secret,
// and reminds that the backend listens on every interface.
func SecurityChecks(cfg *config.Config) []Result {
	var rs []Result
	b := cfg.Backend
	if b.Username == defaultUsername && b.Password == defaultPassword {
		rs = append(rs, warn("帳號密碼還是預設的 admin / 0000，請在 config 的 backend.username / backend.password 修改"))
	} else {
		rs = append(rs, ok("帳號密碼不是預設值"))
	}
	switch s := b.JWT.Secret; {
	case s == defaultJWTSecret:
		rs = append(rs, warn("backend.jwt.secret 還是預設的 %q，請改成至少 %d 字的隨機字串", defaultJWTSecret, minJWTSecretLen))
	case len(s) < minJWTSecretLen:
		rs = append(rs, warn("backend.jwt.secret 太短 (%d 字)，請改成至少 %d 字的隨機字串", len(s), minJWTSecretLen))
	default:
		rs = append(rs, ok("backend.jwt.secret 長度 %d", len(s)))
	}
	rs = append(rs, warn("後端綁定所有網路介面 (port %d)：請用防火牆限制，或只透過 SSH tunnel / Tailscale 連線", b.Port))
	return rs
}

func currentUser() string {
	if u := os.Getenv("USER"); u != "" {
		return u
	}
	if u, err := user.Current(); err == nil {
		return u.Username
	}
	return ""
}
