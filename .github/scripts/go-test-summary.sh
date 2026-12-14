#!/usr/bin/env bash
# Prints a Markdown summary of a 'go test -v' log: tests passed, failed and
# skipped (subtests included), packages, and the names of failed tests.
#
# Usage: .github/scripts/go-test-summary.sh go-test.log >> "$GITHUB_STEP_SUMMARY"

set -euo pipefail

log="${1:?usage: go-test-summary.sh <go test -v log>}"
[ -f "$log" ] || { echo "go-test-summary: $log not found" >&2; exit 1; }

count() { grep -cE "$1" "$log" || true; }

passed="$(count '^[[:space:]]*--- PASS: ')"
failed="$(count '^[[:space:]]*--- FAIL: ')"
skipped="$(count '^[[:space:]]*--- SKIP: ')"
pkg_ok="$(count '^ok[[:space:]]')"
pkg_fail="$(count '^FAIL[[:space:]]')"
# Without -coverprofile: "?   pkg [no test files]"; with it: "\tpkg\t\tcoverage: ...".
pkg_none="$(count '^(\?[[:space:]].*\[no test files\]|[[:space:]]+[^[:space:]]+[[:space:]]+coverage: )')"

echo "### Go tests"
echo
echo "| Tests (subtests included) | Count |"
echo "| --- | --- |"
echo "| Passed | $passed |"
echo "| Failed | $failed |"
echo "| Skipped | $skipped |"
echo
echo "Packages: $pkg_ok passed, $pkg_fail failed, $pkg_none without tests."

if [ "$failed" -gt 0 ]; then
  echo
  echo "Failed tests:"
  echo
  grep -E '^[[:space:]]*--- FAIL: ' "$log" |
    sed -E 's/^[[:space:]]*--- FAIL: ([^ ]+).*/- `\1`/' |
    head -n 50
fi
