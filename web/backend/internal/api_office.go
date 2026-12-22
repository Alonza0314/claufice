package internal

import (
	"backend/internal/processor"
	"backend/model"
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/free-ran-ue/util"
	"github.com/gin-gonic/gin"
)

// maxDecisionBody is far above a 500-character message escaped in JSON
const maxDecisionBody = 64 * 1024

// getOfficeRoutes are the office-wide routes: pending approvals, the
// activity log and the live channel; all need a signed-in session.
func (b *backend) getOfficeRoutes() util.Routes {
	return util.Routes{
		{
			Name:        "ListApprovals",
			Method:      http.MethodGet,
			Pattern:     "/approvals",
			HandlerFunc: withLogging("ListApprovals", b.OffLog, b.handleListApprovals),
		},
		{
			Name:        "DecideApproval",
			Method:      http.MethodPost,
			Pattern:     "/approvals/:approvalId",
			HandlerFunc: withLogging("DecideApproval", b.OffLog, b.handleDecideApproval),
		},
		{
			Name:        "ListEvents",
			Method:      http.MethodGet,
			Pattern:     "/events",
			HandlerFunc: withLogging("ListEvents", b.OffLog, b.handleListEvents),
		},
		{
			Name:        "LiveSocket",
			Method:      http.MethodGet,
			Pattern:     "/live",
			HandlerFunc: withLogging("LiveSocket", b.OffLog, b.handleLiveSocket),
		},
	}
}

func (b *backend) handleListApprovals(c *gin.Context) {
	c.JSON(http.StatusOK, b.Processor.ListApprovals())
}

func (b *backend) handleDecideApproval(c *gin.Context) {
	var req model.RequestApprovalDecision
	if err := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, maxDecisionBody)).Decode(&req); err != nil {
		abortWithError(c, &model.ErrorDetail{HttpStatus: http.StatusBadRequest, Detail: "Invalid request"})
		return
	}
	if errDetail := b.Processor.DecideApproval(c.Param("approvalId"), &req); errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.Status(http.StatusNoContent)
}

func (b *backend) handleListEvents(c *gin.Context) {
	limit := processor.DefaultEventsLimit
	if s, ok := c.GetQuery("limit"); ok {
		n, err := strconv.Atoi(s)
		if err != nil {
			abortWithError(c, &model.ErrorDetail{HttpStatus: http.StatusBadRequest, Detail: "limit must be a number"})
			return
		}
		limit = n
	}
	list, errDetail := b.Processor.ListEvents(limit)
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, list)
}
