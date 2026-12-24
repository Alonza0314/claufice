#!/bin/bash

##########################
#
# This script installs Go from go.dev into /usr/local/go, to build the
# claufice backend from source
#
##########################
#
# usage:
# ./scripts/install_go.sh [-v | --version <version>] [-c | --check] [-f | --force]
#
# e.g. ./scripts/install_go.sh -v 1.26.2
#
##########################

# the Go version to install (-v overrides it); keep it at the go line of
# web/backend/go.mod
VERSION="1.26.2"

set -euo pipefail

usage() {
    echo "usage: ./scripts/install_go.sh [-v | --version <version>] [-c | --check] [-f | --force]"
    echo "  -v, --version : the Go version (default: ${VERSION})"
    echo "  -c, --check   : only check that this Go version or later is installed (exit 1 if not)"
    echo "  -f, --force   : install even if Go is already installed"
    echo "  -h, --help    : show this help"
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

GO_ROOT="/usr/local/go"
GO_PROFILE="/etc/profile.d/go.sh"

CHECK_ONLY=false
FORCE=false

while [[ $# -gt 0 ]]; do
    case "$1" in
        -v|--version)
            [[ -n "${2:-}" ]] || { usage; exit 1; }
            VERSION="${2#go}"
            shift 2
        ;;
        -c|--check)
            CHECK_ONLY=true
            shift
        ;;
        -f|--force)
            FORCE=true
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

[[ "$VERSION" =~ ^[0-9]+\.[0-9]+(\.[0-9]+)?$ ]] || die "invalid Go version '$VERSION' (e.g. 1.26.2)"
REQUIRED="$VERSION"

# the go of /usr/local/go first: a shell started before the install lacks it in PATH
go_bin() {
    if [ -x "${GO_ROOT}/bin/go" ]; then
        echo "${GO_ROOT}/bin/go"
    elif has_cmd go; then
        command -v go
    fi
}

tool_version() {
    local bin
    bin="$(go_bin)"
    [ -n "$bin" ] || return 0
    "$bin" version | sed -n 's/^go version go\([0-9][0-9.]*\).*/\1/p'
}

tool_install() {
    local tmp file sha
    require_sudo
    make_tmp
    tmp="$TMP_DIR"
    file="go${VERSION}.linux-$(arch_name).tar.gz"

    info "Downloading ${file}..."
    download "https://dl.google.com/go/${file}" "${tmp}/${file}"
    download "https://dl.google.com/go/${file}.sha256" "${tmp}/${file}.sha256"
    sha="$(tr -d '[:space:]' < "${tmp}/${file}.sha256")"
    verify_sha256 "${tmp}/${file}" "$sha"

    info "Installing Go ${VERSION} into ${GO_ROOT}..."
    $SUDO rm -rf "$GO_ROOT"
    $SUDO tar -C /usr/local -xzf "${tmp}/${file}"

    # PATH for login shells
    echo 'export PATH="$PATH:/usr/local/go/bin"' | $SUDO tee "$GO_PROFILE" >/dev/null
    if [ "$(command -v go 2>/dev/null)" != "${GO_ROOT}/bin/go" ]; then
        warn "${GO_ROOT}/bin is not in this shell's PATH: open a new login shell, or run: export PATH=\"\$PATH:${GO_ROOT}/bin\""
    fi
}

install_main "Go"
