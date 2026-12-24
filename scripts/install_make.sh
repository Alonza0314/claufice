#!/bin/bash

##########################
#
# This script installs make, to build claufice from source
#
##########################
#
# usage:
# ./scripts/install_make.sh [-c | --check] [-f | --force]
#
# e.g. ./scripts/install_make.sh
#
##########################

set -euo pipefail

usage() {
    echo "usage: ./scripts/install_make.sh [-c | --check] [-f | --force]"
    echo "  -c, --check : only check that make is installed (exit 1 if not)"
    echo "  -f, --force : install even if make is already installed"
    echo "  -h, --help  : show this help"
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

REQUIRED=""
CHECK_ONLY=false
FORCE=false

while [[ $# -gt 0 ]]; do
    case "$1" in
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

tool_version() {
    has_cmd make || return 0
    make --version | head -n 1 | awk '{print $3}'
}

tool_install() {
    apt_install make
}

install_main "make"
