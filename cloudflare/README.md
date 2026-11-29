# Familyhood on Cloudflare

Familyhood uses its own Worker, D1 database, private R2 bucket, cron schedule and GitHub repository. The Worker serves the existing PWA assets and same-origin API. The Node entry point is retained for local fallback. The D1 migrations start with an empty database. A transfer of any real legacy data would need an approved backup and migration plan, including copying file bytes into R2 and verifying every audience rule. Never commit the SQLite files, Wrangler state, or secrets.

## Local verification

Use Node.js 24 or later and run `npm ci` and `npm run test:worker` from the repository root. The test command starts its own local Workers runtime, runs D1 migrations, and uses emulated D1 and R2. It does not connect to a Cloudflare account.

To open an interactive preview in a local browser:

```sh
npx wrangler d1 migrations apply DB --local
npx wrangler dev --local --ip 127.0.0.1 --port 4174 \
  --var FAMILYHOOD_GATE:local --var FAMILYHOOD_DEMO:1
```

The local preview at http://127.0.0.1:4174 uses isolated sample data.

## Hosted staging requirements

1. Verify the account's current Workers requests and CPU, D1 reads, writes and storage, and R2 storage and operations, along with existing usage projections. Record the available headroom and check the proposed resource names for collisions before provisioning. Capture a read-only inventory of relevant existing Worker routes, binding identifiers, DNS entries and cron configuration as a rollback reference. Keep the inventory private and omit secret values. The migration has no dependency on editing any existing resource.
2. Use dedicated resources for Familyhood staging. Keep R2 public access disabled. Set the real D1 ID in deploy configuration. The checked-in all-zero ID is a local placeholder. Keep Workers preview URLs and the default `workers.dev` endpoint disabled. Use only an approved staging hostname or route. If attaching it requires changing an existing zone, DNS, Access policy, or live infrastructure, obtain approval first.
3. Configure new Familyhood-only staging and owner bootstrap secrets through the approved secret manager. The Worker requires `FAMILYHOOD_STAGING_PASSWORD` of at least 24 characters for HTTPS staging, with username `familyhood`. `FAMILYHOOD_OWNER_INVITE` is a separate one-time bootstrap secret of at least 24 characters. Remove the bootstrap secret after use. Keep `FAMILYHOOD_DEMO=0` for real-family testing. Configure Familyhood-specific `FAMILYHOOD_VAPID_PUBLIC`, `FAMILYHOOD_VAPID_PRIVATE`, and `FAMILYHOOD_PUSH_CONTACT` to enable Web Push. No existing SiteStyles credential is needed.
4. Apply migrations to the dedicated staging database, deploy only the staging Worker, and confirm that unauthenticated requests to the shell and APIs are denied. Use sample accounts and files to validate invitation races, cross-device sign-in, media isolation, PWA installation and live opt-in push delivery on HTTPS. Keep hosted staging private through approval.

D1 changes use transactional batches. Media remains authenticated on every request and supports byte ranges for video. Push payloads contain generic notification text and deep links. User messages and uploads are excluded from the service-worker cache. The app polls only while visible and idle, uses conditional requests, and syncs more often in Tap In.

## Owner HQ and shared sign-in

Add a **Familyhood by SiteStyles** entry under **My Tools** in Owner HQ when the staging or production launch URL is approved. Use a direct link to the PWA rather than an iframe. The Owner HQ entry is an independent change in that project and does not require changes to its login.

The D1 schema reserves `external_identities` for identities keyed by the provider's immutable issuer and subject. Once the SiteStyles identity provider details are available, register a dedicated Familyhood OIDC client and use Authorization Code with PKCE, exact redirect URIs, and state, nonce, issuer, signature and audience validation. Exchange that identity for a Familyhood session. Link existing accounts only after verified sign-in or invitation approval. Familyhood continues to enforce its own circle memberships and audiences. No shared sign-in route is enabled in this build.

## Missy usage

The built-in suggestion and clarification tools run without an external API. D1 records daily feature counts in Familyhood using provider `built-in`. The ledger stores no prompts, messages or family content. For a future external provider, provision a Familyhood-specific API credential or provider project, keep it in Worker secrets, and record provider/model, request counts and tokens on that server-side path. Enable an external provider only after its contract, privacy terms and spending limits are agreed.
