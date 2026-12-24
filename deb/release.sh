#!/usr/bin/env bash

# Builds the claufice .deb: ./deb/release.sh v1.2.3 → pkg/claufice_1.2.3_<arch>.deb
# (the release workflow runs it on a published vX.Y.Z release).

set -euo pipefail

# files root:root 0644 / 0755 whatever the builder's umask
umask 022

if [[ $# -ne 1 ]]; then
    echo "Usage: $0 <version-tag>"
    echo "Example: $0 v1.0.0"
    exit 1
fi

VERSION_TAG="$1"

# a Debian version starts with a digit: drop a leading v/V
DEB_VERSION="${VERSION_TAG#v}"
DEB_VERSION="${DEB_VERSION#V}"

if [[ ! "$DEB_VERSION" =~ ^[0-9][0-9A-Za-z.+~-]*$ ]]; then
    echo "Error: invalid version tag '$VERSION_TAG'"
    echo "Allowed input examples: v1.2.3, 1.2.3, 2.0.0-rc1"
    exit 1
fi

PKG_NAME="claufice"
PKG_ARCH="$(dpkg --print-architecture)"
PKGROOT="pkg/${PKG_NAME}_${DEB_VERSION}_${PKG_ARCH}"
DEB_TEMPLATE_DIR="deb/claufice"
DEB_OUTPUT="${PKGROOT}.deb"
SHARE_DIR="usr/share/claufice"

echo "[+] Building backend + frontend..."
# the top bar shows the release's own tag (a plain make adds the commit)
APP_VERSION="$VERSION_TAG" make

if [[ ! -f build/claufice ]]; then
    echo "Error: build/claufice not found"
    exit 1
fi
if [[ ! -f build/frontend/index.html ]]; then
    echo "Error: build/frontend not found"
    exit 1
fi

echo "[+] Preparing package root: ${PKGROOT}"
rm -rf "$PKGROOT"
mkdir -p \
    "$PKGROOT/DEBIAN" \
    "$PKGROOT/usr/bin" \
    "$PKGROOT/usr/lib/systemd/user" \
    "$PKGROOT/$SHARE_DIR/frontend" \
    "$PKGROOT/usr/share/doc/claufice"

echo "[+] Copying the binary, the frontend and the user services..."
install -m 755 build/claufice "$PKGROOT/usr/bin/claufice"
cp -r build/frontend/. "$PKGROOT/$SHARE_DIR/frontend/"
# make's build marker is not part of the site
rm -f "$PKGROOT/$SHARE_DIR/frontend/.stamp"
install -m 644 "$DEB_TEMPLATE_DIR/usr/lib/systemd/user/claufice-tmux.service" "$PKGROOT/usr/lib/systemd/user/"
install -m 644 "$DEB_TEMPLATE_DIR/usr/lib/systemd/user/claufice.service" "$PKGROOT/usr/lib/systemd/user/"
install -m 644 LICENSE "$PKGROOT/usr/share/doc/claufice/copyright"

echo "[+] Writing the config template..."
# each user's own copy is made from it on the first start of claufice.service
# (~/.config/claufice/config.yaml): absolute frontend path, the database under
# ~/.local/share/claufice, port 9999, ~/office, ~/.local/share/claufice
# and the claufice tmux socket (make run keeps 8889, ~/office_dev,
# ~/.local/share/claufice-dev and claufice-dev, so a source build can run next
# to an installed office)
install -m 644 config.yaml "$PKGROOT/$SHARE_DIR/config.yaml"
sed -i \
    -e 's|^\(  frontendFilePath:\).*|\1 "/usr/share/claufice/frontend"|' \
    -e 's|^\(    path:\) "~/office_dev/claufice.db"|\1 "~/.local/share/claufice/claufice.db"|' \
    -e 's|^\(  port:\) 8889|\1 9999|' \
    -e 's|^\(  root:\) "~/office_dev"|\1 "~/office"|' \
    -e 's|^\(  dataDir:\) "~/.local/share/claufice-dev"|\1 "~/.local/share/claufice"|' \
    -e 's|^\(  tmuxSocket:\) "claufice-dev"|\1 "claufice"|' \
    -e 's| (the installed office: ~/office)||' -e 's| (installed: [^)]*)||' \
    "$PKGROOT/$SHARE_DIR/config.yaml"
grep -q 'frontendFilePath: "/usr/share/claufice/frontend"' "$PKGROOT/$SHARE_DIR/config.yaml" \
    || { echo "Error: frontendFilePath not set in the packaged config"; exit 1; }
grep -q 'path: "~/.local/share/claufice/claufice.db"' "$PKGROOT/$SHARE_DIR/config.yaml" \
    || { echo "Error: db.path not set in the packaged config"; exit 1; }
grep -q '^  port: 9999' "$PKGROOT/$SHARE_DIR/config.yaml" \
    || { echo "Error: port not set in the packaged config"; exit 1; }
grep -q '^  root: "~/office"' "$PKGROOT/$SHARE_DIR/config.yaml" \
    || { echo "Error: office.root not set in the packaged config"; exit 1; }
grep -q '^  dataDir: "~/.local/share/claufice"' "$PKGROOT/$SHARE_DIR/config.yaml" \
    || { echo "Error: office.dataDir not set in the packaged config"; exit 1; }
grep -q 'tmuxSocket: "claufice"' "$PKGROOT/$SHARE_DIR/config.yaml" \
    || { echo "Error: office.tmuxSocket must be claufice (claufice-tmux.service)"; exit 1; }

echo "[+] Preparing DEBIAN metadata..."
install -m 644 "$DEB_TEMPLATE_DIR/DEBIAN/control" "$PKGROOT/DEBIAN/control"
install -m 755 "$DEB_TEMPLATE_DIR/DEBIAN/postinst" "$PKGROOT/DEBIAN/postinst"
install -m 755 "$DEB_TEMPLATE_DIR/DEBIAN/prerm" "$PKGROOT/DEBIAN/prerm"
sed -i -e "s/<version>/${DEB_VERSION}/g" -e "s/<arch>/${PKG_ARCH}/g" "$PKGROOT/DEBIAN/control"
echo "Installed-Size: $(du -sk --exclude=DEBIAN "$PKGROOT" | cut -f1)" >> "$PKGROOT/DEBIAN/control"

echo "[+] Building deb package..."
find "$PKGROOT" -type d -exec chmod 755 {} +
find "$PKGROOT/$SHARE_DIR/frontend" -type f -exec chmod 644 {} +
dpkg-deb --root-owner-group --build "$PKGROOT" "$DEB_OUTPUT"

# the checksum install.sh verifies the download against
(cd "$(dirname "$DEB_OUTPUT")" && sha256sum "$(basename "$DEB_OUTPUT")" > "$(basename "$DEB_OUTPUT").sha256")

echo "[✔] Done: ${DEB_OUTPUT} (+ .sha256)"
