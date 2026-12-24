#!/bin/bash

##########################
#
# This script installs golangci-lint into /usr/local/bin, which make lint
# runs on the backend
#
##########################
#
# usage:
# ./scripts/install_golangci_lint.sh [-v | --version <version>] [-c | --check] [-f | --force]
#
# e.g. ./scripts/install_golangci_lint.sh -v 2.11.4
#
##########################

# the golangci-lint version to install (-v overrides it); keep it at the
# version in .github/workflows/golangci-lint.yaml
VERSION="2.11.4"

set -euo pipefail

usage() {
    echo "usage: ./scripts/install_golangci_lint.sh [-v | --version <version>] [-c | --check] [-f | --force]"
    echo "  -v, --version : the golangci-lint version (default: ${VERSION})"
    echo "  -c, --check   : only check that this golangci-lint version or later is installed (exit 1 if not)"
    echo "  -f, --force   : install even if golangci-lint is already installed"
    echo "  -h, --help    : show this help"
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

BIN_DIR="/usr/local/bin"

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

[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "invalid golangci-lint version '$VERSION' (e.g. 2.11.4)"
REQUIRED="$VERSION"

tool_version() {
    has_cmd golangci-lint || return 0
    # "golangci-lint has version 2.11.4 built with ..."
    golangci-lint version 2>/dev/null | sed -n 's/.*has version v\{0,1\}\([0-9][0-9.]*\).*/\1/p'
}

tool_install() {
    local tmp
    require_sudo
    make_tmp
    tmp="$TMP_DIR"

    # golangci-lint's own installer, from the same tag: it checks the
    # release's checksums
    info "Downloading the golangci-lint v${VERSION} installer..."
    download "https://raw.githubusercontent.com/golangci/golangci-lint/v${VERSION}/install.sh" "${tmp}/install.sh"

    info "Installing golangci-lint v${VERSION} into ${BIN_DIR}..."
    $SUDO sh "${tmp}/install.sh" -b "$BIN_DIR" "v${VERSION}" \
        || die "the golangci-lint installer failed"
}

install_main "golangci-lint"
