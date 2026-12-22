package processor

import (
	"backend/model"
	"net/http"
	"time"
)

const (
	// maxEvents is how many activity events are kept
	maxEvents = 500

	DefaultEventsLimit = 50
	MaxEventsLimit     = 200
)

// recordEvent adds an entry to the activity log (failures are logged only)
// and tells the live channel.
func (p *Processor) recordEvent(kind, employeeID, employeeName, detail string) {
	ev := &model.ActivityEvent{
		At:           time.Now().UTC(),
		Kind:         kind,
		EmployeeID:   employeeID,
		EmployeeName: employeeName,
		Detail:       detail,
	}
	if err := p.Db().AddEvent(ev, maxEvents); err != nil {
		p.OffLog.Errorf("Failed to record the activity %s of %s: %v", kind, employeeID, err)
		return
	}
	p.notify(TopicEvents)
}

// ListEvents is the newest limit (1–200) activity events, newest first.
func (p *Processor) ListEvents(limit int) (*model.ResponseActivityEventList, *model.ErrorDetail) {
	if limit < 1 || limit > MaxEventsLimit {
		return nil, errDetail(http.StatusBadRequest, "limit must be 1–%d", MaxEventsLimit)
	}
	list, err := p.Db().ListEvents(limit)
	if err != nil {
		p.OffLog.Errorf("Failed to list the activity: %v", err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to list the activity")
	}
	return &model.ResponseActivityEventList{Events: list}, nil
}
