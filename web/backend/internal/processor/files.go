package processor

import (
	"backend/model"
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"syscall"
	"unicode/utf8"
)

// The employee's upload folder (docs/claude-office/files.md): what the user
// gives an employee to work on, <office.root>/<id>/upload. Every file
// operation goes through an os.Root opened on it, so neither ".." nor a
// symbolic link can reach outside.

// UploadDir is the upload folder's name in the employee's folder.
const UploadDir = "upload"

// MaxTextFile is the largest text file the web editor reads or writes.
const MaxTextFile = 1 << 20

// MaxCheckPaths bounds the paths of one CheckFiles.
const MaxCheckPaths = 10000

const (
	maxPathBytes      = 4096
	maxComponentBytes = 255
	// tempInfix marks an upload being written (".<name>.claufice-upload-<hex>");
	// the listing hides them
	tempInfix = ".claufice-upload-"
)

var errRootOp = errDetail(http.StatusBadRequest, "The upload folder itself cannot be deleted or moved")

// MaxUploadBytes is office.maxUploadMB in bytes.
func (p *Processor) MaxUploadBytes() int64 {
	return int64(p.office.cfg.MaxUploadMB) << 20
}

// CleanUploadPath checks a path relative to the upload folder and returns
// it as is ("" only when allowRoot: the folder itself).
func CleanUploadPath(rel string, allowRoot bool) (string, *model.ErrorDetail) {
	if rel == "" {
		if allowRoot {
			return "", nil
		}
		return "", errRootOp
	}
	invalid := errDetail(http.StatusBadRequest, "Invalid path")
	if len(rel) > maxPathBytes || !utf8.ValidString(rel) || strings.HasPrefix(rel, "/") {
		return "", invalid
	}
	for part := range strings.SplitSeq(rel, "/") {
		if part == "" || part == "." || part == ".." || len(part) > maxComponentBytes {
			return "", invalid
		}
		for _, r := range part {
			if r < 0x20 || r == 0x7f {
				return "", invalid
			}
		}
	}
	return rel, nil
}

// openUpload opens employee id's upload folder as an os.Root. A missing one
// is created with create, else nil (nothing in it yet).
func (p *Processor) openUpload(id string, create bool) (*os.Root, *model.ErrorDetail) {
	if _, errD := p.employee(id); errD != nil {
		return nil, errD
	}
	dir := filepath.Join(p.office.cfg.Root, id)
	up := filepath.Join(dir, UploadDir)
	info, err := os.Lstat(up)
	if errors.Is(err, fs.ErrNotExist) {
		if !create {
			return nil, nil
		}
		if ok, _ := exists(dir); !ok {
			return nil, errDetail(http.StatusInternalServerError, "The employee's folder is missing")
		}
		if err := os.Mkdir(up, 0755); err != nil && !errors.Is(err, fs.ErrExist) {
			p.OffLog.Errorf("Failed to create %s: %v", up, err)
			return nil, errDetail(http.StatusInternalServerError, "Failed to create the folder")
		}
		info, err = os.Lstat(up)
	}
	if err != nil {
		p.OffLog.Errorf("Failed to read %s: %v", up, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to read the upload folder")
	}
	if !info.IsDir() {
		// a link (possibly to anywhere) or a file
		return nil, errDetail(http.StatusInternalServerError, "The upload folder is not a plain folder")
	}
	root, err := os.OpenRoot(up)
	if err != nil {
		p.OffLog.Errorf("Failed to open %s: %v", up, err)
		return nil, errDetail(http.StatusInternalServerError, "Failed to read the upload folder")
	}
	return root, nil
}

// fsError turns a file error on rel into an answer; fallback is the 500
// message.
func (p *Processor) fsError(err error, rel, fallback string) *model.ErrorDetail {
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return errDetail(http.StatusNotFound, "No such file or folder")
	case errors.Is(err, syscall.ENOTDIR), errors.Is(err, fs.ErrExist), errors.Is(err, syscall.EISDIR), errors.Is(err, syscall.ENOTEMPTY):
		return errDetail(http.StatusConflict, "A file or folder is in the way: %s", rel)
	case strings.Contains(err.Error(), "path escapes"):
		// a link out of the upload folder
		return errDetail(http.StatusBadRequest, "Invalid path")
	}
	p.OffLog.Errorf("%s (%s): %v", fallback, rel, err)
	return errDetail(http.StatusInternalServerError, "%s", fallback)
}

