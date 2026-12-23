#!/bin/bash

##########################
#
# This script installs git, to get the claufice source
#
##########################
#
# usage:
# ./scripts/install_git.sh [-c | --check] [-f | --force]
#
# e.g. ./scripts/install_git.sh
#
##########################

set -euo pipefail

usage() {
    echo "usage: ./scripts/install_git.sh [-c | --check] [-f | --force]"
    echo "  -c, --check : only check that git is installed (exit 1 if not)"
    echo "  -f, --force : install even if git is already installed"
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
    has_cmd git || return 0
    git --version | awk '{print $3}'
}

tool_install() {
    apt_install git
}

install_main "git"
