# Cloudflare deployment

The Cloudflare Worker serves the existing production app in `public/` and uses the unchanged `lib/api-core.mjs` authentication and signed Apps Script bridge. The offline review HTML is not a deployment file.

## Connect the repository

In Cloudflare Workers and Pages, create a Worker from `gcrankoteam-ctrl/NDISAllinone` using branch `main` and the repository root.

Use `node --test cloudflare-worker.test.mjs` as the build command and `npx wrangler deploy` as the deploy command. The Worker name must match `georgias-support-evidence` in `wrangler.jsonc`.

## Runtime configuration

Copy the existing values from the current hosting account into this Worker's runtime variables and secrets. Do not put them in GitHub, build logs or chat.

| Name | Storage |
| --- | --- |
| `SUPABASE_URL` | Runtime variable |
| `SUPABASE_ANON_KEY` | Runtime variable, browser publishable key |
| `APPS_SCRIPT_URL` | Runtime secret |
| `BRIDGE_SECRET` | Runtime secret |

Reuse the current bridge secret exactly. Do not generate a replacement, change the Apps Script secret, or alter the approved user list.

After deployment, confirm sign in and a read-only refresh. Do not submit test notes, import invoices, send emails or change payment or claim statuses during verification.

Once the new address is confirmed, update the existing Supabase redirect allowlist only if its sign-in flow requires it. Update the Apps Script `SUPPORT_WEB_SITE_URL` property to the confirmed app URL so handover links use the new host. These account settings are separate from this repository change and require access to the relevant accounts.

## Existing hosting and pending work

The Deno entrypoint remains available. No existing site, records, permissions or secrets are removed by this change.

The 2025 handover test, provider goal saving, and appointment import changes are still pending backend verification. They are not enabled by this migration.
