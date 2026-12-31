#!/usr/bin/env bash
set -u

json_only=0
if [ "${1:-}" = "--json" ]; then json_only=1; fi

tmp_dir=$(mktemp -d)
trap 'rm -rf "$tmp_dir"' EXIT

files_discovered=0
files_executed=0
files_not_executed=0
placeholder_files=0
cases_discovered=0
cases_executed=0
passed=0
failed=0
skipped=0
not_executed=0
failed_files=()
not_executed_files=()

for file in tests/*.test.ts; do
  files_discovered=$((files_discovered + 1))
  if [ ! -s "$file" ]; then
    placeholder_files=$((placeholder_files + 1))
    continue
  fi
  output_file="$tmp_dir/$files_discovered.out"
  node --experimental-strip-types "$file" >"$output_file" 2>&1 || true
  tests=$(awk '$1 == "ℹ" && $2 == "tests" { value=$3 } END { print value+0 }' "$output_file")
  file_passed=$(awk '$1 == "ℹ" && $2 == "pass" { value=$3 } END { print value+0 }' "$output_file")
  file_failed=$(awk '$1 == "ℹ" && $2 == "fail" { value=$3 } END { print value+0 }' "$output_file")
  file_skipped=$(awk '$1 == "ℹ" && $2 == "skipped" { value=$3 } END { print value+0 }' "$output_file")
  if ! rg -q '^ℹ tests [0-9]+' "$output_file"; then
    files_not_executed=$((files_not_executed + 1))
    not_executed_files+=("$file")
    continue
  fi
  files_executed=$((files_executed + 1))
  cases_discovered=$((cases_discovered + tests))
  cases_executed=$((cases_executed + file_passed + file_failed))
  passed=$((passed + file_passed))
  failed=$((failed + file_failed))
  skipped=$((skipped + file_skipped))
  if [ "$file_failed" -gt 0 ]; then failed_files+=("$file:$file_failed"); fi
done

not_executed=$((cases_discovered - cases_executed - skipped))

if [ "$json_only" -eq 1 ]; then
  printf '{"filesDiscovered":%s,"filesExecuted":%s,"placeholderFiles":%s,"filesNotExecuted":%s,"casesDiscovered":%s,"casesExecuted":%s,"passed":%s,"failed":%s,"skipped":%s,"notExecuted":%s}\n' \
    "$files_discovered" "$files_executed" "$placeholder_files" "$files_not_executed" "$cases_discovered" "$cases_executed" "$passed" "$failed" "$skipped" "$not_executed"
else
  printf 'Verification files: %s/%s executable suites executed (%s zero-byte placeholders; %s not executed)\n' "$files_executed" "$files_discovered" "$placeholder_files" "$files_not_executed"
  printf 'Verification cases: %s/%s discovered\n' "$((cases_executed + skipped))" "$cases_discovered"
  printf 'Passed: %s; Failed: %s; Skipped: %s; Not executed: %s\n' "$passed" "$failed" "$skipped" "$not_executed"
  for entry in "${failed_files[@]}"; do printf 'Failed: %s\n' "$entry"; done
  for file in "${not_executed_files[@]}"; do printf 'Not executed: %s\n' "$file"; done
fi

if [ "$failed" -gt 0 ] || [ "$files_not_executed" -gt 0 ]; then exit 1; fi
