#!/bin/bash

##########################
#
# This script removes claufice (Claude Office) without cloning the
# repository: it stops the systemd user services (which ends the employees'
# claude sessions) and removes the package. Your config and database are
# kept unless you ask (-p); the employees' folders (~/office) and their
# conversations (~/.claude) are never deleted. The tools (tmux, curl, claude)
# stay. Run it as the user who runs claufice (not root).
#
##########################
#
# usage:
# curl -fsSL https://raw.githubusercontent.com/Alonza0314/claufice/main/uninstall.sh | bash
# curl -fsSL https://raw.githubusercontent.com/Alonza0314/claufice/main/uninstall.sh | bash -s -- [options]
# ./uninstall.sh [-p | --purge] [-y | --yes]
#
# e.g. curl -fsSL https://raw.githubusercontent.com/Alonza0314/claufice/main/uninstall.sh | bash -s -- -p
#
##########################

# the GitHub repository the scripts/ helpers come from
REPO="Alonza0314/claufice"
# the ref of the helpers
REF="main"

set -euo pipefail

usage() {
    echo "usage: uninstall.sh [-p | --purge] [-y | --yes]"
    echo "  -p, --purge : also delete your config and database (~/.config/claufice, ~/.local/share/claufice)"
    echo "  -y, --yes   : ask nothing (delete the config and database only with -p)"
    echo "  -h, --help  : show this help"
}

boot_die() {
    echo "Error: $*" >&2
    exit 1
}

CONFIG_DIR="${HOME}/.config/claufice"
DATA_DIR="${HOME}/.local/share/claufice"
OFFICE_DIR="${HOME}/office"

PURGE=false
PURGE_GIVEN=false
ASSUME_YES=false
INTERACTIVE=false
WORK_DIR=""

parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            -p|--purge)
                PURGE=true
                PURGE_GIVEN=true
                shift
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
}

detect_interactive() {
    if [ "$ASSUME_YES" != true ] && { : </dev/tty; } 2>/dev/null; then
        INTERACTIVE=true
    fi
}

# confirm <question>: yes / no, no by default
confirm() {
    local reply
    printf '%s [y/N]: ' "$1" >/dev/tty
    IFS= read -r reply </dev/tty || true
    [[ "$reply" =~ ^[Yy]([Ee][Ss])?$ ]]
}

preflight() {
    [ "$(id -u)" -ne 0 ] || boot_die "run uninstall.sh as the user who runs claufice, not as root (it uses sudo where needed)"
    command -v sudo >/dev/null 2>&1 || boot_die "sudo not found"
    command -v curl >/dev/null 2>&1 || boot_die "curl not found"
}

# scripts/common.sh: from a clone when uninstall.sh runs from one, else downloaded
load_helpers() {
    local here=""
    if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
        here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    fi
    WORK_DIR="$(mktemp -d)"
    trap 'rm -rf "$WORK_DIR"' EXIT

    if [ -n "$here" ] && [ -f "${here}/scripts/common.sh" ]; then
        # shellcheck source=scripts/common.sh
        source "${here}/scripts/common.sh"
    else
        curl -fsSL --retry 3 -o "${WORK_DIR}/common.sh" "https://raw.githubusercontent.com/${REPO}/${REF}/scripts/common.sh" \
            || boot_die "failed to download scripts/common.sh"
        # shellcheck source=scripts/common.sh
        source "${WORK_DIR}/common.sh"
    fi
}

package_installed() {
    dpkg-query -W -f='${Status}' claufice 2>/dev/null | grep -q "install ok installed"
}

ask_what() {
    if [ "$INTERACTIVE" != true ]; then
        return 0
    fi
    echo "This stops the office: every employee's claude session ends (their folders and conversations stay)."
    confirm "Remove claufice?" || { echo "Nothing removed."; exit 0; }
    if [ "$PURGE_GIVEN" != true ] && { [ -d "$CONFIG_DIR" ] || [ -d "$DATA_DIR" ]; }; then
        if confirm "Also delete your config and database (${CONFIG_DIR}, ${DATA_DIR})?"; then
            PURGE=true
        fi
    fi
}

# the user's systemd manager, also from a session without one (su, sudo -u)
user_systemd() {
    export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
    systemctl --user show-environment >/dev/null 2>&1
}

stop_services() {
    if ! user_systemd; then
        warn "cannot reach your systemd user manager: the package removal stops the services instead"
        return 0
    fi
    info "Stopping the office (claufice.service, claufice-tmux.service)..."
    systemctl --user disable --now claufice.service claufice-tmux.service >/dev/null 2>&1 || true
    systemctl --user daemon-reload >/dev/null 2>&1 || true
    ok "The services are stopped"
}

remove_package() {
    if ! package_installed; then
        ok "The claufice package is not installed"
        return 0
    fi
    info "Removing the claufice package..."
    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get remove -y -qq claufice >/dev/null \
        || die "apt-get could not remove the claufice package"
    ok "The claufice package is removed"
}

purge_data() {
    if [ "$PURGE" != true ]; then
        return 0
    fi
    info "Deleting your config and database..."
    rm -rf "$CONFIG_DIR" "$DATA_DIR"
    ok "Deleted ${CONFIG_DIR} and ${DATA_DIR}"
}

summary() {
    echo
    ok "claufice is removed"
    if [ "$PURGE" != true ] && { [ -d "$CONFIG_DIR" ] || [ -d "$DATA_DIR" ]; }; then
        echo "  Kept your config and database: ${CONFIG_DIR}, ${DATA_DIR} (reinstalling picks them up)"
    fi
    if [ -d "$OFFICE_DIR" ]; then
        echo "  Kept the employees' folders:   ${OFFICE_DIR}"
    fi
    echo "  Kept the conversations:        ${HOME}/.claude/projects"
    echo "  Kept the tools:                tmux, curl, claude"
    echo "  Linger is still on; to turn it off: sudo loginctl disable-linger ${USER}"
}

main() {
    parse_args "$@"
    preflight
    detect_interactive
    load_helpers
    ask_what
    stop_services
    remove_package
    purge_data
    summary
}

# the whole script is read before anything runs (curl | bash)
main "$@"
