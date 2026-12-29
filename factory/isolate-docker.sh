set -euo pipefail

# Blacksmith shares /var/lib/docker across jobs. Start with an empty store
# on the disposable VM before installing dependencies or applying a patch.
root=$(sudo mktemp -d /var/tmp/docker.XXXXXXXX)
sudo systemctl stop docker.service docker.socket
config=/etc/docker/daemon.json
if ! sudo test -f "$config"; then echo '{}' | sudo tee "$config" >/dev/null; fi
temporary=$(sudo mktemp)
sudo jq --arg root "$root" '.["data-root"] = $root' "$config" | sudo tee "$temporary" >/dev/null
sudo mv "$temporary" "$config"
sudo systemctl start docker
test "$(docker info --format '{{.DockerRootDir}}')" = "$root"
test -z "$(docker image ls -aq)"
