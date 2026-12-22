package context

import (
	"backend/model"
	"errors"
	"fmt"
)

// ErrNotFound is returned when the record asked for does not exist.
var ErrNotFound = errors.New("not found")

// ErrExists is returned when creating a record whose key is taken.
var ErrExists = errors.New("already exists")

type DbIf interface {
	Release() error

	// GetEmployee is the employee id, or ErrNotFound
	GetEmployee(id string) (*model.Employee, error)
	// ListEmployees is every employee, in no particular order
	ListEmployees() ([]*model.Employee, error)
	// CreateEmployee stores a new employee, or ErrExists if the id is taken
	CreateEmployee(e *model.Employee) error
	// UpdateEmployee runs update on the employee id and stores the result,
	// all in one transaction (ErrNotFound if there is none; update's error
	// aborts without storing)
	UpdateEmployee(id string, update func(e *model.Employee) error) (*model.Employee, error)

	// GetFormer is the former employee id, or ErrNotFound
	GetFormer(id string) (*model.Former, error)
	// ListFormer is every former employee, in no particular order
	ListFormer() ([]*model.Former, error)
	// DeleteFormer deletes the former employee id (ErrNotFound if there is
	// none)
	DeleteFormer(id string) error
	// DismissEmployee deletes the employee f.EmployeeID and stores f, in one
	// transaction: ErrNotFound if there is no such employee, ErrExists if
	// f.ID is taken
	DismissEmployee(f *model.Former) error
	// RehireEmployee deletes the former employee formerID and stores e, in
	// one transaction: ErrNotFound if there is no such former employee,
	// ErrExists if e.ID is taken
	RehireEmployee(formerID string, e *model.Employee) error

	// AddEvent stores ev in the activity log under the next id (set in
	// ev.ID), then keeps only the newest keep events
	AddEvent(ev *model.ActivityEvent, keep int) error
	// ListEvents is the newest limit events, newest first
	ListEvents(limit int) ([]*model.ActivityEvent, error)
}

func newDb(dbType, dbPath string) (DbIf, error) {
	switch dbType {
	case "bbolt":
		return newBboltDb(dbPath)
	}
	return nil, fmt.Errorf("unsupported db type: %s", dbType)
}
