#!/usr/bin/env bash
#
# Start this checkout's module for a bench, on a machine of its own: `dev/bench-scratch.sh <port>`.
#
# HOME, CODEX_HOME, the module registry and the project are a fresh temporary folder; the host is
# port 9, which refuses at once; `codex` is the tests' stand-in (test/stand-in/codex). One Codex lock
# file is written, so the `sessions` tool asks lsof who holds it, as it does on a machine where Codex
# has run. Prints the scratch folder and the project; runs in the foreground; stop it by its pid.
#
# Then, from another shell:
#   BENCH_PROJECT=<project> bun dev/bench-door.ts http://127.0.0.1:<port> 40 0 tools/call sessions
set -euo pipefail
cd "$(dirname "$0")/.."
port=${1:?say the port}
scratch=$(mktemp -d "${TMPDIR:-/tmp}/codex-bench-XXXXXX")
mkdir -p "$scratch/home" "$scratch/codex-home/thread-writer-locks" "$scratch/modules" "$scratch/project" "$scratch/machine"
touch "$scratch/codex-home/thread-writer-locks/01a175cf-1111-7111-8111-111111111111.lock"
echo "scratch $scratch"
echo "project $scratch/project"
export HOME="$scratch/home" CODEX_HOME="$scratch/codex-home" KEHIKOT_MODULES_DIR="$scratch/modules"
export KEHIKOT_ORIGINS=http://127.0.0.1:9 KEHIKOT_CODEX_ROOT="$scratch/machine" KEHIKOT_CODEX_TOOL_DIRS=
export KEHIKOT_TEST_BUN="$(command -v bun)" PATH="$PWD/test/stand-in:/usr/bin:/bin" PORT="$port"
exec "$KEHIKOT_TEST_BUN" run serve.ts
