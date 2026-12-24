package model

import "time"

// The employee's upload folder (docs/claude-office/files.md). Every path is
// relative to <office.root>/<id>/upload, '/' separated; "" is the folder
// itself.

const (
	FileTypeFile = "file"
	FileTypeDir  = "dir"
	FileTypeLink = "link"
)

type FileEntry struct {
	Name       string    `json:"name"`
	Path       string    `json:"path"`
	Type       string    `json:"type"`
	Size       int64     `json:"size"`
	ModifiedAt time.Time `json:"modifiedAt"`
}

type ResponseFileList struct {
	Path           string      `json:"path"`
	Entries        []FileEntry `json:"entries"`
	MaxUploadBytes int64       `json:"maxUploadBytes"`
}

type RequestCheckFiles struct {
	Paths []string `json:"paths"`
}

type ResponseCheckFiles struct {
	Existing []string `json:"existing"`
	Blocked  []string `json:"blocked"`
}

type RequestCreateFolder struct {
	Path string `json:"path"`
}

type RequestMoveFile struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type TextFile struct {
	Path    string `json:"path"`
	Content string `json:"content"`
	Version string `json:"version"`
}

type RequestWriteTextFile struct {
	Path    string `json:"path"`
	Content string `json:"content"`
	Version string `json:"version"`
	Create  bool   `json:"create"`
}