func entryOf(rel string, info fs.FileInfo) model.FileEntry {
	e := model.FileEntry{Name: path.Base(rel), Path: rel, Type: model.FileTypeFile, Size: info.Size(), ModifiedAt: info.ModTime().UTC()}
	switch {
	case info.Mode()&fs.ModeSymlink != 0:
		e.Type = model.FileTypeLink
	case info.IsDir():
		e.Type = model.FileTypeDir
		e.Size = 0
	}
	return e
}

func (p *Processor) entry(root *os.Root, rel string) (*model.FileEntry, *model.ErrorDetail) {
	info, err := root.Lstat(rel)
	if err != nil {
		return nil, p.fsError(err, rel, "Failed to read the upload folder")
	}
	e := entryOf(rel, info)
	return &e, nil
}

// ListFiles lists folder dir of employee id's upload folder: folders first,
// then by name.
func (p *Processor) ListFiles(id, dir string) (*model.ResponseFileList, *model.ErrorDetail) {
	dir, errD := CleanUploadPath(dir, true)
	if errD != nil {
		return nil, errD
	}
	out := &model.ResponseFileList{Path: dir, Entries: []model.FileEntry{}, MaxUploadBytes: p.MaxUploadBytes()}
	root, errD := p.openUpload(id, false)
	if errD != nil {
		return nil, errD
	}
	if root == nil {
		if dir != "" {
			return nil, errDetail(http.StatusNotFound, "No such file or folder")
		}
		return out, nil
	}
	defer func() { _ = root.Close() }()
	name := dir
	if name == "" {
		name = "."
	}
	info, err := root.Stat(name)
	if err != nil {
		return nil, p.fsError(err, dir, "Failed to read the upload folder")
	}
	if !info.IsDir() {
		return nil, errDetail(http.StatusBadRequest, "Not a folder: %s", dir)
	}
	f, err := root.Open(name)
	if err != nil {
		return nil, p.fsError(err, dir, "Failed to read the upload folder")
	}
	defer func() { _ = f.Close() }()
	items, err := f.ReadDir(-1)
	if err != nil {
		return nil, p.fsError(err, dir, "Failed to read the upload folder")
	}
	for _, item := range items {
		if strings.Contains(item.Name(), tempInfix) {
			continue
		}
		info, err := item.Info()
		if err != nil {
			// gone since the folder was read
			continue
		}
		out.Entries = append(out.Entries, entryOf(path.Join(dir, item.Name()), info))
	}
	sort.Slice(out.Entries, func(i, j int) bool {
		a, b := out.Entries[i], out.Entries[j]
		if (a.Type == model.FileTypeDir) != (b.Type == model.FileTypeDir) {
			return a.Type == model.FileTypeDir
		}
		return a.Name < b.Name
	})
	return out, nil
}

