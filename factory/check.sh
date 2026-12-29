set -euo pipefail
RUNNER_TEMP=${RUNNER_TEMP:-$(mktemp -d)}

# Proposed tests can execute arbitrary code. Keep the runner, its environment,
# network and artifact credentials outside the container.
image=mcr.microsoft.com/playwright:v$(pnpm exec playwright --version | cut -d" " -f2)-noble
docker pull "$image"
mkdir "$FACTORY_DIR/shots"
for check in format:check lint test build test:e2e shots; do
  result=fail
  if docker run --rm --network none --user "$(id -u):$(id -g)" --shm-size=1g \
    -v "$PWD:/work" -w /work -v "$(dirname "$(dirname "$(command -v node)")"):/node:ro" \
    --cap-drop ALL \
    -e HOME=/tmp -e CI=true -e NO_COLOR=1 -e PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    -e PATH=/node/bin:/usr/bin:/bin "$image" pnpm "$check" 2>&1 | tail -c 3000 > "$RUNNER_TEMP/check-tail"; then
    result=pass
  fi
  echo "$check $result" >> "$FACTORY_DIR/checks.md"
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
      file="e2e/screenshots/harness-$state-$scheme-$width.png"
      if [[ ! -f "$file" || -L "$file" ]]; then
        echo "fail missing $state $scheme $width" >> "$FACTORY_DIR/checks.md"
      fi
    done
  done
done
if [[ -d e2e/screenshots && ! -L e2e && ! -L e2e/screenshots ]]; then
  find e2e/screenshots -type f -name '*.png' -size -8M -exec cp {} "$FACTORY_DIR/shots/" \;
fi
