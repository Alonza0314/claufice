package internal

import (
	"backend/config"
	"backend/model"
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// filesSetup is a signed-in client and the folder of employee alice.
func filesSetup(t *testing.T, edit func(cfg *config.Config)) (*backend, *client, string) {
	t.Helper()
	var office config.OfficeIE
	b := newTestBackend(t, func(cfg *config.Config) {
		if edit != nil {
			edit(cfg)
		}
		office = cfg.Office
	})
	if err := b.Processor.Db().CreateEmployee(&model.Employee{ID: "alice", Name: "Alice", PermissionMode: "manual", CreatedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	folder := filepath.Join(office.Root, "alice")
	if err := os.MkdirAll(folder, 0755); err != nil {
		t.Fatal(err)
	}
	cl := newClient(t, b)
	if w := cl.login("admin", "0000"); w.Code != http.StatusOK {
		t.Fatalf("login: %d", w.Code)
	}
	return b, cl, folder
}

// upload posts data to path (raw body, as the page does).
func upload(cl *client, rel string, data []byte, overwrite bool) *httptest.ResponseRecorder {
	cl.t.Helper()
	q := url.Values{"path": {rel}}
	if overwrite {
		q.Set("overwrite", "true")
	}
	req := httptest.NewRequest(http.MethodPost, "/api/employees/alice/files/upload?"+q.Encode(), bytes.NewReader(data))
	req.RemoteAddr = cl.remote
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set(csrfHeader, cl.cookies[csrfCookie].Value)
	for _, c := range cl.cookies {
		req.AddCookie(c)
	}
	w := httptest.NewRecorder()
	cl.b.router.ServeHTTP(w, req)
	return w
}

func listFiles(t *testing.T, cl *client, dir string) model.ResponseFileList {
	t.Helper()
	w := cl.do(http.MethodGet, "/api/employees/alice/files?path="+url.QueryEscape(dir), "", "")
	var out model.ResponseFileList
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &out) != nil {
		t.Fatalf("list %q: %d %s", dir, w.Code, w.Body)
	}
	return out
}

func names(list model.ResponseFileList) string {
	var out []string
	for _, e := range list.Entries {
		out = append(out, e.Name+":"+e.Type)
	}
	return strings.Join(out, ",")
}

func jsonBody(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}

func TestFilesUploadListDelete(t *testing.T) {
	_, cl, folder := filesSetup(t, nil)
	up := filepath.Join(folder, "upload")

	// nothing yet: empty, and the folder is not created by reading
	if got := listFiles(t, cl, ""); len(got.Entries) != 0 || got.MaxUploadBytes != 1024<<20 {
		t.Fatalf("empty list: %+v", got)
	}
	if fileThere(up) {
		t.Fatal("listing created upload/")
	}

	if w := upload(cl, "docs/a/report.txt", []byte("hello"), false); w.Code != http.StatusCreated {
		t.Fatalf("upload: %d %s", w.Code, w.Body)
	}
	if data, err := os.ReadFile(filepath.Join(up, "docs/a/report.txt")); err != nil || string(data) != "hello" {
		t.Fatalf("on disk: %q %v", data, err)
	}
	if w := upload(cl, "z.bin", []byte{0, 1, 2}, false); w.Code != http.StatusCreated {
		t.Fatalf("upload z: %d %s", w.Code, w.Body)
	}
	// folders first, then by name; a leftover temporary file is hidden
	if err := os.WriteFile(filepath.Join(up, ".x.claufice-upload-00"), nil, 0644); err != nil {
		t.Fatal(err)
	}
	if got := names(listFiles(t, cl, "")); got != "docs:dir,z.bin:file" {
		t.Fatalf("root: %s", got)
	}
	if got := listFiles(t, cl, "docs/a"); names(got) != "report.txt:file" || got.Entries[0].Path != "docs/a/report.txt" || got.Entries[0].Size != 5 {
		t.Fatalf("docs/a: %+v", got)
	}
	if w := cl.do(http.MethodGet, "/api/employees/alice/files?path=z.bin", "", ""); w.Code != http.StatusBadRequest {
		t.Fatalf("list a file: %d", w.Code)
	}
	if w := cl.do(http.MethodGet, "/api/employees/alice/files?path=nope", "", ""); w.Code != http.StatusNotFound {
		t.Fatalf("list missing: %d", w.Code)
	}

	// same name: 409 unless overwrite; a folder in the way always 409
	if w := upload(cl, "z.bin", []byte("new"), false); w.Code != http.StatusConflict {
		t.Fatalf("existing: %d", w.Code)
	}
	if w := upload(cl, "z.bin", []byte("new"), true); w.Code != http.StatusCreated {
		t.Fatalf("overwrite: %d %s", w.Code, w.Body)
	}
	if data, _ := os.ReadFile(filepath.Join(up, "z.bin")); string(data) != "new" {
		t.Fatalf("overwritten: %q", data)
	}
	if w := upload(cl, "docs", []byte("x"), true); w.Code != http.StatusConflict {
		t.Fatalf("folder in the way: %d", w.Code)
	}
	if w := upload(cl, "z.bin/inner", []byte("x"), true); w.Code != http.StatusConflict {
		t.Fatalf("file as a parent: %d %s", w.Code, w.Body)
	}

	// check before an upload
	w := cl.do(http.MethodPost, "/api/employees/alice/files/check", jsonBody(model.RequestCheckFiles{Paths: []string{"z.bin", "docs", "z.bin/x", "fresh/new.txt"}}), "")
	var check model.ResponseCheckFiles
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &check) != nil {
		t.Fatalf("check: %d %s", w.Code, w.Body)
	}
	if strings.Join(check.Existing, ",") != "z.bin" || strings.Join(check.Blocked, ",") != "docs,z.bin/x" {
		t.Fatalf("check: %+v", check)
	}

	// folders
	if w := cl.do(http.MethodPost, "/api/employees/alice/files/folders", jsonBody(model.RequestCreateFolder{Path: "empty/inner"}), ""); w.Code != http.StatusCreated {
		t.Fatalf("folder: %d %s", w.Code, w.Body)
	}
	if w := cl.do(http.MethodPost, "/api/employees/alice/files/folders", jsonBody(model.RequestCreateFolder{Path: "empty/inner"}), ""); w.Code != http.StatusCreated {
		t.Fatalf("folder again: %d", w.Code)
	}
	if w := cl.do(http.MethodPost, "/api/employees/alice/files/folders", jsonBody(model.RequestCreateFolder{Path: "z.bin"}), ""); w.Code != http.StatusConflict {
		t.Fatalf("folder over a file: %d", w.Code)
	}

	// move
	move := func(from, to string) *httptest.ResponseRecorder {
		return cl.do(http.MethodPatch, "/api/employees/alice/files", jsonBody(model.RequestMoveFile{From: from, To: to}), "")
	}
	if w := move("z.bin", "bin/z2.bin"); w.Code != http.StatusOK {
		t.Fatalf("move: %d %s", w.Code, w.Body)
	}
	if !fileThere(filepath.Join(up, "bin/z2.bin")) || fileThere(filepath.Join(up, "z.bin")) {
		t.Fatal("not moved")
	}
	if w := move("docs", "docs/a/b"); w.Code != http.StatusBadRequest {
		t.Fatalf("into itself: %d", w.Code)
	}
	if w := move("docs", "bin"); w.Code != http.StatusConflict {
		t.Fatalf("onto existing: %d", w.Code)
	}
	if w := move("gone", "x"); w.Code != http.StatusNotFound {
		t.Fatalf("missing: %d", w.Code)
	}

	// delete
	if w := cl.do(http.MethodDelete, "/api/employees/alice/files?path=docs", "", ""); w.Code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", w.Code, w.Body)
	}
	if fileThere(filepath.Join(up, "docs")) {
		t.Fatal("not deleted")
	}
	if w := cl.do(http.MethodDelete, "/api/employees/alice/files?path=docs", "", ""); w.Code != http.StatusNotFound {
		t.Fatalf("delete again: %d", w.Code)
	}
	if w := cl.do(http.MethodDelete, "/api/employees/alice/files?path=", "", ""); w.Code != http.StatusBadRequest {
		t.Fatalf("delete the upload folder: %d", w.Code)
	}
	if !fileThere(up) {
		t.Fatal("upload/ deleted")
	}
	if w := cl.do(http.MethodDelete, "/api/employees/alice/files?path=x", "", "-"); w.Code != http.StatusForbidden {
		t.Fatalf("no CSRF: %d", w.Code)
	}
}

