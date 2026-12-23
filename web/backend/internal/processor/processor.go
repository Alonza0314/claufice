package processor

import (
	"backend/config"
	"backend/internal/context"
	"backend/internal/runner"
	"backend/logger"
	"sync"
	"time"
)

type ProcessorIE struct {
	Username string
	Password string

	JwtSecret           string
	JwtExpiresIn        time.Duration
	JwtRefreshExpiresIn time.Duration

	// Office is the office config (defaults already applied or not)
	Office config.OfficeIE
	// HookURL is where the hooks POST their events
	// (http://<host>:<port>/internal/hooks; the PermissionRequest hook
	// adds /permission)
	HookURL string
	// Runner runs the employees' sessions
	Runner runner.Runner

	*context.SystemContext

	*logger.BackendLogger
}

type Processor struct {
	username string
	password string

	jwtSecret           string
	jwtExpiresIn        time.Duration
	jwtRefreshExpiresIn time.Duration

	office *office

	*context.SystemContext

	*logger.BackendLogger
}

func NewProcessor(ie *ProcessorIE) *Processor {
	return &Processor{
		username: ie.Username,
		password: ie.Password,

		jwtSecret:           ie.JwtSecret,
		jwtExpiresIn:        ie.JwtExpiresIn,
		jwtRefreshExpiresIn: ie.JwtRefreshExpiresIn,

		office: &office{
			cfg:     ie.Office.WithDefaults(),
			hookURL: ie.HookURL,
			runner:  ie.Runner,
			mu:      &sync.Mutex{},
			stop:    DefaultStopTimings,

			approvals: newApprovalStore(),
			live:      newBroadcaster(),
			attached:  &attachCounter{n: map[string]int{}},
			shellMu:   &sync.Mutex{},
		},

		SystemContext: ie.SystemContext,

		BackendLogger: ie.BackendLogger,
	}
}

func (p *Processor) Release() {
	p.ProcLog.Infoln("Release processor...")

	p.SystemContext.Release()

	p.ProcLog.Infoln("Processor released")
}
