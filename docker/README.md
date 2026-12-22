# Docker

## Install - Docker Compose

1. Check the config

    Modify system settings at `./docker/config.yaml`, e.g. the default login credential:

    ```yaml
    username: "admin"
    password: "0000"
    ```

    For other settings, make sure the change is reflected in `docker-compose.yaml` too.

2. Up the compose

    ```bash
    cd docker
    docker compose up -d
    ```

    The default db is stored at `/var/lib/system/db`, mounted in the compose file.

3. Down the compose

    ```bash
    docker compose down
    ```