#!/usr/bin/env bash
# Fails (exit 1) if git-tracked files look sensitive. Works locally and in CI.
# Never prints matched file contents, only file names and rule names.
set -u
cd "$(git rev-parse --show-toplevel)"
fail=0
report() { echo "FAIL [$1]: $2"; fail=1; }

# 1. dump/backup/key/env file names
while IFS= read -r f; do
  case "$f" in
    backend/prisma/migrations/*/migration.sql) continue ;;
    *.env.example|*.example|*.env.sample) continue ;;
    backend/verify_counts.sql) continue ;; # reviewed: only SELECT COUNT(*) queries, no data
  esac
  case "$f" in
    *.sql|*.dump|*.bak|*.backup|*.sql.gz|*.dump.gz) report dump-or-backup "$f" ;;
    .env|*/.env|*.env|.env.*|*/.env.*) report env-file "$f" ;;
    *.pem|*.key|*.p12|*.pfx|*id_rsa|*id_ed25519) report key-file "$f" ;;
    storage_vault/*|*/storage_vault/*|backups/*|*/backups/*|private-exports/*) report private-data-dir "$f" ;;
  esac
done < <(git ls-files)

# 2. content patterns (files only listed, never content)
scan() { # name regex [pathspec exclusions...]
  local name="$1" re="$2"; shift 2
  local files
  files=$(git grep -IlE "$re" -- . ':!*.lock' ':!package-lock.json' ':!**/package-lock.json' ':!scripts/check-sensitive-files.sh' ':!docs/**' ':!*.spec.ts' ':!**/test/**' ':!**/*.test.*' "$@" 2>/dev/null || true)
  [ -n "$files" ] && while IFS= read -r f; do report "$name" "$f"; done <<< "$files"
}
scan private-key '-----BEGIN ([A-Z]+ )?PRIVATE KEY-----'
scan aws-access-key '(AKIA|ASIA)[0-9A-Z]{16}'
scan bcrypt-hash '\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}'
scan cloudflare-r2-or-aws-secret '(secret_?access_?key|SECRET_ACCESS_KEY)[\"'\'' ]*[:=][\"'\'' ]*[A-Za-z0-9/+]{40}\b'
scan google-api-key 'AIza[0-9A-Za-z_-]{35}'
scan github-token '(ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{30,}'
scan slack-token 'xox[baprs]-[0-9A-Za-z-]{10,}'

if [ "$fail" -ne 0 ]; then echo "Sensitive-file scan FAILED"; exit 1; fi
echo "Sensitive-file scan passed"
