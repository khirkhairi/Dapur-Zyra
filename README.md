# Dapur Zyra — Vercel + Supabase

## Included
- `index.html`: existing recipe site, public Supabase recipe loading, ZyraJalal admin PIN UI, mobile gallery/camera photo selection.
- `functions/api/admin.js`: server-side PIN check and database/storage operations. Supabase service-role key stays server-side.
- `vercel.json`: Vercel function/header config.

## Before deploying
1. In Supabase Storage, create a **public** bucket named `recipe-images`.
2. Run the table setup SQL you already executed. For secure writes, run `Dapur_Zyra_Admin_Only_Policies.sql` only after creating an Auth admin as documented there—or alternatively keep policies as-is because this package writes via the server-side service-role key. The service-role key bypasses RLS and must never be exposed in browser code.
3. In Vercel, import this folder/repository as a project.
4. Set Project Settings → Environment Variables for Production (and Preview if desired):
   - `SUPABASE_URL` = `https://yjmpfsdrftrrknnblijh.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` = Supabase **secret/service_role** key (never the publishable key)
   - `ADMIN_PIN` = your chosen PIN (current requested PIN: `251817`)
5. Redeploy after adding variables.

## Important security note
The PIN is checked by the Vercel server function, not just by browser JavaScript. Keep the service-role key private. This simple PIN gate is intended for a small private admin workflow; use rate limiting / a stronger login for public or high-risk production use.

## Public site
Public visitors read recipes using the Supabase publishable key embedded in `index.html`. That key is intended to be public; table RLS must allow public SELECT only.
