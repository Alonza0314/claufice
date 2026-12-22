package internal

import (
	"backend/model"
	"encoding/json"
	"net/http"

	"github.com/free-ran-ue/util"
	"github.com/gin-gonic/gin"
)

// getFormerRoutes are the former (dismissed) employees' routes; all need a
// signed-in session.
func (b *backend) getFormerRoutes() util.Routes {
	return util.Routes{
		{
			Name:        "ListFormer",
			Method:      http.MethodGet,
			Pattern:     "/former",
			HandlerFunc: withLogging("ListFormer", b.OffLog, b.handleListFormer),
		},
		{
			Name:        "RehireEmployee",
			Method:      http.MethodPost,
			Pattern:     "/former/:formerId/rehire",
			HandlerFunc: withLogging("RehireEmployee", b.OffLog, b.handleRehireEmployee),
		},
		{
			Name:        "DeleteFormer",
			Method:      http.MethodDelete,
			Pattern:     "/former/:formerId",
			HandlerFunc: withLogging("DeleteFormer", b.OffLog, b.handleDeleteFormer),
		},
	}
}

func (b *backend) handleListFormer(c *gin.Context) {
	list, errDetail := b.Processor.ListFormer()
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, list)
}

func (b *backend) handleRehireEmployee(c *gin.Context) {
	e, errDetail := b.Processor.RehireEmployee(c.Param("formerId"))
	if errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.JSON(http.StatusOK, e)
}

const maxDeleteFormerBody = 4 * 1024

func (b *backend) handleDeleteFormer(c *gin.Context) {
	var req model.RequestDeleteFormer
	if err := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, maxDeleteFormerBody)).Decode(&req); err != nil {
		abortWithError(c, &model.ErrorDetail{HttpStatus: http.StatusBadRequest, Detail: "Invalid request"})
		return
	}
	if errDetail := b.Processor.DeleteFormer(c.Param("formerId"), &req); errDetail != nil {
		abortWithError(c, errDetail)
		return
	}
	c.Status(http.StatusNoContent)
}
