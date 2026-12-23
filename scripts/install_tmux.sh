#!/bin/bash

##########################
#
# This script installs tmux 3.2 or later, which holds every employee's
# claude session
#
##########################
#
# usage:
# ./scripts/install_tmux.sh [-c | --check] [-f | --force]
#
# e.g. ./scripts/install_tmux.sh
#
##########################

# the oldest tmux that works: tmux -D (the claufice-tmux service) needs 3.2
REQUIRED="3.2"

set -euo pipefail

usage() {
    echo "usage: ./scripts/install_tmux.sh [-c | --check] [-f | --force]"
    echo "  -c, --check : only check that tmux ${REQUIRED} or later is installed (exit 1 if not)"
    echo "  -f, --force : install even if tmux is already installed"
    echo "  -h, --help  : show this help"
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/common.sh"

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
    has_cmd tmux || return 0
    # "tmux 3.2a", "tmux next-3.6": keep the numbers
    tmux -V | sed -e 's/^tmux //' -e 's/^next-//' -e 's/[^0-9.].*$//'
}

tool_install() {
    # the distribution's tmux: Debian 12 and Ubuntu 22.04 or later have 3.2+
    apt_install tmux
}

install_main "tmux"
