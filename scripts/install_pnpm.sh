#!/bin/bash

##########################
#
# This script installs pnpm through corepack (which comes with Node.js), to
# build the claufice frontend from source. Needs Node.js: install_node.sh
#
##########################
#
# usage:
# ./scripts/install_pnpm.sh [-v | --version <version>] [-c | --check] [-f | --force]
#
# e.g. ./scripts/install_pnpm.sh -v 12.30.1
#
##########################

# the pnpm version to install (-v overrides it); keep it at packageManager
# in web/frontend/package.json
VERSION="12.30.1"

set -euo pipefail

usage() {
    echo "usage: ./scripts/install_pnpm.sh [-v | --version <version>] [-c | --check] [-f | --force]"
    echo "  -v, --version : the pnpm version (default: ${VERSION})"
    echo "  -c, --check   : only check that this pnpm version or later is installed (exit 1 if not)"
    echo "  -f, --force   : install even if pnpm is already installed"
    echo "  -h, --help    : show this help"
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

CHECK_ONLY=false
FORCE=false

while [[ $# -gt 0 ]]; do
    case "$1" in
        -v|--version)
            [[ -n "${2:-}" ]] || { usage; exit 1; }
            VERSION="${2#v}"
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

[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "invalid pnpm version '$VERSION' (e.g. 12.30.1)"
REQUIRED="$VERSION"

# corepack asks before downloading a package manager: never in a script
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0

tool_version() {
    has_cmd pnpm || return 0
    # outside any project, so no packageManager field picks the version
    (cd / && pnpm --version 2>/dev/null) | tail -n 1
}

# run_in <dir> <command>...: with sudo only when dir is not writable
run_in() {
    local dir="$1"
    shift
    if [ -w "$dir" ]; then
        "$@"
    else
        require_sudo
        $SUDO env "PATH=$PATH" "$@"
    fi
}

tool_install() {
    local bin_dir
    has_cmd node || die "Node.js not found: run ./scripts/install_node.sh first"

    # Node.js 25 and later no longer bundle corepack
    if ! has_cmd corepack; then
        has_cmd npm || die "neither corepack nor npm found: reinstall Node.js with ./scripts/install_node.sh"
        info "Installing corepack with npm..."
        run_in /usr/local/bin npm install -g --prefix /usr/local corepack >/dev/null
        hash -r
    fi

    # the pnpm shim next to corepack (/usr/local/bin with install_node.sh)
    bin_dir="$(dirname "$(command -v corepack)")"
    info "Enabling pnpm in ${bin_dir}..."
    run_in "$bin_dir" corepack enable --install-directory "$bin_dir" pnpm

    # the default version outside a project, for this user
    info "Activating pnpm ${VERSION}..."
    (cd / && { corepack install -g "pnpm@${VERSION}" >/dev/null 2>&1 \
        || corepack prepare "pnpm@${VERSION}" --activate >/dev/null; }) \
        || die "corepack could not install pnpm ${VERSION}"
}

install_main "pnpm"
