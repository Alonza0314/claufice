package processor

import (
	"backend/internal/runner"
	"backend/model"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
)

// The employees' shells (docs/claude-office/shell.md): the user's $SHELL in
// the employee's folder, in tmux sessions of their own next to claude's,
// numbered from 1.

// MaxShells is how many shells one employee may have open.
const MaxShells = 10

// maxShellNumber bounds a shell number (the API's ShellNumber).
const maxShellNumber = 999

// shellInfix makes a shell's tmux session name "<id>_shell_<n>". Employee
// ids have no "_", so it never is another employee's session, and
// has-session "=<id>" (exact) never takes it for claude.
const shellInfix = "_shell_"

func shellSession(id string, n int) string {
	return id + shellInfix + strconv.Itoa(n)
}

// ValidShellNumber reports whether n can be a shell number.
func ValidShellNumber(n int) bool {
	return n >= 1 && n <= maxShellNumber
}

// shellCommand is the shell to run: $SHELL of the backend, else bash, as a
// login shell. The services run with systemd's short PATH, so without -l the
// shell skips /etc/profile and ~/.profile: no /snap/bin, no PATH the user added
// there, and aliases from ~/.bashrc point at programs it cannot find.
func shellCommand() []string {
	sh := "/bin/bash"
	if s := os.Getenv("SHELL"); s != "" && filepath.IsAbs(s) {
		sh = s
	}
	return []string{sh, "-l"}
}

// Shells gives the numbers of employee id's open shells, smallest first.
func (p *Processor) Shells(id string) []int {
	names, err := p.office.runner.List()
	if err != nil {
		p.OffLog.Warnf("Failed to list the tmux sessions: %v", err)
		return []int{}
	}
	return shellNumbers(names, id)
}

func shellNumbers(names []string, id string) []int {
	prefix := id + shellInfix
	out := []int{}
	for _, name := range names {
		rest, ok := strings.CutPrefix(name, prefix)
		if !ok {
			continue
		}
		// "1", never "01" or "+1"
		n, err := strconv.Atoi(rest)
		if err != nil || !ValidShellNumber(n) || strconv.Itoa(n) != rest {
			continue
		}
		out = append(out, n)
	}
	sort.Ints(out)
	return out
}

// CreateShell starts a new shell for employee id: number the largest open
// one + 1.
func (p *Processor) CreateShell(id string) (*model.ResponseShell, *model.ErrorDetail) {
	if _, errD := p.employee(id); errD != nil {
		return nil, errD
	}
	p.office.shellMu.Lock()
	defer p.office.shellMu.Unlock()
	open := p.Shells(id)
	if len(open) >= MaxShells {
		return nil, errDetail(http.StatusConflict, "Already %d shells open: close some first", MaxShells)
	}
	n := 1
	if len(open) > 0 {
		n = open[len(open)-1] + 1
	}
	if !ValidShellNumber(n) {
		return nil, errDetail(http.StatusConflict, "Shell numbers ran out: close the shells and start again from 1")
	}
	dir := filepath.Join(p.office.cfg.Root, id)
	if info, err := os.Stat(dir); err != nil || !info.IsDir() {
		p.OffLog.Errorf("Shell of %s: the folder %s is missing", id, dir)
		return nil, errDetail(http.StatusInternalServerError, "The employee's folder is missing")
	}
	// no hook token or employee id in its environment: those are claude's
	err := p.office.runner.Start(runner.StartOptions{
		ID:      shellSession(id, n),
		Dir:     dir,
		Command: shellCommand(),
		Mouse:   true,
	})
	if err != nil {
		p.OffLog.Errorf("Failed to start shell %d of %s: %v", n, id, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to start the shell")
	}
	p.OffLog.Infof("Started shell %d of %s", n, id)
	p.notify(TopicEmployees)
	return &model.ResponseShell{Number: n}, nil
}

// ErrShellGone is returned when the shell to attach to does not exist (any
// more).
var ErrShellGone = errors.New("no such shell")

// AttachShell opens a terminal on shell n of employee id. Closing the
// attachment ends only the attachment.
func (p *Processor) AttachShell(id string, n int, cols, rows uint16) (runner.Attachment, error) {
	name := shellSession(id, n)
	if !p.office.runner.Exists(name) {
		return nil, ErrShellGone
	}
	att, err := p.office.runner.Attach(name, cols, rows)
	if err != nil && !p.office.runner.Exists(name) {
		return nil, ErrShellGone
	}
	return att, err
}

// EndShell ends shell n of employee id, if it is there.
func (p *Processor) EndShell(id string, n int) *model.ErrorDetail {
	if _, errD := p.employee(id); errD != nil {
		return errD
	}
	if err := p.endShells(id, n); err != nil {
		p.OffLog.Errorf("Failed to end shell %d of %s: %v", n, id, err)
		return errDetail(http.StatusInternalServerError, "Failed to end the shell")
	}
	return nil
}

// endShells ends the given shells of employee id; no numbers: all of them.
func (p *Processor) endShells(id string, numbers ...int) error {
	p.office.shellMu.Lock()
	defer p.office.shellMu.Unlock()
	if len(numbers) == 0 {
		numbers = p.Shells(id)
	}
	var errs []error
	ended := false
	for _, n := range numbers {
		name := shellSession(id, n)
		if !p.office.runner.Exists(name) {
			continue
		}
		if err := p.office.runner.Stop(name); err != nil && p.office.runner.Exists(name) {
			errs = append(errs, fmt.Errorf("shell %d: %w", n, err))
			continue
		}
		ended = true
		p.OffLog.Infof("Ended shell %d of %s", n, id)
	}
	if ended {
		p.notify(TopicEmployees)
	}
	return errors.Join(errs...)
}
