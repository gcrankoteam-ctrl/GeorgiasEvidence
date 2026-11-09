# Prepared app records

Sheets remains authoritative. The app server may read prepared support, notes, calendar, tracker and finance responses from private Supabase tables. Browser and authenticated-user database roles have no table or RPC access. Existing account approval remains in the API. Every cached finance read additionally validates the existing finance token with Apps Script.

## Activation

1. Apply `supabase/support-cache.sql` to the existing project.
2. Add `appscript/SupportSnapshots.gs` to the existing Apps Script project and apply `appscript/hooks.patch` to the matching source files. These hooks include submitted notes, saved changes, completed invoice import batches and automatic calendar imports. Do not replace existing invoice or note triggers.
3. Store the existing Supabase server key in Apps Script property `SUPPORT_CACHE_SERVICE_KEY` and the Deno runtime secret `SUPABASE_CACHE_KEY`. Do not store a key in git, browser code, SQL snippets, screenshots or logs.
4. Run `SUPPORT_CACHE_INSTALL`, then `SUPPORT_CACHE_REFRESH`. Confirm prepared responses match live responses, workbook selectors are restored, and source note and claim records are unchanged.
5. Deploy the Apps Script changes to the existing bridge deployment. Deploy the server source and set Deno `SUPPORT_CACHE_ENABLED=1` only after validation.

The production app remains on live Sheets reads until enabled. Preview loading has been tested with the private server connection. Cache misses, expired snapshots and cache read outages use the existing connection. A source write first invalidates prepared copies. If invalidation fails, no source write starts, so retrying retains the existing submission ID. This prevents stale records from being returned after a confirmed save.

Edits and submissions queue a refresh. A three-hour timer catches changes that do not emit edit events. Snapshots expire by Melbourne midnight. Unseen months initially load from Sheets and then populate their own cache entry. Updates publish only if the source generation still matches, so an older refresh cannot overwrite a newer edit.

## Rollback

Set Deno `SUPPORT_CACHE_ENABLED=0` to restore live reads and writes. Set Apps Script `SUPPORT_CACHE_ENABLED=0` to stop publishing. Source records, current account approvals, invoice duplicate detection and finance sessions are unchanged.

## Validation

Ten tests pass with `node --test qa/snapshot-cache.test.mjs`. Live database checks passed for private grants, invalidation and generation races. Apps Script published real support, calendar, tracker, notes and finance copies and compared each stored payload with its source result. Source note and claim hashes were unchanged and workbook selectors were restored. Existing edit triggers are reused. Server keys are configured without storing their values in source.

An authenticated preview loaded support, calendar and notes. A complete prepared support refresh took 2.372 seconds. Direct Sheets month checks took 18.7 and 20.7 seconds for different months, so this is an indicative comparison, not a controlled same-month benchmark. Finances remained locked until its separate password was entered through the secure sign in form. The finance page and a subsequent refresh both loaded successfully after that check. No payment or claim status was changed during testing.