func TestFilesText(t *testing.T) {
	_, cl, folder := filesSetup(t, nil)
	up := filepath.Join(folder, "upload")
	read := func(rel string) (*httptest.ResponseRecorder, model.TextFile) {
		w := cl.do(http.MethodGet, "/api/employees/alice/files/text?path="+url.QueryEscape(rel), "", "")
		var out model.TextFile
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		return w, out
	}
	write := func(req model.RequestWriteTextFile) (*httptest.ResponseRecorder, model.TextFile) {
		w := cl.do(http.MethodPut, "/api/employees/alice/files/text", jsonBody(req), "")
		var out model.TextFile
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		return w, out
	}

	// create, then refuse to create again
	if w, _ := write(model.RequestWriteTextFile{Path: "notes/todo.md", Content: "# 待辦\n", Create: true}); w.Code != http.StatusOK {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	if w, _ := write(model.RequestWriteTextFile{Path: "notes/todo.md", Content: "x", Create: true}); w.Code != http.StatusConflict {
		t.Fatalf("create again: %d", w.Code)
	}
	w, text := read("notes/todo.md")
	if w.Code != http.StatusOK || text.Content != "# 待辦\n" || text.Version == "" {
		t.Fatalf("read: %d %+v", w.Code, text)
	}

	// save with the version read; a stale version is refused
	w, saved := write(model.RequestWriteTextFile{Path: "notes/todo.md", Content: "one", Version: text.Version})
	if w.Code != http.StatusOK || saved.Version == text.Version {
		t.Fatalf("save: %d %+v", w.Code, saved)
	}
	// claude changes it meanwhile
	if err := os.WriteFile(filepath.Join(up, "notes/todo.md"), []byte("claude's"), 0644); err != nil {
		t.Fatal(err)
	}
	if w, _ := write(model.RequestWriteTextFile{Path: "notes/todo.md", Content: "two", Version: saved.Version}); w.Code != http.StatusConflict {
		t.Fatalf("stale: %d", w.Code)
	}
	if w, _ := write(model.RequestWriteTextFile{Path: "notes/todo.md", Content: "two"}); w.Code != http.StatusOK {
		t.Fatalf("overwrite: %d", w.Code)
	}
	if data, _ := os.ReadFile(filepath.Join(up, "notes/todo.md")); string(data) != "two" {
		t.Fatalf("on disk: %q", data)
	}

	// binary, too large, a folder
	if err := os.WriteFile(filepath.Join(up, "bin"), []byte{'a', 0, 'b'}, 0644); err != nil {
		t.Fatal(err)
	}
	if w, _ := read("bin"); w.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("binary: %d", w.Code)
	}
	if err := os.WriteFile(filepath.Join(up, "big.txt"), bytes.Repeat([]byte("a"), 1<<20+1), 0644); err != nil {
		t.Fatal(err)
	}
	if w, _ := read("big.txt"); w.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("too large: %d", w.Code)
	}
	if w, _ := write(model.RequestWriteTextFile{Path: "big2.txt", Content: strings.Repeat("a", 1<<20+1)}); w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("write too large: %d", w.Code)
	}
	if w, _ := read("notes"); w.Code != http.StatusBadRequest {
		t.Fatalf("a folder: %d", w.Code)
	}
	if w, _ := read("missing.txt"); w.Code != http.StatusNotFound {
		t.Fatalf("missing: %d", w.Code)
	}
}

