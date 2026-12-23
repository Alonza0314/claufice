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
			Name:        "StopEmployee",
			Method:      http.MethodPost,
			Pattern:     "/employees/:id/stop",
			HandlerFunc: withLogging("StopEmployee", b.OffLog, b.handleStopEmployee),
		},
		{
			Name:        "RestartEmployee",
			Method:      http.MethodPost,
			Pattern:     "/employees/:id/restart",
			HandlerFunc: withLogging("RestartEmployee", b.OffLog, b.handleRestartEmployee),
		},
		{
			Name:        "InterruptEmployee",
			Method:      http.MethodPost,
			Pattern:     "/employees/:id/interrupt",
			HandlerFunc: withLogging("InterruptEmployee", b.OffLog, b.handleInterruptEmployee),
		},
		{
			Name:        "GetProfile",
			Method:      http.MethodGet,
			Pattern:     "/employees/:id/profile",
			HandlerFunc: withLogging("GetProfile", b.OffLog, b.handleGetProfile),
		},
		{
			Name:        "UpdateProfile",
			Method:      http.MethodPut,
			Pattern:     "/employees/:id/profile",
			HandlerFunc: withLogging("UpdateProfile", b.OffLog, b.handleUpdateProfile),
		},
		{
			Name:        "DismissEmployee",
			Method:      http.MethodPost,
			Pattern:     "/employees/:id/dismiss",
			HandlerFunc: withLogging("DismissEmployee", b.OffLog, b.handleDismissEmployee),
		},
		{
			Name:        "TerminalSocket",
			Method:      http.MethodGet,
			Pattern:     "/employees/:id/terminal",
			HandlerFunc: withLogging("TerminalSocket", b.OffLog, b.handleTerminalSocket),
		},
		{
			Name:        "CreateShell",
			Method:      http.MethodPost,
			Pattern:     "/employees/:id/shells",
			HandlerFunc: withLogging("CreateShell", b.OffLog, b.handleCreateShell),
		},
		{
			Name:        "ShellSocket",
			Method:      http.MethodGet,
			Pattern:     "/employees/:id/shells/:number",
			HandlerFunc: withLogging("ShellSocket", b.OffLog, b.handleShellSocket),
		},
		{
			Name:        "EndShell",
			Method:      http.MethodDelete,
			Pattern:     "/employees/:id/shells/:number",
			HandlerFunc: withLogging("EndShell", b.OffLog, b.handleEndShell),
		},
	}
}

// shellNumber is the :number of a shell path, or false (after a 404).
func shellNumber(c *gin.Context) (int, bool) {
	n, err := strconv.Atoi(c.Param("number"))
	if err != nil || !processor.ValidShellNumber(n) || strconv.Itoa(n) != c.Param("number") {
		abortWithError(c, &model.ErrorDetail{HttpStatus: http.StatusNotFound, Detail: "No such shell"})
		return 0, false
	}
	return n, true
}

func (b *backend) handleCreateShell(c *gin.Context) {
	shell, errDetail := b.Processor.CreateShell(c.Param("id"))
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusCreated, shell)
}

func (b *backend) handleEndShell(c *gin.Context) {
	n, ok := shellNumber(c)
	if !ok {
		return
	}
	if errDetail := b.Processor.EndShell(c.Param("id"), n); errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.Status(http.StatusNoContent)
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

// employeeAction answers 200 with the employee action returns.
func employeeAction(action func(id string) (*model.ResponseEmployee, *model.ErrorDetail)) gin.HandlerFunc {
	return func(c *gin.Context) {
		e, errDetail := action(c.Param("id"))
		if errDetail != nil {
			abortWithError(c, errDetail)
			return
		}
		c.JSON(http.StatusOK, e)
	}
}

func (b *backend) handleStopEmployee(c *gin.Context) {
	employeeAction(b.Processor.StopEmployee)(c)
}

func (b *backend) handleRestartEmployee(c *gin.Context) {
	employeeAction(b.Processor.RestartEmployee)(c)
}

func (b *backend) handleInterruptEmployee(c *gin.Context) {
	if errDetail := b.Processor.InterruptEmployee(c.Param("id")); errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, model.ResponseMessage{Message: "Interrupted"})
}

func (b *backend) handleGetProfile(c *gin.Context) {
	profile, errDetail := b.Processor.GetProfile(c.Param("id"))
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, profile)
}

// maxProfileBody leaves room for 64 KB of instructions escaped in JSON
const maxProfileBody = 1024 * 1024

func (b *backend) handleUpdateProfile(c *gin.Context) {
	var req model.Profile
	if err := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, maxProfileBody)).Decode(&req); err != nil {
		abortWithError(c, &model.ErrorDetail{HttpStatus: http.StatusBadRequest, Detail: "Invalid request"})
		return
	}
	profile, errDetail := b.Processor.UpdateProfile(c.Param("id"), &req)
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, profile)
}

func (b *backend) handleDismissEmployee(c *gin.Context) {
	former, errDetail := b.Processor.DismissEmployee(c.Param("id"))
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, former)
}