// CheckFiles tells which of paths exist and which cannot be written.
func (p *Processor) CheckFiles(id string, req *model.RequestCheckFiles) (*model.ResponseCheckFiles, *model.ErrorDetail) {
	if len(req.Paths) > MaxCheckPaths {
		return nil, errDetail(http.StatusBadRequest, "Too many paths (at most %d)", MaxCheckPaths)
	}
	for _, rel := range req.Paths {
		if _, errD := CleanUploadPath(rel, false); errD != nil {
			return nil, errD
		}
	}
	out := &model.ResponseCheckFiles{Existing: []string{}, Blocked: []string{}}
	root, errD := p.openUpload(id, false)
	if errD != nil || root == nil {
		return out, errD
	}
	defer func() { _ = root.Close() }()
	for _, rel := range req.Paths {
		info, err := root.Lstat(rel)
		switch {
		case err == nil && info.IsDir():
			out.Blocked = append(out.Blocked, rel)
		case err == nil:
			out.Existing = append(out.Existing, rel)
		case !errors.Is(err, fs.ErrNotExist):
			// e.g. ENOTDIR: a parent is a file
			out.Blocked = append(out.Blocked, rel)
		default:
			if blockedParent(root, rel) {
				out.Blocked = append(out.Blocked, rel)
			}
		}
	}
	return out, nil
}

// blockedParent reports whether a parent of rel exists but is no folder.
func blockedParent(root *os.Root, rel string) bool {
	for parent := path.Dir(rel); parent != "."; parent = path.Dir(parent) {
		info, err := root.Stat(parent)
		if err == nil {
			return !info.IsDir()
		}
		if !errors.Is(err, fs.ErrNotExist) {
			return true
		}
	}
	return false
}

func tempName(rel string) (string, error) {
	b := make([]byte, 8)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	base := path.Base(rel)
	suffix := tempInfix + hex.EncodeToString(b)
	if room := maxComponentBytes - 1 - len(suffix); len(base) > room {
		base = strings.ToValidUTF8(base[:room], "")
	}
	return path.Join(path.Dir(rel), "."+base+suffix), nil
}

// mkParents creates rel's parent folders.
func (p *Processor) mkParents(root *os.Root, rel string) *model.ErrorDetail {
	parent := path.Dir(rel)
	if parent == "." {
		return nil
	}
	if err := root.MkdirAll(parent, 0755); err != nil {
		return p.fsError(err, parent, "Failed to create the folder")
	}
	return nil
}

// writeAtomic writes r to rel through a temporary file renamed over it.
// tooLarge tells a size-limit read error apart (it answers that error).
func (p *Processor) writeAtomic(root *os.Root, rel string, r io.Reader, perm fs.FileMode, tooLarge func(error) *model.ErrorDetail) *model.ErrorDetail {
	tmp, err := tempName(rel)
	if err != nil {
		return p.fsError(err, rel, "Failed to write the file")
	}
	f, err := root.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, perm)
	if err != nil {
		return p.fsError(err, rel, "Failed to write the file")
	}
	_, err = io.Copy(f, r)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = root.Rename(tmp, rel)
	}
	if err != nil {
		_ = root.Remove(tmp)
		if tooLarge != nil {
			if errD := tooLarge(err); errD != nil {
				return errD
			}
		}
		return p.fsError(err, rel, "Failed to write the file")
	}
	return nil
}

// UploadFile writes body to rel, creating the parent folders. Without
// overwrite an existing file answers 409; a folder there always does.
// tooLarge recognizes the body's size-limit error.
func (p *Processor) UploadFile(id, rel string, overwrite bool, body io.Reader, tooLarge func(error) *model.ErrorDetail) (*model.FileEntry, *model.ErrorDetail) {
	rel, errD := CleanUploadPath(rel, false)
	if errD != nil {
		return nil, errD
	}
	root, errD := p.openUpload(id, true)
	if errD != nil {
		return nil, errD
	}
	defer func() { _ = root.Close() }()
	if errD := p.mkParents(root, rel); errD != nil {
		return nil, errD
	}
	if info, err := root.Lstat(rel); err == nil {
		if info.IsDir() {
			return nil, errDetail(http.StatusConflict, "A file or folder is in the way: %s", rel)
		}
		if !overwrite {
			return nil, errDetail(http.StatusConflict, "Already exists: %s", rel)
		}
	}
	if errD := p.writeAtomic(root, rel, body, 0644, tooLarge); errD != nil {
		return nil, errD
	}
	return p.entry(root, rel)
}

