#!/bin/bash

##########################
#
# This script holds the helpers shared by the scripts in scripts/: it is
# sourced by them, not run
#
##########################
#
# usage:
# source "${SCRIPT_DIR}/common.sh"
#
# e.g. see scripts/install_tmux.sh
#
##########################

# the repository root (scripts/..)
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Messages, in the format of the Makefile and deb/release.sh
info() {
    echo "[+] $*"
}

ok() {
    echo "[✔] $*"
}

warn() {
    echo "[!] $*" >&2
}

error() {
    echo "Error: $*" >&2
}

die() {
    error "$*"
    exit 1
}

has_cmd() {
    command -v "$1" >/dev/null 2>&1
}

# version_ge <a> <b>: true when version a >= version b
version_ge() {
    [ "$(printf '%s\n%s\n' "$2" "$1" | sort -V | head -n 1)" = "$2" ]
}

# SUDO runs system-wide steps: empty for root, sudo otherwise
if [ "$(id -u)" -eq 0 ]; then
    SUDO=""
else
    SUDO="sudo"
fi

require_sudo() {
    if [ -n "$SUDO" ] && ! has_cmd sudo; then
        die "run this script as root, or install sudo"
    fi
}

require_not_root() {
    if [ "$(id -u)" -eq 0 ]; then
        die "run this script as the user who will run claufice, not as root"
    fi
}

# apt_install <package>...: Debian and Ubuntu only (the .deb's platforms)
APT_UPDATED=false
apt_install() {
    has_cmd apt-get || die "apt-get not found: these scripts support Debian and Ubuntu"
    require_sudo
    if [ "$APT_UPDATED" != true ]; then
        info "Updating the apt package lists..."
        $SUDO apt-get update -qq || die "apt-get update failed"
        APT_UPDATED=true
    fi
    info "Installing $* with apt..."
    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "$@" >/dev/null \
        || die "apt-get install $* failed"
}

# arch_name: the Debian name of this machine's architecture
arch_name() {
    case "$(uname -m)" in
        x86_64|amd64)
            echo "amd64"
        ;;
        aarch64|arm64)
            echo "arm64"
        ;;
        *)
            die "unsupported architecture: $(uname -m)"
        ;;
    esac
}

# make_tmp: sets TMP_DIR to a temporary directory, removed when the script
# exits. Call it directly, not in $(...): the trap must be the script's own
make_tmp() {
    if [ -z "${TMP_DIR:-}" ]; then
        TMP_DIR="$(mktemp -d)"
        trap 'rm -rf "$TMP_DIR"' EXIT
    fi
}

# download <url> <file>
download() {
    has_cmd curl || die "curl not found: run ./scripts/install_curl.sh first"
    curl -fsSL --retry 3 -o "$2" "$1" || die "failed to download $1"
}

# verify_sha256 <file> <sha256>
verify_sha256() {
    echo "$2  $1" | sha256sum -c --quiet - >/dev/null 2>&1 \
        || die "checksum mismatch for $(basename "$1")"
}

##########################
#
# install_main <name>: the flow every install_<tool>.sh shares. The script
# sets REQUIRED (the minimum version, empty for any), CHECK_ONLY and FORCE,
# and defines:
#   tool_version   prints the installed version, nothing if it is missing
#   tool_install   installs the tool
#
##########################

version_ok() {
    [ -n "$1" ] && { [ -z "$REQUIRED" ] || version_ge "$1" "$REQUIRED"; }
}

install_main() {
    local name="$1"
    local current

    current="$(tool_version 2>/dev/null || true)"

    if [ "$CHECK_ONLY" = true ]; then
        if version_ok "$current"; then
            ok "$name $current"
            return 0
        fi
        if [ -n "$current" ]; then
            error "$name $current is older than the required $REQUIRED"
        else
            error "$name is not installed"
        fi
        return 1
    fi

    if [ "$FORCE" != true ] && version_ok "$current"; then
        ok "$name $current is already installed"
        return 0
    fi

    if [ -n "$current" ] && [ "$FORCE" != true ]; then
        info "$name $current is older than the required $REQUIRED: upgrading"
    fi

    tool_install
    hash -r

    current="$(tool_version 2>/dev/null || true)"
    if ! version_ok "$current"; then
        if [ -n "$current" ]; then
            die "$name $current is installed, but $REQUIRED or later is required"
        fi
        die "$name was not found after the install"
    fi
    ok "$name $current installed"
}
