package internal

import (
	"backend/model"
	"net/http"

	"github.com/free-ran-ue/util"
	"github.com/gin-gonic/gin"
)

// getEmployeeRoutes are the employees' REST routes and WebSockets; all need
// a signed-in session.
func (b *backend) getEmployeeRoutes() util.Routes {
	return util.Routes{
		{
			Name:        "ListEmployees",
			Method:      http.MethodGet,
			Pattern:     "/employees",
			HandlerFunc: withLogging("ListEmployees", b.OffLog, b.handleListEmployees),
		},
		{
			Name:        "CreateEmployee",
			Method:      http.MethodPost,
			Pattern:     "/employees",
			HandlerFunc: withLogging("CreateEmployee", b.OffLog, b.handleCreateEmployee),
		},
		{
			Name:        "GetEmployee",
			Method:      http.MethodGet,
			Pattern:     "/employees/:id",
			HandlerFunc: withLogging("GetEmployee", b.OffLog, b.handleGetEmployee),
		},
		{
			Name:        "StartEmployee",
			Method:      http.MethodPost,
			Pattern:     "/employees/:id/start",
			HandlerFunc: withLogging("StartEmployee", b.OffLog, b.handleStartEmployee),
		},
		{
			Name:        "SendMessage",
			Method:      http.MethodPost,
			Pattern:     "/employees/:id/messages",
			HandlerFunc: withLogging("SendMessage", b.OffLog, b.handleSendMessage),
		},
		{
			Name:        "TerminalSocket",
			Method:      http.MethodGet,
			Pattern:     "/employees/:id/terminal",
			HandlerFunc: withLogging("TerminalSocket", b.OffLog, b.handleTerminalSocket),
		},
		{
			Name:        "ChatSocket",
			Method:      http.MethodGet,
			Pattern:     "/employees/:id/chat",
			HandlerFunc: withLogging("ChatSocket", b.OffLog, b.handleChatSocket),
		},
	}
}

func (b *backend) handleListEmployees(c *gin.Context) {
	list, errDetail := b.Processor.ListEmployees()
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, list)
}

func (b *backend) handleCreateEmployee(c *gin.Context) {
	var req model.RequestCreateEmployee
	if err := c.ShouldBindJSON(&req); err != nil {
		abortWithError(c, &model.ErrorDetail{HttpStatus: http.StatusBadRequest, Detail: "Invalid request"})
		return
	}
	e, errDetail := b.Processor.CreateEmployee(&req)
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusCreated, e)
}

func (b *backend) handleGetEmployee(c *gin.Context) {
	e, errDetail := b.Processor.GetEmployee(c.Param("id"))
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, e)
}

func (b *backend) handleStartEmployee(c *gin.Context) {
	e, errDetail := b.Processor.StartEmployee(c.Param("id"))
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, e)
}

func (b *backend) handleSendMessage(c *gin.Context) {
	// a little over the text limit, for the JSON around it
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2*1024*1024)
	var req model.RequestSendMessage
	if err := c.ShouldBindJSON(&req); err != nil {
		abortWithError(c, &model.ErrorDetail{HttpStatus: http.StatusBadRequest, Detail: "Invalid request"})
		return
	}
	if errDetail := b.Processor.SendMessage(c.Param("id"), req.Text); errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusAccepted, model.ResponseMessage{Message: "Sent"})
}
