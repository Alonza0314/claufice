package context

import (
	"backend/model"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"go.etcd.io/bbolt"
)

var (
	employeesBucket = []byte("employees")
	formerBucket    = []byte("former")
	// eventsBucket is the activity log, keyed by the id as 8 big-endian
	// bytes (bbolt keeps keys sorted: oldest first)
	eventsBucket = []byte("events")
)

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
		for _, name := range [][]byte{employeesBucket, formerBucket, eventsBucket} {
			if _, err := tx.CreateBucketIfNotExists(name); err != nil {
				return err
			}
		}
		return nil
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

func decodeFormer(data []byte) (*model.Former, error) {
	var f model.Former
	if err := json.Unmarshal(data, &f); err != nil {
		return nil, err
	}
	return &f, nil
}

func (b *bboltDb) GetFormer(id string) (*model.Former, error) {
	var f *model.Former
	err := b.db.View(func(tx *bbolt.Tx) error {
		data := tx.Bucket(formerBucket).Get([]byte(id))
		if data == nil {
			return ErrNotFound
		}
		var err error
		f, err = decodeFormer(data)
		return err
	})
	return f, err
}

func (b *bboltDb) ListFormer() ([]*model.Former, error) {
	list := []*model.Former{}
	err := b.db.View(func(tx *bbolt.Tx) error {
		return tx.Bucket(formerBucket).ForEach(func(_, data []byte) error {
			f, err := decodeFormer(data)
			if err != nil {
				return err
			}
			list = append(list, f)
			return nil
		})
	})
	return list, err
}

func (b *bboltDb) DeleteFormer(id string) error {
	return b.db.Update(func(tx *bbolt.Tx) error {
		bucket := tx.Bucket(formerBucket)
		if bucket.Get([]byte(id)) == nil {
			return ErrNotFound
		}
		return bucket.Delete([]byte(id))
	})
}

func (b *bboltDb) DismissEmployee(f *model.Former) error {
	data, err := json.Marshal(f)
	if err != nil {
		return err
	}
	return b.db.Update(func(tx *bbolt.Tx) error {
		employees, former := tx.Bucket(employeesBucket), tx.Bucket(formerBucket)
		if employees.Get([]byte(f.EmployeeID)) == nil {
			return ErrNotFound
		}
		if former.Get([]byte(f.ID)) != nil {
			return ErrExists
		}
		if err := employees.Delete([]byte(f.EmployeeID)); err != nil {
			return err
		}
		return former.Put([]byte(f.ID), data)
	})
}

func (b *bboltDb) RehireEmployee(formerID string, e *model.Employee) error {
	data, err := encodeEmployee(e)
	if err != nil {
		return err
	}
	return b.db.Update(func(tx *bbolt.Tx) error {
		employees, former := tx.Bucket(employeesBucket), tx.Bucket(formerBucket)
		if former.Get([]byte(formerID)) == nil {
			return ErrNotFound
		}
		if employees.Get([]byte(e.ID)) != nil {
			return ErrExists
		}
		if err := former.Delete([]byte(formerID)); err != nil {
			return err
		}
		return employees.Put([]byte(e.ID), data)
	})
}

func eventKey(id int64) []byte {
	key := make([]byte, 8)
	binary.BigEndian.PutUint64(key, uint64(id))
	return key
}

func (b *bboltDb) AddEvent(ev *model.ActivityEvent, keep int) error {
	return b.db.Update(func(tx *bbolt.Tx) error {
		bucket := tx.Bucket(eventsBucket)
		seq, err := bucket.NextSequence()
		if err != nil {
			return err
		}
		ev.ID = int64(seq)
		data, err := json.Marshal(ev)
		if err != nil {
			return err
		}
		if err := bucket.Put(eventKey(ev.ID), data); err != nil {
			return err
		}
		// the oldest beyond keep go: walk back from the newest
		var old [][]byte
		c := bucket.Cursor()
		n := 0
		for k, _ := c.Last(); k != nil; k, _ = c.Prev() {
			if n++; n > keep {
				old = append(old, append([]byte(nil), k...))
			}
		}
		for _, k := range old {
			if err := bucket.Delete(k); err != nil {
				return err
			}
		}
		return nil
	})
}

func (b *bboltDb) ListEvents(limit int) ([]*model.ActivityEvent, error) {
	list := []*model.ActivityEvent{}
	err := b.db.View(func(tx *bbolt.Tx) error {
		c := tx.Bucket(eventsBucket).Cursor()
		for k, data := c.Last(); k != nil && len(list) < limit; k, data = c.Prev() {
			var ev model.ActivityEvent
			if err := json.Unmarshal(data, &ev); err != nil {
				return err
			}
			list = append(list, &ev)
		}
		return nil
	})
	return list, err
}
