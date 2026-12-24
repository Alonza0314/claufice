package internal

import (
	"backend/model"
	"encoding/json"
	"errors"
	"mime"
	"net/http"
	"path"
	"strconv"

	"github.com/free-ran-ue/util"
	"github.com/gin-gonic/gin"
)

// getFileRoutes are the routes of the employees' upload folders
// (docs/claude-office/files.md); all need a signed-in session.
func (b *backend) getFileRoutes() util.Routes {
	return util.Routes{
		{
			Name:        "ListFiles",
			Method:      http.MethodGet,
			Pattern:     "/employees/:id/files",
			HandlerFunc: withLogging("ListFiles", b.OffLog, b.handleListFiles),
		},
		{
			Name:        "MoveFile",
			Method:      http.MethodPatch,
			Pattern:     "/employees/:id/files",
			HandlerFunc: withLogging("MoveFile", b.OffLog, b.handleMoveFile),
		},
		{
			Name:        "DeleteFile",
			Method:      http.MethodDelete,
			Pattern:     "/employees/:id/files",
			HandlerFunc: withLogging("DeleteFile", b.OffLog, b.handleDeleteFile),
		},
		{
			Name:        "CheckFiles",
			Method:      http.MethodPost,
			Pattern:     "/employees/:id/files/check",
			HandlerFunc: withLogging("CheckFiles", b.OffLog, b.handleCheckFiles),
		},
		{
			Name:        "UploadFile",
			Method:      http.MethodPost,
			Pattern:     "/employees/:id/files/upload",
			HandlerFunc: withLogging("UploadFile", b.OffLog, b.handleUploadFile),
		},
		{
			Name:        "CreateFolder",
			Method:      http.MethodPost,
			Pattern:     "/employees/:id/files/folders",
			HandlerFunc: withLogging("CreateFolder", b.OffLog, b.handleCreateFolder),
		},
		{
			Name:        "ReadTextFile",
			Method:      http.MethodGet,
			Pattern:     "/employees/:id/files/text",
			HandlerFunc: withLogging("ReadTextFile", b.OffLog, b.handleReadTextFile),
		},
		{
			Name:        "WriteTextFile",
			Method:      http.MethodPut,
			Pattern:     "/employees/:id/files/text",
			HandlerFunc: withLogging("WriteTextFile", b.OffLog, b.handleWriteTextFile),
		},
		{
			Name:        "DownloadFile",
			Method:      http.MethodGet,
			Pattern:     "/employees/:id/files/download",
			HandlerFunc: withLogging("DownloadFile", b.OffLog, b.handleDownloadFile),
		},
	}
}

const (
	// maxFileRequestBody bounds the JSON bodies (check: 10000 paths)
	maxFileRequestBody = 8 << 20
	// maxTextRequestBody leaves room for 1 MiB of text escaped in JSON
	maxTextRequestBody = 8 << 20
)

// bindFileJSON decodes a JSON body of at most limit bytes into v, or answers 400.
func bindFileJSON(c *gin.Context, limit int64, v any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, limit)).Decode(v); err != nil {
		abortWithError(c, &model.ErrorDetail{HttpStatus: http.StatusBadRequest, Detail: "Invalid request"})
		return false
	}
	return true
}

func (b *backend) handleListFiles(c *gin.Context) {
	list, errDetail := b.Processor.ListFiles(c.Param("id"), c.Query("path"))
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, list)
}

func (b *backend) handleCheckFiles(c *gin.Context) {
	var req model.RequestCheckFiles
	if !bindFileJSON(c, maxFileRequestBody, &req) {
		return
	}
	out, errDetail := b.Processor.CheckFiles(c.Param("id"), &req)
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, out)
}

func (b *backend) handleUploadFile(c *gin.Context) {
	limit := b.Processor.MaxUploadBytes()
	tooLarge := &model.ErrorDetail{HttpStatus: http.StatusRequestEntityTooLarge, Detail: "Larger than the upload limit of " + strconv.FormatInt(limit>>20, 10) + " MB"}
	if c.Request.ContentLength > limit {
		abortWithError(c, tooLarge)
		return
	}
	overwrite := c.Query("overwrite") == "true"
	body := http.MaxBytesReader(c.Writer, c.Request.Body, limit)
	entry, errDetail := b.Processor.UploadFile(c.Param("id"), c.Query("path"), overwrite, body, func(err error) *model.ErrorDetail {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			return tooLarge
		}
		return nil
	})
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusCreated, entry)
}

func (b *backend) handleCreateFolder(c *gin.Context) {
	var req model.RequestCreateFolder
	if !bindFileJSON(c, maxFileRequestBody, &req) {
		return
	}
	entry, errDetail := b.Processor.CreateFolder(c.Param("id"), &req)
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusCreated, entry)
}

func (b *backend) handleReadTextFile(c *gin.Context) {
	text, errDetail := b.Processor.ReadTextFile(c.Param("id"), c.Query("path"))
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, text)
}

func (b *backend) handleWriteTextFile(c *gin.Context) {
	var req model.RequestWriteTextFile
	if !bindFileJSON(c, maxTextRequestBody, &req) {
		return
	}
	text, errDetail := b.Processor.WriteTextFile(c.Param("id"), &req)
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, text)
}

func (b *backend) handleMoveFile(c *gin.Context) {
	var req model.RequestMoveFile
	if !bindFileJSON(c, maxFileRequestBody, &req) {
		return
	}
	entry, errDetail := b.Processor.MoveFile(c.Param("id"), &req)
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, entry)
}

func (b *backend) handleDeleteFile(c *gin.Context) {
	if errDetail := b.Processor.DeleteFile(c.Param("id"), c.Query("path")); errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.Status(http.StatusNoContent)
}

// handleDownloadFile sends the file as an attachment, never as a page of
// this site (an uploaded .html must not run on the office's origin).
func (b *backend) handleDownloadFile(c *gin.Context) {
	f, info, errDetail := b.Processor.OpenDownload(c.Param("id"), c.Query("path"))
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	defer func() { _ = f.Close() }()
	name := path.Base(c.Query("path"))
	h := c.Writer.Header()
	h.Set("Content-Type", "application/octet-stream")
	h.Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": name}))
	h.Set("Content-Security-Policy", "sandbox; default-src 'none'")
	h.Set("Cache-Control", "no-store")
	http.ServeContent(c.Writer, c.Request, name, info.ModTime(), f)
}
