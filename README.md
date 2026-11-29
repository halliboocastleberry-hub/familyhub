# Familyhood by SiteStyles

## Local interactive preview

Use Node.js 24 or newer. In this directory run:

```sh
npm ci
npm start
```

Open http://localhost:4173. The app opens an isolated sample circle. The sample chat is illustrative. Test with fictional information while reviewing the layout and workflows.

## Invitation-only testing

Use a separate SQLite directory and set `FAMILYHOOD_PREVIEW=0`. Set `FAMILYHOOD_OWNER_INVITE` to a unique random value of at least 24 characters before starting the server. Enter the value in the invitation-code field to create the first owner account. A circle owner can create email-bound invitation links from the family menu. Each invitation can be redeemed once within seven days. Start a separate browser profile to test invitations and access controls with another account.

The server listens on loopback by default. `PORT`, `FAMILYHOOD_HOST` and `FAMILYHOOD_DATA` control the listener and SQLite location. For private testing across devices, use an HTTPS reverse proxy with access limited to the test audience and persistent storage for the SQLite data directory. Browser notification permissions and PWA installation are available over HTTPS or supported localhost browsers. Push sends generic notifications and deep links. Private API data is kept out of the service-worker cache.

Missy uses built-in suggestions. Schedule Up can export an event to a calendar, and Schedule to Go opens available directions in Maps. Live SiteStyles services require their authorized integration details. Opportunity Watch accepts user-reviewed sources. Naming clearance and privacy/security review remain launch prerequisites in the handoff.
