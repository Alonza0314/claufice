#!/bin/bash

##########################
#
# This script installs curl, which the claude hooks report through and the
# other install scripts download with
#
##########################
#
# usage:
# ./scripts/install_curl.sh [-c | --check] [-f | --force]
#
# e.g. ./scripts/install_curl.sh
#
##########################

set -euo pipefail

usage() {
    echo "usage: ./scripts/install_curl.sh [-c | --check] [-f | --force]"
    echo "  -c, --check : only check that curl is installed (exit 1 if not)"
    echo "  -f, --force : install even if curl is already installed"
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
    has_cmd curl || return 0
    curl --version | head -n 1 | awk '{print $2}'
}

tool_install() {
    apt_install curl ca-certificates
}

install_main "curl"
