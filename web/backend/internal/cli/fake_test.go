package cli

import (
	"context"
	"errors"
	"os/exec"
	"strings"
)

type fakeResult struct {
	stdout, stderr string
	err            error
}

// fakeExec answers LookPath from paths and Run from results, keyed by
// "name arg1 arg2 ...", and records every call.
type fakeExec struct {
	paths   map[string]string
	results map[string]fakeResult
	calls   []string
}

func (f *fakeExec) LookPath(file string) (string, error) {
	if p, ok := f.paths[file]; ok {
		return p, nil
	}
	return "", exec.ErrNotFound
}

func (f *fakeExec) Run(ctx context.Context, name string, args ...string) ([]byte, []byte, error) {
	key := strings.Join(append([]string{name}, args...), " ")
	f.calls = append(f.calls, key)
	r, ok := f.results[key]
	if !ok {
		return nil, []byte("unexpected command"), errors.New("exit status 1")
	}
	return []byte(r.stdout), []byte(r.stderr), r.err
}