// CreateFolder creates folder rel and its parents (fine when it exists).
func (p *Processor) CreateFolder(id string, req *model.RequestCreateFolder) (*model.FileEntry, *model.ErrorDetail) {
	rel, errD := CleanUploadPath(req.Path, false)
	if errD != nil {
		return nil, errD
	}
	root, errD := p.openUpload(id, true)
	if errD != nil {
		return nil, errD
	}
	defer func() { _ = root.Close() }()
	if err := root.MkdirAll(rel, 0755); err != nil {
		return nil, p.fsError(err, rel, "Failed to create the folder")
	}
	return p.entry(root, rel)
}

func fileVersion(info fs.FileInfo) string {
	return fmt.Sprintf("%d-%d", info.ModTime().UnixNano(), info.Size())
}

// openFile opens rel for reading; a folder answers 400.
func (p *Processor) openFile(root *os.Root, rel string) (*os.File, fs.FileInfo, *model.ErrorDetail) {
	f, err := root.Open(rel)
	if err != nil {
		return nil, nil, p.fsError(err, rel, "Failed to read the upload folder")
	}
	info, err := f.Stat()
	if err != nil {
		_ = f.Close()
		return nil, nil, p.fsError(err, rel, "Failed to read the upload folder")
	}
	if !info.Mode().IsRegular() {
		_ = f.Close()
		return nil, nil, errDetail(http.StatusBadRequest, "Not a file: %s", rel)
	}
	return f, info, nil
}

// ReadTextFile reads a text file to edit: at most MaxTextFile, UTF-8, no NUL.
func (p *Processor) ReadTextFile(id, rel string) (*model.TextFile, *model.ErrorDetail) {
	rel, errD := CleanUploadPath(rel, false)
	if errD != nil {
		return nil, errD
	}
	root, errD := p.openUpload(id, false)
	if errD != nil {
		return nil, errD
	}
	if root == nil {
		return nil, errDetail(http.StatusNotFound, "No such file or folder")
	}
	defer func() { _ = root.Close() }()
	f, info, errD := p.openFile(root, rel)
	if errD != nil {
		return nil, errD
	}
	defer func() { _ = f.Close() }()
	if info.Size() > MaxTextFile {
		return nil, errDetail(http.StatusUnsupportedMediaType, "Too large to edit (over 1 MiB)")
	}
	data, err := io.ReadAll(io.LimitReader(f, MaxTextFile+1))
	if err != nil {
		return nil, p.fsError(err, rel, "Failed to read the upload folder")
	}
	if len(data) > MaxTextFile {
		return nil, errDetail(http.StatusUnsupportedMediaType, "Too large to edit (over 1 MiB)")
	}
	if !utf8.Valid(data) || bytes.IndexByte(data, 0) >= 0 {
		return nil, errDetail(http.StatusUnsupportedMediaType, "Not a text file")
	}
	return &model.TextFile{Path: rel, Content: string(data), Version: fileVersion(info)}, nil
}

