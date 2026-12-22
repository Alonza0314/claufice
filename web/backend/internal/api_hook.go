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
	}
}

// handleHook records one claude hook event: 204, 403 on a wrong token.
func (b *backend) handleHook(c *gin.Context) {
	if !b.Processor.HookTokenValid(c.GetHeader(hookTokenHeader)) {
		abortWithError(c, &model.ErrorDetail{HttpStatus: http.StatusForbidden, Detail: "Invalid hook token"})
		return
	}
	var payload model.HookPayload
	if err := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, maxHookBody)).Decode(&payload); err != nil {
		abortWithError(c, &model.ErrorDetail{HttpStatus: http.StatusBadRequest, Detail: "Invalid hook input"})
		return
	}
	if errDetail := b.Processor.HandleHook(c.GetHeader(hookEmployeeHeader), &payload); errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.Status(http.StatusNoContent)
}
