#!/bin/bash

##########################
#
# This script installs Node.js from nodejs.org into /usr/local/lib/nodejs
# (with node, npm, npx and corepack linked in /usr/local/bin), to build the
# claufice frontend from source
#
##########################
#
# usage:
# ./scripts/install_node.sh [-v | --version <major | version>] [-c | --check] [-f | --force]
#
# e.g. ./scripts/install_node.sh -v 22
#
##########################

# the Node.js version to install (-v overrides it): a major version (its
# latest release) or an exact one; CI builds with 22
VERSION="22"

set -euo pipefail

usage() {
    echo "usage: ./scripts/install_node.sh [-v | --version <major | version>] [-c | --check] [-f | --force]"
    echo "  -v, --version : a major version (the latest release of it) or an exact one (default: ${VERSION})"
    echo "  -c, --check   : only check that this Node.js version or later is installed (exit 1 if not)"
    echo "  -f, --force   : install even if Node.js is already installed"
    echo "  -h, --help    : show this help"
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

NODE_DIR="/usr/local/lib/nodejs"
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

[[ "$VERSION" =~ ^[0-9]+(\.[0-9]+\.[0-9]+)?$ ]] || die "invalid Node.js version '$VERSION' (e.g. 22 or 22.23.5)"
REQUIRED="$VERSION"

node_arch() {
    case "$(arch_name)" in
        amd64)
            echo "x64"
        ;;
        arm64)
            echo "arm64"
        ;;
    esac
}

tool_version() {
    has_cmd node || return 0
    node -v | sed 's/^v//'
}

tool_install() {
    local tmp base file name tool
    require_sudo
    has_cmd xz || apt_install xz-utils
    make_tmp
    tmp="$TMP_DIR"

    if [[ "$VERSION" == *.* ]]; then
        base="https://nodejs.org/dist/v${VERSION}"
    else
        base="https://nodejs.org/dist/latest-v${VERSION}.x"
    fi

    download "${base}/SHASUMS256.txt" "${tmp}/SHASUMS256.txt"
    file="$(awk '{print $2}' "${tmp}/SHASUMS256.txt" | grep -E "^node-v[0-9.]+-linux-$(node_arch)\.tar\.xz$" | head -n 1 || true)"
    [ -n "$file" ] || die "no Node.js ${VERSION} build for linux-$(node_arch) at ${base}"
    name="${file%.tar.xz}"

    info "Downloading ${file}..."
    download "${base}/${file}" "${tmp}/${file}"
    verify_sha256 "${tmp}/${file}" "$(grep " ${file}\$" "${tmp}/SHASUMS256.txt" | awk '{print $1}')"

    info "Installing ${name} into ${NODE_DIR}..."
    $SUDO mkdir -p "$NODE_DIR"
    $SUDO rm -rf "${NODE_DIR:?}/${name}"
    $SUDO tar -C "$NODE_DIR" -xJf "${tmp}/${file}"
    for tool in node npm npx corepack; do
        if [ -e "${NODE_DIR}/${name}/bin/${tool}" ]; then
            $SUDO ln -sfn "${NODE_DIR}/${name}/bin/${tool}" "${BIN_DIR}/${tool}"
        fi
    done
}

install_main "Node.js"
