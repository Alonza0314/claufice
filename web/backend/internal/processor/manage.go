package processor

import (
	"backend/internal/context"
	"backend/model"
	"errors"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	// formerDirName is the folder under office.root that holds the former
	// employees' folders (never an employee folder: those cannot start
	// with a dot)
	formerDirName = ".former"
	// formerTimeLayout is the dismissal time in a former id
	formerTimeLayout = "20060102-150405"

	instructionsFile = "CLAUDE.md"

	maxTitleRunes        = 40
	maxInstructionsBytes = 64 * 1024
)

var formerIDPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,39}-[0-9]{8}-[0-9]{6}$`)

// StopTimings is how stop waits for claude to exit: Esc, Escape later
// Ctrl+C, CtrlC later Ctrl+C again, then a check every Poll until Timeout,
// after which the session is killed.
type StopTimings struct {
	Escape  time.Duration
	CtrlC   time.Duration
	Poll    time.Duration
	Timeout time.Duration
}

// DefaultStopTimings are the timings of docs/claude-office/phase2.md (B3).
var DefaultStopTimings = StopTimings{
	Escape:  300 * time.Millisecond,
	CtrlC:   400 * time.Millisecond,
	Poll:    200 * time.Millisecond,
	Timeout: 5 * time.Second,
}

// SetStopTimings changes how stop waits (tests shrink it).
func (p *Processor) SetStopTimings(t StopTimings) {
	p.office.mu.Lock()
	defer p.office.mu.Unlock()
	p.office.stop = t
}

// ValidFormerID reports whether id has the shape of a former employee id.
func ValidFormerID(id string) bool {
	return formerIDPattern.MatchString(id)
}

// directChild is parent/name, if that is a direct child of parent (name is
// one plain path element).
func directChild(parent, name string) (string, bool) {
	parent = filepath.Clean(parent)
	path := filepath.Join(parent, name)
	ok := name != "" && name != "." && name != ".." && filepath.Dir(path) == parent && filepath.Base(path) == name
	return path, ok
}

func (p *Processor) formerRoot() string {
	return filepath.Join(p.office.cfg.Root, formerDirName)
}

// formerDir is the folder of former employee id under .former.
func (p *Processor) formerDir(id string) (string, *model.ErrorDetail) {
	dir, ok := directChild(p.formerRoot(), id)
	if !ok || !ValidFormerID(id) {
		return "", errDetail(http.StatusBadRequest, "Invalid former employee id")
	}
	return dir, nil
}

func exists(path string) (bool, error) {
	_, err := os.Lstat(path)
	if err == nil {
		return true, nil
	}
	if errors.Is(err, os.ErrNotExist) {
		return false, nil
	}
	return false, err
}

func setOnDuty(onDuty bool) func(e *model.Employee) error {
	return func(e *model.Employee) error {
		e.OnDuty = onDuty
		return nil
	}
}

// stopSession ends the session of id: Esc (stop the current work, close a
// dialog), Ctrl+C twice (claude exits cleanly, even with text in the input
// box), then kill-session if it is still there after the timeout.
func (p *Processor) stopSession(id string) error {
	r, t := p.office.runner, p.office.stop
	// errors ignored: the session may end at any point
	_ = r.SendKeys(id, "Escape")
	time.Sleep(t.Escape)
	_ = r.SendKeys(id, "C-c")
	time.Sleep(t.CtrlC)
	_ = r.SendKeys(id, "C-c")
	deadline := time.Now().Add(t.Timeout)
	for r.Exists(id) {
		if !time.Now().Before(deadline) {
			p.OffLog.Warnf("%s did not exit in %v: killing the session", id, t.Timeout)
			if err := r.Stop(id); err != nil && r.Exists(id) {
				return err
			}
			return nil
		}
		time.Sleep(t.Poll)
	}
	return nil
}

// stopLocked clears OnDuty, closes the pending approvals, then ends the
// session if there is one. With record, an employee who was on duty or
// running gets a "stopped" activity.
func (p *Processor) stopLocked(id string, record bool) (*model.Employee, *model.ErrorDetail) {
	before, errD := p.employee(id)
	if errD != nil {
		return nil, errD
	}
	if _, err := p.Db().UpdateEmployee(id, setOnDuty(false)); err != nil {
		p.OffLog.Errorf("Failed to mark %s off duty: %v", id, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to save the employee")
	}
	p.closeApprovals(id, "")
	running := p.office.runner.Exists(id)
	if running {
		if err := p.stopSession(id); err != nil {
			p.OffLog.Errorf("Failed to stop %s: %v", id, err)
			p.notify(TopicEmployees)
			return nil, errDetail(http.StatusInternalServerError, "Failed to stop the session")
		}
		p.OffLog.Infof("Stopped %s", id)
	}
	if record && (running || before.OnDuty) {
		p.recordEvent(model.ActivityStopped, id, before.Name, "")
	}
	p.notify(TopicEmployees)
	// re-read: the SessionEnd hook may have arrived meanwhile
	return p.employee(id)
}

// StopEmployee sends the employee off duty (B3).
func (p *Processor) StopEmployee(id string) (*model.ResponseEmployee, *model.ErrorDetail) {
	p.office.mu.Lock()
	defer p.office.mu.Unlock()
	e, errD := p.stopLocked(id, true)
	if errD != nil {
		return nil, errD
	}
	r := p.response(e)
	return &r, nil
}

// RestartEmployee stops the employee (if running) and starts them again,
// resuming the conversation (B4).
func (p *Processor) RestartEmployee(id string) (*model.ResponseEmployee, *model.ErrorDetail) {
	p.office.mu.Lock()
	defer p.office.mu.Unlock()
	if _, errD := p.employee(id); errD != nil {
		return nil, errD
	}
	p.closeApprovals(id, "")
	if p.office.runner.Exists(id) {
		if _, errD := p.stopLocked(id, true); errD != nil {
			return nil, errD
		}
	}
	// not limited by office.maxActive: the employee was at work already
	return p.startLocked(id, startOptions{ignoreMax: true})
}

// InterruptEmployee presses Esc in the session (B5); 409 if not running.
func (p *Processor) InterruptEmployee(id string) *model.ErrorDetail {
	if _, errD := p.employee(id); errD != nil {
		return errD
	}
	if !p.office.runner.Exists(id) {
		return errDetail(http.StatusConflict, "Not running")
	}
	if err := p.office.runner.SendKeys(id, "Escape"); err != nil {
		p.OffLog.Errorf("Failed to interrupt %s: %v", id, err)
		return errDetail(http.StatusInternalServerError, "Failed to interrupt the session")
	}
	p.OffLog.Infof("Interrupted %s", id)
	return nil
}

// ResumeOnDuty starts every OnDuty employee whose session does not exist
// (B6, when the backend starts), oldest first up to office.maxActive (the
// rest go off duty, B7). Failures are logged only.
func (p *Processor) ResumeOnDuty() {
	p.office.mu.Lock()
	defer p.office.mu.Unlock()
	list, err := p.Db().ListEmployees()
	if err != nil {
		p.OffLog.Errorf("Failed to list the employees to resume: %v", err)
		return
	}
	sort.Slice(list, func(i, j int) bool {
		if !list[i].CreatedAt.Equal(list[j].CreatedAt) {
			return list[i].CreatedAt.Before(list[j].CreatedAt)
		}
		return list[i].ID < list[j].ID
	})
	limit := p.office.cfg.MaxActive
	active := 0
	var resume []*model.Employee
	for _, e := range list {
		if p.office.runner.Exists(e.ID) {
			active++
		} else if e.OnDuty {
			resume = append(resume, e)
		}
	}
	for _, e := range resume {
		if limit > 0 && active >= limit {
			if _, err := p.Db().UpdateEmployee(e.ID, setOnDuty(false)); err != nil {
				p.OffLog.Errorf("Failed to mark %s off duty: %v", e.ID, err)
				continue
			}
			p.OffLog.Warnf("Not resuming %s: office.maxActive (%d) reached, off duty", e.ID, limit)
			p.recordEvent(model.ActivityStopped, e.ID, e.Name, "maxActive")
			p.notify(TopicEmployees)
			continue
		}
		if _, errD := p.startLocked(e.ID, startOptions{detail: "resume", ignoreMax: true}); errD != nil {
			p.OffLog.Errorf("Failed to resume %s: %s", e.ID, errD.Detail)
			continue
		}
		active++
		p.OffLog.Infof("Resumed %s (on duty, no session)", e.ID)
	}
}

func (p *Processor) instructionsPath(id string) string {
	return filepath.Join(p.office.cfg.Root, id, instructionsFile)
}

// GetProfile is the employee's name, title and CLAUDE.md (A2).
func (p *Processor) GetProfile(id string) (*model.Profile, *model.ErrorDetail) {
	e, errD := p.employee(id)
	if errD != nil {
		return nil, errD
	}
	data, err := os.ReadFile(p.instructionsPath(id))
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		p.OffLog.Errorf("Failed to read the CLAUDE.md of %s: %v", id, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to read CLAUDE.md")
	}
	return &model.Profile{Name: e.Name, Title: e.Title, Instructions: string(data)}, nil
}

// UpdateProfile saves the name and title, and writes (or, when empty,
// deletes) the employee's CLAUDE.md (A2).
func (p *Processor) UpdateProfile(id string, req *model.Profile) (*model.Profile, *model.ErrorDetail) {
	name, title := strings.TrimSpace(req.Name), strings.TrimSpace(req.Title)
	if n := utf8.RuneCountInString(name); n < 1 || n > maxNameRunes {
		return nil, errDetail(http.StatusBadRequest, "The name must be 1–%d characters", maxNameRunes)
	}
	if utf8.RuneCountInString(title) > maxTitleRunes {
		return nil, errDetail(http.StatusBadRequest, "The title must be at most %d characters", maxTitleRunes)
	}
	if len(req.Instructions) > maxInstructionsBytes {
		return nil, errDetail(http.StatusBadRequest, "The job description must be at most 64 KB")
	}

	p.office.mu.Lock()
	defer p.office.mu.Unlock()
	if _, errD := p.employee(id); errD != nil {
		return nil, errD
	}
	path := p.instructionsPath(id)
	if strings.TrimSpace(req.Instructions) == "" {
		if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
			p.OffLog.Errorf("Failed to delete the CLAUDE.md of %s: %v", id, err)
			return nil, errDetail(http.StatusInternalServerError, "Failed to delete CLAUDE.md")
		}
	} else if err := writeFileAtomic(path, []byte(req.Instructions), 0644); err != nil {
		p.OffLog.Errorf("Failed to write the CLAUDE.md of %s: %v", id, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to write CLAUDE.md")
	}
	if _, err := p.Db().UpdateEmployee(id, func(e *model.Employee) error {
		e.Name, e.Title = name, title
		return nil
	}); err != nil {
		p.OffLog.Errorf("Failed to save the profile of %s: %v", id, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to save the employee")
	}
	p.OffLog.Infof("Updated the profile of %s", id)
	p.notify(TopicEmployees)
	// unlocked GetProfile reads only
	return p.GetProfile(id)
}

// dirSize is the total size of the regular files under dir (0 if missing;
// unreadable entries are skipped).
func dirSize(dir string) int64 {
	var size int64
	_ = filepath.WalkDir(dir, func(_ string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.Type().IsRegular() {
			if info, err := d.Info(); err == nil {
				size += info.Size()
			}
		}
		return nil
	})
	return size
}

// canRehire reports whether f's employee id and folder are free.
func (p *Processor) canRehire(f *model.Former) bool {
	if _, err := p.Db().GetEmployee(f.EmployeeID); !errors.Is(err, context.ErrNotFound) {
		return false
	}
	dir, errD := ValidateFolder(p.office.cfg.Root, f.EmployeeID)
	if errD != nil {
		return false
	}
	taken, err := exists(dir)
	return err == nil && !taken
}

func (p *Processor) formerResponse(f *model.Former) model.ResponseFormer {
	var size int64
	if dir, errD := p.formerDir(f.ID); errD == nil {
		size = dirSize(dir)
	}
	return model.NewResponseFormer(f, size, p.canRehire(f))
}

// DismissEmployee stops the employee, moves the folder to .former and the
// record to the former bucket (A3). Nothing is deleted.
func (p *Processor) DismissEmployee(id string) (*model.ResponseFormer, *model.ErrorDetail) {
	p.office.mu.Lock()
	defer p.office.mu.Unlock()
	e, errD := p.stopLocked(id, false)
	if errD != nil {
		return nil, errD
	}
	// the shells work in the folder that is about to move
	if err := p.endShells(id); err != nil {
		p.OffLog.Warnf("Dismissing %s: failed to end the shells: %v", id, err)
	}

	now := time.Now()
	formerID := id + "-" + now.Format(formerTimeLayout)
	dst, errD := p.formerDir(formerID)
	if errD != nil {
		return nil, errD
	}
	taken, err := exists(dst)
	if err == nil && !taken {
		if _, dbErr := p.Db().GetFormer(formerID); dbErr == nil {
			taken = true
		}
	}
	if err != nil {
		p.OffLog.Errorf("Failed to check %s: %v", dst, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to dismiss the employee")
	}
	if taken {
		return nil, errDetail(http.StatusConflict, "Dismissed a moment ago: try again in a second")
	}
	if err := os.MkdirAll(p.formerRoot(), 0755); err != nil {
		p.OffLog.Errorf("Failed to create %s: %v", p.formerRoot(), err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to create the former employees' folder")
	}

	src := filepath.Join(p.office.cfg.Root, id)
	moved := false
	switch there, err := exists(src); {
	case err != nil:
		p.OffLog.Errorf("Failed to check %s: %v", src, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to dismiss the employee")
	case !there:
		p.OffLog.Warnf("Dismissing %s: the folder %s is missing", id, src)
	default:
		if err := os.Rename(src, dst); err != nil {
			p.OffLog.Errorf("Failed to move %s to %s: %v", src, dst, err)
			return nil, errDetail(http.StatusInternalServerError, "Failed to move the folder")
		}
		moved = true
	}

	f := &model.Former{
		ID:             formerID,
		EmployeeID:     e.ID,
		Name:           e.Name,
		Title:          e.Title,
		PermissionMode: e.PermissionMode,
		SessionID:      e.SessionID,
		TranscriptPath: e.TranscriptPath,
		CreatedAt:      e.CreatedAt,
		DismissedAt:    now.UTC(),
	}
	if err := p.Db().DismissEmployee(f); err != nil {
		if moved {
			if err := os.Rename(dst, src); err != nil {
				p.OffLog.Errorf("Failed to move %s back to %s: %v", dst, src, err)
			}
		}
		p.OffLog.Errorf("Failed to save the dismissal of %s: %v", id, err)
		if errors.Is(err, context.ErrExists) {
			return nil, errDetail(http.StatusConflict, "Dismissed a moment ago: try again in a second")
		}
		return nil, errDetail(http.StatusInternalServerError, "Failed to save the dismissal")
	}
	p.OffLog.Infof("Dismissed %s (%s): folder in %s", id, e.Name, dst)
	p.recordEvent(model.ActivityDismissed, id, e.Name, "")
	p.notify(TopicEmployees)
	r := p.formerResponse(f)
	return &r, nil
}

// ListFormer is every former employee, most recently dismissed first.
func (p *Processor) ListFormer() (*model.ResponseFormerList, *model.ErrorDetail) {
	list, err := p.Db().ListFormer()
	if err != nil {
		p.OffLog.Errorf("Failed to list the former employees: %v", err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to list the former employees")
	}
	sort.Slice(list, func(i, j int) bool {
		if !list[i].DismissedAt.Equal(list[j].DismissedAt) {
			return list[i].DismissedAt.After(list[j].DismissedAt)
		}
		return list[i].ID > list[j].ID
	})
	out := &model.ResponseFormerList{Former: make([]model.ResponseFormer, 0, len(list))}
	for _, f := range list {
		out.Former = append(out.Former, p.formerResponse(f))
	}
	return out, nil
}

// former is the stored former employee id, or a 404.
func (p *Processor) former(id string) (*model.Former, *model.ErrorDetail) {
	if !ValidFormerID(id) {
		return nil, errDetail(http.StatusNotFound, "No such former employee")
	}
	f, err := p.Db().GetFormer(id)
	if errors.Is(err, context.ErrNotFound) {
		return nil, errDetail(http.StatusNotFound, "No such former employee")
	}
	if err != nil {
		p.OffLog.Errorf("Failed to read former employee %s: %v", id, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to read the former employee")
	}
	return f, nil
}

// RehireEmployee moves the folder back, makes the former employee an
// employee again (same conversation) and starts them (A4). If the start
// fails the employee stays rehired and the answer is a 500.
func (p *Processor) RehireEmployee(formerID string) (*model.ResponseEmployee, *model.ErrorDetail) {
	p.office.mu.Lock()
	defer p.office.mu.Unlock()
	f, errD := p.former(formerID)
	if errD != nil {
		return nil, errD
	}
	src, errD := p.formerDir(formerID)
	if errD != nil {
		return nil, errD
	}
	dst, errD := ValidateFolder(p.office.cfg.Root, f.EmployeeID)
	if errD != nil {
		return nil, errD
	}
	if _, err := p.Db().GetEmployee(f.EmployeeID); err == nil {
		return nil, errDetail(http.StatusConflict, "An employee with the folder %s already exists", f.EmployeeID)
	} else if !errors.Is(err, context.ErrNotFound) {
		p.OffLog.Errorf("Failed to read employee %s: %v", f.EmployeeID, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to read the employee")
	}
	if taken, err := exists(dst); err != nil {
		p.OffLog.Errorf("Failed to check %s: %v", dst, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to rehire the employee")
	} else if taken {
		return nil, errDetail(http.StatusConflict, "The folder %s already exists", f.EmployeeID)
	}

	// undo puts the folder back where it was if saving fails
	var undo func()
	switch there, err := exists(src); {
	case err != nil:
		p.OffLog.Errorf("Failed to check %s: %v", src, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to rehire the employee")
	case !there:
		p.OffLog.Warnf("Rehiring %s: the folder %s is missing, starting with an empty one", f.EmployeeID, src)
		if err := os.Mkdir(dst, 0755); err != nil {
			p.OffLog.Errorf("Failed to create %s: %v", dst, err)
			return nil, errDetail(http.StatusInternalServerError, "Failed to create the folder")
		}
		undo = func() { _ = os.Remove(dst) }
	default:
		if err := os.Rename(src, dst); err != nil {
			p.OffLog.Errorf("Failed to move %s to %s: %v", src, dst, err)
			return nil, errDetail(http.StatusInternalServerError, "Failed to move the folder back")
		}
		undo = func() {
			if err := os.Rename(dst, src); err != nil {
				p.OffLog.Errorf("Failed to move %s back to %s: %v", dst, src, err)
			}
		}
	}

	e := &model.Employee{
		ID:             f.EmployeeID,
		Name:           f.Name,
		Title:          f.Title,
		PermissionMode: f.PermissionMode,
		SessionID:      f.SessionID,
		TranscriptPath: f.TranscriptPath,
		CreatedAt:      f.CreatedAt,
	}
	if err := p.Db().RehireEmployee(formerID, e); err != nil {
		undo()
		if errors.Is(err, context.ErrExists) {
			return nil, errDetail(http.StatusConflict, "An employee with the folder %s already exists", f.EmployeeID)
		}
		p.OffLog.Errorf("Failed to save the rehiring of %s: %v", formerID, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to save the employee")
	}
	p.OffLog.Infof("Rehired %s (%s) from %s", e.ID, e.Name, formerID)
	p.recordEvent(model.ActivityRehired, e.ID, e.Name, "")
	p.notify(TopicEmployees)

	started, errD := p.startLocked(e.ID, startOptions{})
	if errD != nil {
		status := http.StatusInternalServerError
		if errD.HttpStatus == http.StatusConflict {
			// office.maxActive reached (B7): rehired, off duty
			status = http.StatusConflict
		}
		return nil, errDetail(status, "The employee was rehired but could not start: %s", errD.Detail)
	}
	return started, nil
}

// DeleteFormer deletes a former employee's folder and record for good, and
// with PurgeTranscripts claude's transcripts of the folder (A5).
func (p *Processor) DeleteFormer(formerID string, req *model.RequestDeleteFormer) *model.ErrorDetail {
	p.office.mu.Lock()
	defer p.office.mu.Unlock()
	f, errD := p.former(formerID)
	if errD != nil {
		return errD
	}
	if req.Confirm != f.EmployeeID {
		return errDetail(http.StatusBadRequest, "Type the folder name %s to confirm", f.EmployeeID)
	}
	if req.PurgeTranscripts {
		if _, err := p.Db().GetEmployee(f.EmployeeID); err == nil {
			return errDetail(http.StatusConflict, "The current employee %s uses the same transcripts: delete without them", f.EmployeeID)
		} else if !errors.Is(err, context.ErrNotFound) {
			p.OffLog.Errorf("Failed to read employee %s: %v", f.EmployeeID, err)
			return errDetail(http.StatusInternalServerError, "Failed to read the employee")
		}
		// another former employee who had the same folder name shares the
		// transcripts too
		formers, err := p.Db().ListFormer()
		if err != nil {
			p.OffLog.Errorf("Failed to list former employees: %v", err)
			return errDetail(http.StatusInternalServerError, "Failed to list former employees")
		}
		for _, other := range formers {
			if other.ID != f.ID && other.EmployeeID == f.EmployeeID {
				return errDetail(http.StatusConflict, "The former employee %s uses the same transcripts: delete without them", other.ID)
			}
		}
	}
	dir, errD := p.formerDir(formerID)
	if errD != nil {
		return errD
	}
	var transcripts string
	if req.PurgeTranscripts {
		if !ValidID(f.EmployeeID) {
			return errDetail(http.StatusInternalServerError, "Invalid stored folder name")
		}
		var ok bool
		transcripts, ok = directChild(transcriptsDir(p.office.home), mangledPath(filepath.Join(p.office.cfg.Root, f.EmployeeID)))
		if !ok {
			p.OffLog.Errorf("Refusing to purge the transcripts of %s: bad path %q", formerID, transcripts)
			return errDetail(http.StatusInternalServerError, "Failed to delete the transcripts")
		}
	}

	if err := os.RemoveAll(dir); err != nil {
		p.OffLog.Errorf("Failed to delete %s: %v", dir, err)
		return errDetail(http.StatusInternalServerError, "Failed to delete the folder")
	}
	if transcripts != "" {
		if err := os.RemoveAll(transcripts); err != nil {
			p.OffLog.Errorf("Failed to delete %s: %v", transcripts, err)
			return errDetail(http.StatusInternalServerError, "Failed to delete the transcripts")
		}
	}
	if err := p.Db().DeleteFormer(formerID); err != nil && !errors.Is(err, context.ErrNotFound) {
		p.OffLog.Errorf("Failed to delete former employee %s: %v", formerID, err)
		return errDetail(http.StatusInternalServerError, "Failed to delete the record")
	}
	p.OffLog.Infof("Deleted former employee %s (folder %s, transcripts %q)", formerID, dir, transcripts)
	p.recordEvent(model.ActivityDeleted, f.EmployeeID, f.Name, "")
	return nil
}
