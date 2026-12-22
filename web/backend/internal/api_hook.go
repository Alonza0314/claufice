package internal

import (
	"backend/model"
	"encoding/json"
	"net/http"

	"github.com/free-ran-ue/util"
	"github.com/gin-gonic/gin"
)

const (
	hookTokenHeader    = "X-Claufice-Token"
	hookEmployeeHeader = "X-Claufice-Employee"

	// a hook's input carries the tool's input (a whole file for Write)
	maxHookBody = 32 * 1024 * 1024
)

// getHookRoutes are called by the claude hooks of the employees' sessions
// (under /internal): authenticated by the hook token, no session cookie.
func (b *backend) getHookRoutes() util.Routes {
	return util.Routes{
		{
			Name:        "Hook",
			Method:      http.MethodPost,
			Pattern:     "/hooks",
			HandlerFunc: withLogging("Hook", b.OffLog, b.handleHook),
		},
		{
			Name:        "PermissionHook",
			Method:      http.MethodPost,
			Pattern:     "/hooks/permission",
			HandlerFunc: withLogging("PermissionHook", b.OffLog, b.handlePermissionHook),
		},
	}
}

// hookPayload checks the hook token (403) and reads the hook input (400).
func hookPayload(b *backend, c *gin.Context) (*model.HookPayload, bool) {
	if !b.Processor.HookTokenValid(c.GetHeader(hookTokenHeader)) {
		abortWithError(c, &model.ErrorDetail{HttpStatus: http.StatusForbidden, Detail: "Invalid hook token"})
		return nil, false
	}
	var payload model.HookPayload
	if err := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, maxHookBody)).Decode(&payload); err != nil {
		abortWithError(c, &model.ErrorDetail{HttpStatus: http.StatusBadRequest, Detail: "Invalid hook input"})
		return nil, false
	}
	return &payload, true
}

// handleHook records one claude hook event: 204, 403 on a wrong token.
func (b *backend) handleHook(c *gin.Context) {
	payload, ok := hookPayload(b, c)
	if !ok {
		return
	}
	if errDetail := b.Processor.HandleHook(c.GetHeader(hookEmployeeHeader), payload); errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.Status(http.StatusNoContent)
}

// handlePermissionHook is the PermissionRequest hook: it holds the request
// until the user decides on the web (200, the decision for claude), or the
// approval is closed or expires (204, nothing: the dialog stays in the
// terminal). The hook going away drops the approval.
func (b *backend) handlePermissionHook(c *gin.Context) {
	payload, ok := hookPayload(b, c)
	if !ok {
		return
	}
	out, errDetail := b.Processor.HandlePermissionRequest(c.Request.Context(), c.GetHeader(hookEmployeeHeader), payload)
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	if out == nil {
		c.Status(http.StatusNoContent)
		return
	}
	c.JSON(http.StatusOK, out)
}
