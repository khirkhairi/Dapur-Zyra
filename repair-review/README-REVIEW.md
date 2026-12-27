# Dapur Zyra Supabase Repair — Review Package

This is a proposed repair package only. It has not been merged, deployed, or run against Supabase.

## Files
- `api/admin.js`: maps the existing PIN-protected admin API to the real `recipes` table columns while keeping the old frontend form field names.
- `scripts/migrate-recipes.js`: reads the existing `const starter=[...]` recipe array directly from `index.html`, previews recipe names by default, and migrates recipe records plus embedded images to the existing `recipe-images` bucket only when passed `--apply`.
- `index-loader-proposal.js`: suggested public-loader replacement for `index.html`.

## Public loader change
Replace the current `dzLoadPublic()` function in `index.html` with the contents of `index-loader-proposal.js`. It reads `title`, `image_url`, `ingredients`, `instructions`, and `kitchen_note`; JSONB ingredient/instruction arrays are converted to newline text to preserve the current display design. It retains starter recipes if the remote table is empty or unavailable.

## Migration safety
1. Back up `index.html` and the database before any live migration.
2. Run the script locally with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in environment variables.
3. Default invocation is dry-run and checks that the table is empty.
4. Only run `node scripts/migrate-recipes.js index.html --apply` after confirming the preview and a database backup.
5. This script does not delete records. If an upload or insert fails partway through, it stops; clean up partial rows/files manually before retrying.

## Proposed order
1. Review code.
2. Approve branch commit (separate approval).
3. Test preview branch/Vercel preview with PIN login, list, add, edit, delete, photo upload, and public view.
4. Approve and run one-time migration (separate approval).
5. Approve production merge/deploy (separate approval).

No schema migration is included. Authentication remains the existing custom PIN gate.
