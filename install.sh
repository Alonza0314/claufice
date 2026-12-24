#!/bin/bash

##########################
#
# This script installs claufice (Claude Office) on Debian / Ubuntu without
# cloning the repository: the tools it needs (curl, tmux, the claude CLI),
# the .deb of a release, the user's config, and the systemd user services.
# Run it as the user who will run claufice (not root): it uses sudo where
# needed. Signing in to claude is left to you.
#
##########################
#
# usage:
# curl -fsSL https://raw.githubusercontent.com/Alonza0314/claufice/main/install.sh | bash
# curl -fsSL https://raw.githubusercontent.com/Alonza0314/claufice/main/install.sh | bash -s -- [options]
# ./install.sh [-v | --version <vX.Y.Z>] [-d | --deb <file>] [-y | --yes]
#
# e.g. curl -fsSL https://raw.githubusercontent.com/Alonza0314/claufice/main/install.sh | bash -s -- -v v1.0.0
#
##########################

# the GitHub repository the release and the scripts/ helpers come from
REPO="Alonza0314/claufice"
# the release to install (-v overrides it): empty for the latest
VERSION=""

set -euo pipefail

usage() {
    echo "usage: install.sh [-v | --version <vX.Y.Z>] [-d | --deb <file>] [-y | --yes]"
    echo "  -v, --version : the release to install (default: the latest)"
    echo "  -d, --deb     : install this .deb file instead of downloading one"
    echo "  -y, --yes     : ask nothing (username admin, password 0000, no claude sign-in now)"
    echo "  -h, --help    : show this help"
}

# bootstrap messages, before scripts/common.sh is loaded
boot_die() {
    echo "Error: $*" >&2
    exit 1
}

# the scripts/ helpers this script uses
HELPERS="common.sh install_curl.sh install_tmux.sh install_claude.sh"

CONFIG_DIR="${HOME}/.config/claufice"
CONFIG_FILE="${CONFIG_DIR}/config.yaml"
CONFIG_TEMPLATE="/usr/share/claufice/config.yaml"

DEB_FILE=""
ASSUME_YES=false
INTERACTIVE=false
WORK_DIR=""
SCRIPTS_DIR=""
DEFAULT_PASSWORD="0000"
USING_DEFAULT_PASSWORD=false
INSTALLED_VERSION=""

parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            -v|--version)
                [[ -n "${2:-}" ]] || { usage; exit 1; }
                VERSION="v${2#v}"
                shift 2
            ;;
            -d|--deb)
                [[ -n "${2:-}" ]] || { usage; exit 1; }
                DEB_FILE="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"
                shift 2
            ;;
            -y|--yes)
                ASSUME_YES=true
                shift
            ;;
            -h|--help)
                usage
                exit 0
            ;;
            *)
                usage
                exit 1
            ;;
        esac
    done
    if [ -n "$VERSION" ] && [[ ! "$VERSION" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
        boot_die "invalid version '$VERSION' (e.g. v1.0.0)"
    fi
}

# questions go to the terminal: with curl | bash, stdin is the script itself
detect_interactive() {
    if [ "$ASSUME_YES" != true ] && { : </dev/tty; } 2>/dev/null; then
        INTERACTIVE=true
    fi
}

# ask <question> <default>: prints the answer
ask() {
    local reply
    printf '%s [%s]: ' "$1" "$2" >/dev/tty
    IFS= read -r reply </dev/tty || true
    echo "${reply:-$2}"
}

# confirm <question>: yes / no, no by default
confirm() {
    local reply
    printf '%s [y/N]: ' "$1" >/dev/tty
    IFS= read -r reply </dev/tty || true
    [[ "$reply" =~ ^[Yy]([Ee][Ss])?$ ]]
}

# random_string <length>: letters and digits (no early-closed pipe: pipefail)
random_string() {
    local s
    s="$(head -c 96 /dev/urandom | base64 -w 0 | tr -dc 'A-Za-z0-9')"
    echo "${s:0:$1}"
}

preflight() {
    [ "$(id -u)" -ne 0 ] || boot_die "run install.sh as the user who will run claufice, not as root (it uses sudo where needed)"
    command -v apt-get >/dev/null 2>&1 || boot_die "apt-get not found: claufice installs on Debian and Ubuntu"
    command -v systemctl >/dev/null 2>&1 || boot_die "systemctl not found: claufice runs as systemd user services"
    command -v sudo >/dev/null 2>&1 || boot_die "sudo not found: install it, or ask your administrator"
    command -v curl >/dev/null 2>&1 || boot_die "curl not found: sudo apt-get install -y curl"
    [ "$(dpkg --print-architecture)" = "amd64" ] || boot_die "the claufice .deb is built for amd64 only, not $(dpkg --print-architecture)"
}

# the scripts/ helpers: from a clone when install.sh runs from one, else
# downloaded at the release's tag (main for a --deb install)
load_helpers() {
    local here="" ref file
    if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
        here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    fi

    WORK_DIR="$(mktemp -d)"
    trap 'rm -rf "$WORK_DIR"' EXIT

    if [ -n "$here" ] && [ -f "${here}/scripts/common.sh" ]; then
        SCRIPTS_DIR="${here}/scripts"
    else
        ref="${VERSION:-main}"
        SCRIPTS_DIR="${WORK_DIR}/scripts"
        mkdir -p "$SCRIPTS_DIR"
        echo "[+] Downloading the install helpers (${ref})..."
        for file in $HELPERS; do
            curl -fsSL --retry 3 -o "${SCRIPTS_DIR}/${file}" "https://raw.githubusercontent.com/${REPO}/${ref}/scripts/${file}" \
                || boot_die "failed to download scripts/${file} at ${ref}"
            chmod +x "${SCRIPTS_DIR}/${file}"
        done
    fi
    # shellcheck source=scripts/common.sh
    source "${SCRIPTS_DIR}/common.sh"
}

install_tools() {
    info "Checking the tools claufice needs..."
    "${SCRIPTS_DIR}/install_curl.sh"
    "${SCRIPTS_DIR}/install_tmux.sh"
    "${SCRIPTS_DIR}/install_claude.sh"
}

install_deb() {
    local file base sha
    if [ -z "$DEB_FILE" ]; then
        file="claufice_${VERSION#v}_amd64.deb"
        base="https://github.com/${REPO}/releases/download/${VERSION}"
        info "Downloading ${file}..."
        download "${base}/${file}" "${WORK_DIR}/${file}"
        download "${base}/${file}.sha256" "${WORK_DIR}/${file}.sha256"
        sha="$(awk '{print $1}' "${WORK_DIR}/${file}.sha256")"
        verify_sha256 "${WORK_DIR}/${file}" "$sha"
        DEB_FILE="${WORK_DIR}/${file}"
    fi
    [ -f "$DEB_FILE" ] || die "${DEB_FILE} not found"

    # apt reads the file as root: give it a copy it can read
    cp "$DEB_FILE" "${WORK_DIR}/claufice.deb"
    chmod 644 "${WORK_DIR}/claufice.deb"
    chmod 755 "$WORK_DIR"

    info "Installing the claufice package..."
    # CLAUFICE_INSTALLER: postinst leaves the next steps to this script
    if ! $SUDO env DEBIAN_FRONTEND=noninteractive CLAUFICE_INSTALLER=1 \
        apt-get install -y -qq "${WORK_DIR}/claufice.deb" > "${WORK_DIR}/apt.log" 2>&1; then
        cat "${WORK_DIR}/apt.log" >&2
        die "apt-get could not install the claufice package"
    fi
    INSTALLED_VERSION="$(dpkg-query -W -f='${Version}' claufice)"
    ok "claufice ${INSTALLED_VERSION} installed"
}

# a field of the config: config_value <key> (first match, quotes removed)
config_value() {
    sed -n "s/^ *$1: *\"\{0,1\}\([^\"#]*\)\"\{0,1\}.*/\1/p" "$CONFIG_FILE" | head -n 1 | sed 's/ *$//'
}

# the user's config, from the package's template, with their sign-in and a
# random JWT secret; an existing config is kept as it is
write_config() {
    local username password again
    if [ -f "$CONFIG_FILE" ]; then
        ok "Keeping your config: ${CONFIG_FILE}"
        return 0
    fi
    [ -f "$CONFIG_TEMPLATE" ] || die "${CONFIG_TEMPLATE} not found: is the claufice package installed?"

    username="admin"
    password=""
    if [ "$INTERACTIVE" = true ]; then
        echo "Choose the sign-in for the claufice web page."
        while true; do
            username="$(ask "Username" "admin")"
            [[ "$username" =~ ^[A-Za-z0-9._@-]+$ ]] && break
            echo "  letters, digits and . _ @ - only" >/dev/tty
        done
        while true; do
            printf 'Password [%s]: ' "$DEFAULT_PASSWORD" >/dev/tty
            IFS= read -rs password </dev/tty || true
            printf '\n' >/dev/tty
            [ -n "$password" ] || break
            if [[ "$password" == *\"* || "$password" == *\\* ]]; then
                echo '  the password cannot contain " or \' >/dev/tty
                continue
            fi
            printf 'Password again: ' >/dev/tty
            IFS= read -rs again </dev/tty || true
            printf '\n' >/dev/tty
            [ "$password" = "$again" ] && break
            echo "  the passwords do not match" >/dev/tty
        done
    fi
    if [ -z "$password" ]; then
        password="$DEFAULT_PASSWORD"
        USING_DEFAULT_PASSWORD=true
    fi

    mkdir -p "$CONFIG_DIR"
    (
        umask 077
        CF_USERNAME="$username" CF_PASSWORD="$password" CF_SECRET="$(random_string 48)" awk '
            /^  username:/ && !u { print "  username: \"" ENVIRON["CF_USERNAME"] "\""; u = 1; next }
            /^  password:/ && !p { print "  password: \"" ENVIRON["CF_PASSWORD"] "\""; p = 1; next }
            /^    secret:/ && !s { print "    secret: \"" ENVIRON["CF_SECRET"] "\""; s = 1; next }
            { print }
        ' "$CONFIG_TEMPLATE" > "${CONFIG_FILE}.tmp"
    )
    mv "${CONFIG_FILE}.tmp" "$CONFIG_FILE"
    chmod 600 "$CONFIG_FILE"
    ok "Wrote your config: ${CONFIG_FILE}"
}

# the user's systemd manager, also from a session without one (su, sudo -u)
user_systemd() {
    local uid
    uid="$(id -u)"
    export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/${uid}}"
    for _ in $(seq 1 20); do
        systemctl --user show-environment >/dev/null 2>&1 && return 0
        sleep 0.5
    done
    die "cannot reach your systemd user manager (systemctl --user): log in to a normal session (e.g. SSH) and run install.sh again"
}

start_services() {
    info "Keeping your services running after logout and at boot (loginctl enable-linger)..."
    $SUDO loginctl enable-linger "$USER" || die "loginctl enable-linger failed"
    user_systemd

    info "Starting the office (systemd user services)..."
    systemctl --user daemon-reload
    systemctl --user enable --now claufice-tmux.service claufice.service >/dev/null 2>&1 \
        || die "could not start the services: journalctl --user -u claufice.service"
    ok "claufice-tmux.service and claufice.service are running"
}

wait_healthy() {
    local port
    port="$(config_value port)"
    port="${port:-9999}"
    for _ in $(seq 1 30); do
        if curl -fs -o /dev/null "http://127.0.0.1:${port}/" 2>/dev/null; then
            ok "The office answers at http://localhost:${port}"
            return 0
        fi
        sleep 0.5
    done
    warn "The office does not answer on port ${port} yet: journalctl --user -u claufice.service"
}

claude_bin() {
    if command -v claude >/dev/null 2>&1; then
        command -v claude
    else
        echo "${HOME}/.local/bin/claude"
    fi
}

# signing in is the user's: offer it, never do it for them
check_claude_sign_in() {
    local claude
    claude="$(claude_bin)"
    if "$claude" auth status >/dev/null 2>&1; then
        ok "claude is signed in"
        return 0
    fi
    if [ "$INTERACTIVE" = true ] && confirm "claude is not signed in yet. Sign in now?"; then
        "$claude" auth login </dev/tty >/dev/tty 2>&1 || true
        if "$claude" auth status >/dev/null 2>&1; then
            ok "claude is signed in"
            return 0
        fi
    fi
    warn "claude is not signed in: run 'claude' once, sign in, then your employees can start work"
}

summary() {
    local port username
    port="$(config_value port)"
    username="$(config_value username)"
    echo
    ok "claufice ${INSTALLED_VERSION} is installed"
    echo "  Open:     http://localhost:${port:-9999}"
    echo "  Sign in:  ${username:-admin}"
    if [ "$USING_DEFAULT_PASSWORD" = true ]; then
        echo "  Password: ${DEFAULT_PASSWORD}   (the default: change it in the config)"
    fi
    echo "  Config:   ${CONFIG_FILE}   (then: systemctl --user restart claufice.service)"
    echo "  Logs:     journalctl --user -u claufice.service"
    echo "  Remove:   curl -fsSL https://raw.githubusercontent.com/${REPO}/main/uninstall.sh | bash"
    echo
    echo "  Anyone who can sign in can run commands on this machine through the employees:"
    echo "  keep port ${port:-9999} behind a firewall, an SSH tunnel or Tailscale."
}

# resolve the latest version with plain curl, then load the helpers of that tag
load_helpers_version_first() {
    local url
    if [ -z "$VERSION" ]; then
        url="$(curl -fsSLI -o /dev/null -w '%{url_effective}' "https://github.com/${REPO}/releases/latest" || true)"
        VERSION="${url##*/}"
        [[ "$VERSION" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || boot_die "no claufice release found at https://github.com/${REPO}/releases"
    fi
    load_helpers
}

main() {
    parse_args "$@"
    # the helpers leave the next steps to this script
    export CLAUFICE_INSTALLER=1
    preflight
    detect_interactive
    if [ -z "$DEB_FILE" ]; then
        # the helpers come from the release's tag: know it first
        load_helpers_version_first
    else
        load_helpers
    fi
    install_tools
    install_deb
    write_config
    start_services
    wait_healthy
    check_claude_sign_in
    summary
}

# the whole script is read before anything runs (curl | bash)
main "$@"
