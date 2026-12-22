package context

import (
	"backend/model"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"go.etcd.io/bbolt"
)

var employeesBucket = []byte("employees")

type bboltDb struct {
	db *bbolt.DB
}

func newBboltDb(dbPath string) (*bboltDb, error) {
	if err := os.MkdirAll(filepath.Dir(dbPath), 0755); err != nil {
		return nil, fmt.Errorf("failed to create DB directory: %v", err)
	}

	db, err := bbolt.Open(dbPath, 0600, &bbolt.Options{Timeout: 1 * time.Second})
	if err != nil {
		return nil, fmt.Errorf("failed to open DB: %v", err)
	}

	if err := db.Update(func(tx *bbolt.Tx) error {
		_, err := tx.CreateBucketIfNotExists(employeesBucket)
		return err
	}); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("failed to create buckets: %v", err)
	}

	return &bboltDb{
		db: db,
	}, nil
}

func (b *bboltDb) Release() error {
	if b.db != nil {
		return b.db.Close()
	}
	return nil
}

// storedEmployee is an employee as stored: model.Employee keeps
// TranscriptPath out of its JSON (it never goes to the browser), the DB
// keeps it.
type storedEmployee struct {
	model.Employee
	TranscriptPath string `json:"transcriptPath,omitempty"`
}

func encodeEmployee(e *model.Employee) ([]byte, error) {
	return json.Marshal(storedEmployee{Employee: *e, TranscriptPath: e.TranscriptPath})
}

func decodeEmployee(data []byte) (*model.Employee, error) {
	var s storedEmployee
	if err := json.Unmarshal(data, &s); err != nil {
		return nil, err
	}
	e := s.Employee
	e.TranscriptPath = s.TranscriptPath
	return &e, nil
}

func (b *bboltDb) GetEmployee(id string) (*model.Employee, error) {
	var e *model.Employee
	err := b.db.View(func(tx *bbolt.Tx) error {
		data := tx.Bucket(employeesBucket).Get([]byte(id))
		if data == nil {
			return ErrNotFound
		}
		var err error
		e, err = decodeEmployee(data)
		return err
	})
	return e, err
}

func (b *bboltDb) ListEmployees() ([]*model.Employee, error) {
	list := []*model.Employee{}
	err := b.db.View(func(tx *bbolt.Tx) error {
		return tx.Bucket(employeesBucket).ForEach(func(_, data []byte) error {
			e, err := decodeEmployee(data)
			if err != nil {
				return err
			}
			list = append(list, e)
			return nil
		})
	})
	return list, err
}

func (b *bboltDb) CreateEmployee(e *model.Employee) error {
	data, err := encodeEmployee(e)
	if err != nil {
		return err
	}
	return b.db.Update(func(tx *bbolt.Tx) error {
		bucket := tx.Bucket(employeesBucket)
		if bucket.Get([]byte(e.ID)) != nil {
			return ErrExists
		}
		return bucket.Put([]byte(e.ID), data)
	})
}

func (b *bboltDb) UpdateEmployee(id string, update func(e *model.Employee) error) (*model.Employee, error) {
	var e *model.Employee
	err := b.db.Update(func(tx *bbolt.Tx) error {
		bucket := tx.Bucket(employeesBucket)
		data := bucket.Get([]byte(id))
		if data == nil {
			return ErrNotFound
		}
		var err error
		if e, err = decodeEmployee(data); err != nil {
			return err
		}
		if err := update(e); err != nil {
			return err
		}
		e.ID = id
		if data, err = encodeEmployee(e); err != nil {
			return err
		}
		return bucket.Put([]byte(id), data)
	})
	if err != nil {
		return nil, err
	}
	return e, nil
}
