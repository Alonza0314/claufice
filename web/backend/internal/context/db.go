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
}

func newDb(dbType, dbPath string) (DbIf, error) {
	switch dbType {
	case "bbolt":
		return newBboltDb(dbPath)
	}
	return nil, fmt.Errorf("unsupported db type: %s", dbType)
}