func TestFilesDownload(t *testing.T) {
	_, cl, _ := filesSetup(t, nil)
	if w := upload(cl, "page 報告.html", []byte("<script>alert(1)</script>"), false); w.Code != http.StatusCreated {
		t.Fatalf("upload: %d", w.Code)
	}
	w := cl.do(http.MethodGet, "/api/employees/alice/files/download?path="+url.QueryEscape("page 報告.html"), "", "")
	if w.Code != http.StatusOK || w.Body.String() != "<script>alert(1)</script>" {
		t.Fatalf("download: %d %q", w.Code, w.Body)
	}
	h := w.Header()
	if h.Get("Content-Type") != "application/octet-stream" || !strings.HasPrefix(h.Get("Content-Disposition"), "attachment") ||
		!strings.Contains(h.Get("Content-Security-Policy"), "sandbox") || h.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("headers: %v", h)
	}
	if w := cl.do(http.MethodGet, "/api/employees/alice/files/download?path=nope", "", ""); w.Code != http.StatusNotFound {
		t.Fatalf("missing: %d", w.Code)
	}
	// signed out: 401
	out := newClient(t, cl.b)
	if w := out.do(http.MethodGet, "/api/employees/alice/files/download?path="+url.QueryEscape("page 報告.html"), "", ""); w.Code != http.StatusUnauthorized {
		t.Fatalf("signed out: %d", w.Code)
	}
}

