# Security

English | [繁體中文](../zh/security.md)

## What the office can do on your machine

- **Signing in to the office is as good as a shell on this machine.** The employees are claude sessions running as your Linux user, and the seat's terminal types straight into them. Protect the sign-in like an SSH key.
- **claufice listens on every network interface** (`backend.port`), over plain HTTP. Change the default `admin` / `0000` and `jwt.secret`, close the port in the firewall, and reach it through an SSH tunnel, Tailscale or an HTTPS reverse proxy ([Deployment](./deployment.md#reaching-the-office-from-another-machine)).
- **The seat's shells are plain shells** on this machine, as your user, in the employee's folder: unlike claude, nothing in them asks for permission. They get no hook token.
- **The Files tab only reaches `upload/`.** Every path is checked and every file operation goes through an `os.Root` on the employee's `upload/` folder, so neither `..` nor a symbolic link leads outside it. Downloads are always sent as attachments (`application/octet-stream`, `nosniff`, a sandbox CSP), so an uploaded HTML file never runs as a page of the office. One upload is capped at `office.maxUploadMB`; the total is not.
- **Folders are not isolation.** All employees run as the same user and can read each other's folders and the rest of your home directory. The permission mode (每次詢問, 自動改檔案, 只規劃) is claude's own permission system, not a sandbox. `bypassPermissions` is never offered.
- **claufice never reads, stores or forwards your claude credentials.** It runs the `claude` CLI, which uses your own sign-in.

## Hooks

claude reports what each employee does through hooks: a settings file written to `office.dataDir` tells each session to `POST` its events to `http://127.0.0.1:<port>/internal/hooks`. The endpoint is not under `/api` and needs no sign-in; it requires the hook token (`<dataDir>/hook-token`, 0600, random), compared in constant time.

The token is passed to each session in its environment, so an employee could read it and send fake status events. The backend therefore trusts only what a status needs: an event can change the employee's status and current session id, and a reported transcript path is only accepted under `~/.claude/projects`.

## Sign-in and the API

- **Sessions in cookies.** Signing in sets an HttpOnly access-token cookie (15 minutes by default, `jwt.expiresIn`), an HttpOnly refresh-token cookie sent only to `/api/auth/refresh` (`jwt.refreshExpiresIn`, 30 days) and a readable CSRF cookie, all `SameSite=Strict` and `Secure` over HTTPS. No token is ever in a response body or in `localStorage`, so an injected script can't steal one. On a 401 the page renews the session once, then goes back to the sign-in page. Signing out deletes the cookies; tokens are not stored on the server, so a copied one stays valid until it expires.
- **CSRF.** Every state-changing `/api` request sends `X-CSRF-Token`: the CSRF cookie's value, bound to the account (any value before sign-in).
- **WebSockets** (the terminal) need the session cookie and are refused when their `Origin` is another site.
- **No CORS.** The backend sends no `Access-Control-Allow-*` headers, so only pages from its own origin can call the API.
- **Security headers** on every response: a strict `Content-Security-Policy` (everything from the site itself), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and HSTS over HTTPS only.
- **Sign-in rate limits** (`backend.rateLimit`): every attempt per client IP and failed attempts per username, answering 429 with `Retry-After`.
- **Behind a reverse proxy**, list it in `backend.trustedProxies` (IPs or CIDRs): only then are `X-Forwarded-For` (the client IP for the rate limits) and `X-Forwarded-Proto` (HSTS, `Secure` cookies) believed.

## Deleting

Nothing is deleted without an explicit action: dismissing moves the folder to `~/office/.former`; permanently deleting needs the folder name typed out, and removes only paths strictly inside `~/office/.former` and, if asked, that folder's directory under `~/.claude/projects`.
