#!/bin/bash

##########################
#
# This script installs the claude CLI (Claude Code) for the current user,
# with Anthropic's native installer, into ~/.local/bin. Run it as the user
# who will run claufice: the employees use this user's claude and sign-in
#
##########################
#
# usage:
# ./scripts/install_claude.sh [-v | --version <stable | latest | version>] [-c | --check] [-f | --force]
#
# e.g. ./scripts/install_claude.sh
#
##########################

# the claude version to install (-v overrides it): stable, latest or an
# exact version; empty for the installer's default (stable)
VERSION=""

set -euo pipefail

usage() {
    echo "usage: ./scripts/install_claude.sh [-v | --version <stable | latest | version>] [-c | --check] [-f | --force]"
    echo "  -v, --version : the release channel or an exact version (default: the installer's own, stable)"
    echo "  -c, --check   : only check that claude is installed (exit 1 if not)"
    echo "  -f, --force   : install even if claude is already installed"
    echo "  -h, --help    : show this help"
    echo "Signing in is not part of this script: run claude once afterwards."
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

INSTALLER_URL="https://claude.ai/install.sh"
LOCAL_BIN="${HOME}/.local/bin"

CHECK_ONLY=false
FORCE=false

while [[ $# -gt 0 ]]; do
    case "$1" in
        -v|--version)
            [[ -n "${2:-}" ]] || { usage; exit 1; }
            VERSION="$2"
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

[[ -z "$VERSION" || "$VERSION" =~ ^(stable|latest|[0-9]+\.[0-9]+\.[0-9]+)$ ]] \
    || die "invalid claude version '$VERSION' (stable, latest or e.g. 2.1.354)"

# an exact version is the minimum; a channel accepts any installed claude
REQUIRED=""
if [[ "$VERSION" =~ ^[0-9] ]]; then
    REQUIRED="$VERSION"
fi

if [ "$CHECK_ONLY" != true ]; then
    require_not_root
fi

# claude in PATH, or in ~/.local/bin (systemd's and some shells' PATH lack it)
claude_bin() {
    if has_cmd claude; then
        command -v claude
    elif [ -x "${LOCAL_BIN}/claude" ]; then
        echo "${LOCAL_BIN}/claude"
    fi
}

tool_version() {
    local bin
    bin="$(claude_bin)"
    [ -n "$bin" ] || return 0
    # "2.1.354 (Claude Code)"
    "$bin" --version 2>/dev/null | sed -n 's/^\([0-9][0-9.]*\).*/\1/p' | head -n 1
}

tool_install() {
    local tmp
    make_tmp
    tmp="$TMP_DIR"

    info "Downloading the claude installer..."
    download "$INSTALLER_URL" "${tmp}/install.sh"

    info "Installing claude${VERSION:+ ${VERSION}} for ${USER:-$(id -un)}..."
    if [ -n "$VERSION" ]; then
        bash "${tmp}/install.sh" "$VERSION" || die "the claude installer failed"
    else
        bash "${tmp}/install.sh" || die "the claude installer failed"
    fi

    case ":${PATH}:" in
        *":${LOCAL_BIN}:"*)
        ;;
        *)
            warn "${LOCAL_BIN} is not in PATH: add it to your shell profile, e.g. export PATH=\"\$HOME/.local/bin:\$PATH\""
        ;;
    esac
}

install_main "claude"

if [ "$CHECK_ONLY" != true ] && [ -z "${CLAUFICE_INSTALLER:-}" ]; then
    # (install.sh checks the sign-in itself) never sign in for the user: claufice does not touch the claude sign-in
    info "Next: run claude once to finish its first-time setup and sign in"
fi
