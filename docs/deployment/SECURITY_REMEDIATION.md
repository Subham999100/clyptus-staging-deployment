# Security Remediation: committed database dump (SEC-12)

Status of historical exposure: **UNRESOLVED** until every step in sections 2 to 4 is completed by an operator.
Removing the file from the working tree and the index (done on branch `staging-readiness-fixes`) does NOT remove it
from git history, from existing clones or forks, from CI caches, or from any copy already downloaded.

## 1. What was done in the repository

- `backend/clyptus_backup.sql` (about 660 KB) was copied to `secure-backups/` next to the repository (outside it; size and SHA-256 verified identical),
  then removed from the index (`git rm --cached`) and the working tree. Move that copy to encrypted storage and securely delete the local copy when no longer needed.
- `.gitignore` now blocks `*.sql` (except `backend/prisma/migrations/**/migration.sql`), `*.dump`, `*.bak`, `*.backup`, `backups/`, `secure-backups/`, `private-exports/`, `storage_vault/`, key files and real `.env*` files.
- `scripts/check-sensitive-files.sh` runs in CI (`secret-scan` job) and fails on tracked dumps, env files, private keys, AWS/Google/GitHub/Slack key patterns and bcrypt hashes.
- `backend/verify_counts.sql` was inspected: it holds only `SELECT COUNT(*)` queries, no data. It is allow-listed in the scan.

## 2. Credential rotation (operator, required)

The dump contained user rows with bcrypt password hashes, candidate emails and phones, and session token hashes. Treat all of it as compromised.

1. Identify every account in the dump: load the off-repo copy into a throwaway local Postgres on a trusted machine and query `users` (email, role, organisation). Do not paste the output into tickets or chat.
2. Force a password reset for **every** account in the dump: platform super-admins and organisation admins first, then recruiters, then candidates.
3. Rotate secrets that may have been reused or derived on the machine that produced the dump: `JWT_SECRET`, `COOKIE_SECRET`, `ORG_SECRETS_KEY`
   (re-encrypt stored data first if the key protects stored data), `AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY` (same caveat), SMTP, Razorpay/Stripe, Gemini/Groq, R2/S3 keys.
4. Notify affected candidates and organisations if legal or privacy obligations require it (consult the data-protection owner).

## 3. Session invalidation (SQL/ops steps for the operator; NOT executed by this change)

Run against the target environment only, after a backup, in a `psql` session:

```sql
BEGIN;
-- Revoke platform sessions (table: platform_sessions)
UPDATE platform_sessions SET "revokedAt" = now() WHERE "revokedAt" IS NULL;
-- Revoke refresh tokens, if the table exists in your schema version (table: refresh_tokens)
UPDATE refresh_tokens SET "revokedAt" = now() WHERE "revokedAt" IS NULL;
-- Require a password change at next login
UPDATE users SET "mustChangePassword" = true;
COMMIT;
```

Verify table and column names with `\d platform_sessions` first. Access tokens are stateless JWTs (default life 1 day): rotating `JWT_SECRET`
and restarting the backend invalidates all of them immediately. Do this together with the password resets.

## 4. Git history cleanup (coordinated; NOT executed by this change)

Rewriting history is destructive and affects every collaborator. Agree a freeze window first.

```bash
# 0. Work on a fresh mirror clone; keep the original as a backup
git clone --mirror git@github.com:Clyptus-Soft/Clyptus-software-solutions-job-portal.git repo-mirror.git
cd repo-mirror.git
# 1. Remove the dump from all history (install git-filter-repo first)
git filter-repo --invert-paths --path backend/clyptus_backup.sql
# 2. Review, then force-push all refs (requires temporarily lifting branch protection)
git push --force --mirror origin
```

After the push:

- Every collaborator must discard old clones and re-clone; do not merge old history back.
- Pull request refs (`refs/pull/*`) and forks still hold the old objects: ask GitHub Support to purge cached views and run garbage collection, and ask fork owners to delete forks.
- Re-enable branch protection; run `scripts/check-sensitive-files.sh` and `git log --all -- '*.sql'` on the new history.
- The rotation in section 2 stays mandatory even after the rewrite, because the data may already have been copied.

## 5. Completion checklist

- [ ] Off-repo copy moved to encrypted storage; local copies securely deleted
- [ ] All dump accounts reset; secrets rotated
- [ ] Sessions revoked, `JWT_SECRET` rotated, backend restarted
- [ ] History rewritten and force-pushed; clones and forks cleaned; GitHub cache purge requested
- [ ] CI `secret-scan` job green on the rewritten history

Until this checklist is complete the exposure is **UNRESOLVED**.