func TestFilesPathsStayInside(t *testing.T) {
	_, cl, folder := filesSetup(t, nil)
	up := filepath.Join(folder, "upload")
	for _, rel := range []string{"../CLAUDE.md", "/etc/passwd", "a//b", "a/./b", "a/../../x", "a\x00b", "a\nb", "a/", strings.Repeat("x", 256)} {
		if w := upload(cl, rel, []byte("x"), true); w.Code != http.StatusBadRequest {
			t.Errorf("upload %q: %d %s", rel, w.Code, w.Body)
		}
	}
	if fileThere(filepath.Join(folder, "CLAUDE.md")) {
		t.Fatal("wrote outside upload/")
	}

	// a link out of upload/: never followed
	outside := t.TempDir()
	if err := os.WriteFile(filepath.Join(outside, "secret"), []byte("s"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(up, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(up, "out")); err != nil {
		t.Fatal(err)
	}
	if w := upload(cl, "out/new", []byte("x"), true); w.Code < 400 {
		t.Fatalf("upload through a link: %d", w.Code)
	}
	if fileThere(filepath.Join(outside, "new")) {
		t.Fatal("wrote through a link")
	}
	if w := cl.do(http.MethodGet, "/api/employees/alice/files/download?path=out/secret", "", ""); w.Code < 400 {
		t.Fatalf("download through a link: %d", w.Code)
	}
	if w := cl.do(http.MethodGet, "/api/employees/alice/files/text?path=out/secret", "", ""); w.Code < 400 {
		t.Fatalf("read through a link: %d", w.Code)
	}
	if got := names(listFiles(t, cl, "")); got != "out:link" {
		t.Fatalf("list: %s", got)
	}
	// deleting the link deletes the link only
	if w := cl.do(http.MethodDelete, "/api/employees/alice/files?path=out", "", ""); w.Code != http.StatusNoContent {
		t.Fatalf("delete link: %d", w.Code)
	}
	if !fileThere(filepath.Join(outside, "secret")) {
		t.Fatal("deleted through a link")
	}

	// upload/ itself a link: refused
	if err := os.RemoveAll(up); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, up); err != nil {
		t.Fatal(err)
	}
	if w := upload(cl, "x", []byte("x"), true); w.Code != http.StatusInternalServerError {
		t.Fatalf("upload/ a link: %d", w.Code)
	}
	if w := cl.do(http.MethodGet, "/api/employees/alice/files", "", ""); w.Code != http.StatusInternalServerError {
		t.Fatalf("list upload/ a link: %d", w.Code)
	}

	// no such employee
	if w := cl.do(http.MethodGet, "/api/employees/bob/files", "", ""); w.Code != http.StatusNotFound {
		t.Fatalf("no such employee: %d", w.Code)
	}
}

func TestFilesUploadLimit(t *testing.T) {
	_, cl, folder := filesSetup(t, func(cfg *config.Config) { cfg.Office.MaxUploadMB = 1 })
	if got := listFiles(t, cl, ""); got.MaxUploadBytes != 1<<20 {
		t.Fatalf("limit: %d", got.MaxUploadBytes)
	}
	if w := upload(cl, "ok", bytes.Repeat([]byte("a"), 1<<20), false); w.Code != http.StatusCreated {
		t.Fatalf("at the limit: %d %s", w.Code, w.Body)
	}
	// Content-Length over the limit
	if w := upload(cl, "big", bytes.Repeat([]byte("a"), 1<<20+1), false); w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("over: %d %s", w.Code, w.Body)
	}
	// no Content-Length: stopped while reading, nothing left behind
	req := httptest.NewRequest(http.MethodPost, "/api/employees/alice/files/upload?path=big", struct{ *bytes.Reader }{bytes.NewReader(bytes.Repeat([]byte("a"), 1<<20+1))})
	req.ContentLength = -1
	req.RemoteAddr = cl.remote
	req.Header.Set(csrfHeader, cl.cookies[csrfCookie].Value)
	for _, c := range cl.cookies {
		req.AddCookie(c)
	}
	w := httptest.NewRecorder()
	cl.b.router.ServeHTTP(w, req)
	if w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("streamed over: %d %s", w.Code, w.Body)
	}
	entries, _ := os.ReadDir(filepath.Join(folder, "upload"))
	if len(entries) != 1 || entries[0].Name() != "ok" {
		t.Fatalf("left behind: %v", entries)
	}
}
