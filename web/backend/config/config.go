package config

import "time"

type Config struct {
	Backend BackendIE `yaml:"backend" valid:"required"`
	Office  OfficeIE  `yaml:"office"`
	Logger  LoggerIE  `yaml:"logger" valid:"required"`
}

type BackendIE struct {
	Username string `yaml:"username" valid:"required"`
	Password string `yaml:"password" valid:"required"`

	// Listen is the address to bind; empty: DefaultListen (127.0.0.1)
	Listen string `yaml:"listen"`
	Port   int    `yaml:"port" valid:"required"`

	JWT JWTIE `yaml:"jwt" valid:"required"`

	Db DbIE `yaml:"db" valid:"required"`

	FrontendFilePath string `yaml:"frontendFilePath" valid:"required"`

	// TrustedProxies lists the reverse proxies (IPs or CIDRs) whose
	// X-Forwarded-For / X-Real-IP (client IP for the rate limits) and
	// X-Forwarded-Proto (HSTS, Secure cookies) are believed. Empty: none,
	// the client IP is the TCP peer.
	TrustedProxies []string `yaml:"trustedProxies"`

	RateLimit RateLimitIE `yaml:"rateLimit"`
}

// RateLimitIE configures the in-memory sign-in rate limits. A zero (or
// missing) field takes its default (see WithDefaults).
type RateLimitIE struct {
	// POST /api/login: every attempt per client IP
	LoginPerIP    int           `yaml:"loginPerIP"`
	LoginIPWindow time.Duration `yaml:"loginIPWindow"`
	// POST /api/login: failed attempts per username (a success resets it)
	LoginFailuresPerUsername int           `yaml:"loginFailuresPerUsername"`
	LoginFailureWindow       time.Duration `yaml:"loginFailureWindow"`
}

// DefaultRateLimit is used for every field left at zero.
var DefaultRateLimit = RateLimitIE{
	LoginPerIP:               20,
	LoginIPWindow:            time.Minute,
	LoginFailuresPerUsername: 5,
	LoginFailureWindow:       15 * time.Minute,
}

// WithDefaults returns r with every zero or negative field replaced by its
// DefaultRateLimit value.
func (r RateLimitIE) WithDefaults() RateLimitIE {
	d := DefaultRateLimit
	pickInt := func(v, def int) int {
		if v > 0 {
			return v
		}
		return def
	}
	pickDur := func(v, def time.Duration) time.Duration {
		if v > 0 {
			return v
		}
		return def
	}
	return RateLimitIE{
		LoginPerIP:               pickInt(r.LoginPerIP, d.LoginPerIP),
		LoginIPWindow:            pickDur(r.LoginIPWindow, d.LoginIPWindow),
		LoginFailuresPerUsername: pickInt(r.LoginFailuresPerUsername, d.LoginFailuresPerUsername),
		LoginFailureWindow:       pickDur(r.LoginFailureWindow, d.LoginFailureWindow),
	}
}

type JWTIE struct {
	Secret string `yaml:"secret" valid:"required"`
	// ExpiresIn is the access token (session cookie) lifetime: keep it short,
	// the page renews it with the refresh token
	ExpiresIn time.Duration `yaml:"expiresIn" valid:"required"`
	// RefreshExpiresIn is how long a sign-in lasts without signing in again.
	// Missing or zero: DefaultRefreshExpiresIn
	RefreshExpiresIn time.Duration `yaml:"refreshExpiresIn"`
}

// DefaultRefreshExpiresIn is the refresh token lifetime when none is set.
const DefaultRefreshExpiresIn = 30 * 24 * time.Hour

// RefreshLifetime is RefreshExpiresIn, or its default when not set.
func (j JWTIE) RefreshLifetime() time.Duration {
	if j.RefreshExpiresIn > 0 {
		return j.RefreshExpiresIn
	}
	return DefaultRefreshExpiresIn
}

// DefaultListen is the address the backend binds when backend.listen is
// not set.
const DefaultListen = "127.0.0.1"

// ListenAddr is Listen, or DefaultListen when not set.
func (b BackendIE) ListenAddr() string {
	if b.Listen != "" {
		return b.Listen
	}
	return DefaultListen
}

// OfficeIE configures the office: where the employees' folders live and how
// their claude sessions run. A missing field takes its default (see
// WithDefaults). A leading "~" in Root / DataDir is the home directory.
type OfficeIE struct {
	// Root holds one folder per employee
	Root string `yaml:"root"`
	// DataDir holds the backend's own files (hooks settings, hook token)
	DataDir string `yaml:"dataDir"`
	// ClaudePath is the claude CLI (looked up in PATH)
	ClaudePath string `yaml:"claudePath"`
	// TmuxPath is the tmux binary (looked up in PATH)
	TmuxPath string `yaml:"tmuxPath"`
	// TmuxSocket is the tmux -L socket name, apart from the user's own tmux
	TmuxSocket string `yaml:"tmuxSocket"`
}

// DefaultOffice is used for every office field left empty.
var DefaultOffice = OfficeIE{
	Root:       "~/office",
	DataDir:    "~/.local/share/claufice",
	ClaudePath: "claude",
	TmuxPath:   "tmux",
	TmuxSocket: "claufice",
}

// WithDefaults returns o with every empty field replaced by its
// DefaultOffice value.
func (o OfficeIE) WithDefaults() OfficeIE {
	d := DefaultOffice
	pick := func(v, def string) string {
		if v != "" {
			return v
		}
		return def
	}
	return OfficeIE{
		Root:       pick(o.Root, d.Root),
		DataDir:    pick(o.DataDir, d.DataDir),
		ClaudePath: pick(o.ClaudePath, d.ClaudePath),
		TmuxPath:   pick(o.TmuxPath, d.TmuxPath),
		TmuxSocket: pick(o.TmuxSocket, d.TmuxSocket),
	}
}

type DbIE struct {
	Type string `yaml:"type" valid:"required"`
	Path string `yaml:"path"`
}

type LoggerIE struct {
	Level string `yaml:"level" valid:"required"`
}