// WriteTextFile saves a text file. With Version, 409 when the file changed
// since; with Create, 409 when it exists.
func (p *Processor) WriteTextFile(id string, req *model.RequestWriteTextFile) (*model.TextFile, *model.ErrorDetail) {
	rel, errD := CleanUploadPath(req.Path, false)
	if errD != nil {
		return nil, errD
	}
	if len(req.Content) > MaxTextFile {
		return nil, errDetail(http.StatusRequestEntityTooLarge, "The text is larger than 1 MiB")
	}
	root, errD := p.openUpload(id, true)
	if errD != nil {
		return nil, errD
	}
	defer func() { _ = root.Close() }()
	perm := fs.FileMode(0644)
	info, err := root.Stat(rel)
	switch {
	case err == nil && !info.Mode().IsRegular():
		return nil, errDetail(http.StatusConflict, "A file or folder is in the way: %s", rel)
	case err == nil && req.Create:
		return nil, errDetail(http.StatusConflict, "Already exists: %s", rel)
	case err == nil && req.Version != "" && fileVersion(info) != req.Version:
		return nil, errDetail(http.StatusConflict, "The file changed since it was opened")
	case err == nil:
		perm = info.Mode().Perm()
	case !errors.Is(err, fs.ErrNotExist):
		return nil, p.fsError(err, rel, "Failed to write the file")
	case req.Version != "":
		// deleted since it was read
		return nil, errDetail(http.StatusConflict, "The file changed since it was opened")
	}
	if errD := p.mkParents(root, rel); errD != nil {
		return nil, errD
	}
	if errD := p.writeAtomic(root, rel, strings.NewReader(req.Content), perm, nil); errD != nil {
		return nil, errD
	}
	info, err = root.Stat(rel)
	if err != nil {
		return nil, p.fsError(err, rel, "Failed to write the file")
	}
	return &model.TextFile{Path: rel, Content: req.Content, Version: fileVersion(info)}, nil
}

// OpenDownload opens file rel to send; the caller closes it.
func (p *Processor) OpenDownload(id, rel string) (*os.File, fs.FileInfo, *model.ErrorDetail) {
	rel, errD := CleanUploadPath(rel, false)
	if errD != nil {
		return nil, nil, errD
	}
	root, errD := p.openUpload(id, false)
	if errD != nil {
		return nil, nil, errD
	}
	if root == nil {
		return nil, nil, errDetail(http.StatusNotFound, "No such file or folder")
	}
	// the file stays open after the root closes
	defer func() { _ = root.Close() }()
	return p.openFile(root, rel)
}

// MoveFile renames or moves a file or folder; the target must not exist.
func (p *Processor) MoveFile(id string, req *model.RequestMoveFile) (*model.FileEntry, *model.ErrorDetail) {
	from, errD := CleanUploadPath(req.From, false)
	if errD != nil {
		return nil, errD
	}
	to, errD := CleanUploadPath(req.To, false)
	if errD != nil {
		return nil, errD
	}
	root, errD := p.openUpload(id, false)
	if errD != nil {
		return nil, errD
	}
	if root == nil {
		return nil, errDetail(http.StatusNotFound, "No such file or folder")
	}
	defer func() { _ = root.Close() }()
	info, err := root.Lstat(from)
	if err != nil {
		return nil, p.fsError(err, from, "Failed to move")
	}
	if from == to {
		e := entryOf(from, info)
		return &e, nil
	}
	if info.IsDir() && strings.HasPrefix(to, from+"/") {
		return nil, errDetail(http.StatusBadRequest, "Cannot move a folder into itself")
	}
	if _, err := root.Lstat(to); err == nil {
		return nil, errDetail(http.StatusConflict, "Already exists: %s", to)
	}
	if errD := p.mkParents(root, to); errD != nil {
		return nil, errD
	}
	if err := root.Rename(from, to); err != nil {
		return nil, p.fsError(err, to, "Failed to move")
	}
	return p.entry(root, to)
}

// DeleteFile deletes a file, or a folder with everything in it.
func (p *Processor) DeleteFile(id, rel string) *model.ErrorDetail {
	rel, errD := CleanUploadPath(rel, false)
	if errD != nil {
		return errD
	}
	root, errD := p.openUpload(id, false)
	if errD != nil {
		return errD
	}
	if root == nil {
		return errDetail(http.StatusNotFound, "No such file or folder")
	}
	defer func() { _ = root.Close() }()
	if _, err := root.Lstat(rel); err != nil {
		return p.fsError(err, rel, "Failed to delete")
	}
	if err := root.RemoveAll(rel); err != nil {
		return p.fsError(err, rel, "Failed to delete")
	}
	return nil
}
