# Georgia’s Support Evidence for Deno Deploy

This is a clean Deno Deploy package. The app entrypoint is `deno-server.mjs`, configured in `deno.json`.

Create a new GitHub repository and upload the contents of this ZIP to its root. In Deno Deploy, create a new app and select that repository. The app configuration is read from `deno.json`.

Add these values in the Deno Deploy app’s environment settings. Keep them out of the repository:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `APPS_SCRIPT_URL`
- `BRIDGE_SECRET`

`BRIDGE_SECRET` must match the Apps Script property `SUPPORT_WEB_BRIDGE_SECRET`. After deployment, update the Apps Script property `SUPPORT_WEB_SITE_URL` to the new app’s HTTPS address.

The package includes only the server, its API handler, and the public files served by the app. It does not include Netlify, Render, Docker, tests, or development files.
