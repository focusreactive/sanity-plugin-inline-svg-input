set -euo pipefail
RUNNER_TEMP=${RUNNER_TEMP:-$(mktemp -d)}

# Proposed tests can execute arbitrary code. Keep the runner, its environment,
# network and artifact credentials outside the container.
image=mcr.microsoft.com/playwright:v$(pnpm exec playwright --version | cut -d" " -f2)-noble
docker pull "$image"
# The container gets a throwaway copy, so a proposed test cannot rewrite this script, .git or
# anything else the runner executes later. Read back only PNG files from it.
# Every check starts from a new copy, because a test could change what the later ones run.
copy=$RUNNER_TEMP/factory-tree
trap 'rm -rf "$copy"' EXIT
mkdir "$FACTORY_DIR/shots"
limit=${CHECK_SECONDS:-240}
for check in format:check lint test build test:e2e shots; do
  rm -rf "$copy"
  mkdir "$copy"
  cp -a . "$copy"
  status=0
  timeout -k 10 "$limit" docker run --rm --name factory-check --network none --user "$(id -u):$(id -g)" --shm-size=1g \
    -v "$copy:/work" -w /work -v "$(dirname "$(dirname "$(command -v node)")"):/node:ro" \
    --cap-drop ALL \
    -e HOME=/tmp -e CI=true -e NO_COLOR=1 -e PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    -e PATH=/node/bin:/usr/bin:/bin "$image" pnpm "$check" 2>&1 | tail -c 3000 > "$RUNNER_TEMP/check-tail" || status=$?
  # Killing the docker client can leave the container running.
  docker rm -f factory-check >/dev/null 2>&1 || true
  result=pass
  if (( status != 0 )); then result=fail; fi
  echo "$check $result" >> "$FACTORY_DIR/checks.md"
  if (( status == 124 || status == 137 )); then
    echo "timed out or was killed, limit $limit seconds" >> "$FACTORY_DIR/checks.md"
  fi
  if [[ "$result" == fail ]]; then
    cat "$RUNNER_TEMP/check-tail" >> "$FACTORY_DIR/checks.md"
    echo >> "$FACTORY_DIR/checks.md"
  elif [[ "$check" == test || "$check" == test:e2e || "$check" == shots ]]; then
    # Keep only numeric summaries from successful test runs.
    sed -nE 's/^[[:space:]]*(Tests[[:space:]]+)?([0-9]+) passed.*/\2 passed/p' "$RUNNER_TEMP/check-tail" >> "$FACTORY_DIR/checks.md"
  fi
done
for scheme in light dark; do
  for width in 420 1440; do
    for state in empty logo; do
      file="$copy/e2e/screenshots/harness-$state-$scheme-$width.png"
      if [[ ! -f "$file" || -L "$file" ]]; then
        echo "fail missing $state $scheme $width" >> "$FACTORY_DIR/checks.md"
      fi
    done
  done
done
if [[ -d "$copy/e2e/screenshots" && ! -L "$copy/e2e" && ! -L "$copy/e2e/screenshots" ]]; then
  find "$copy/e2e/screenshots" -type f -name '*.png' -size -8M -exec cp {} "$FACTORY_DIR/shots/" \;
fi
