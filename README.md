# Lootlet

Lootlet is a collectible game with a pack creator, two distinct marketplaces, a player inventory, and collections grouped by original pack. Players can fish, trade, join clans, chat, compete in game lobbies, and build or visit shared 3D islands. There are no seeded packs, users, or market listings.

## Stack

- React and Vite render the application. Three.js renders islands and their props.
- Netlify Server handles the same-origin API and WebSockets. Netlify Identity provides accounts, email confirmation, invitations, and password recovery.
- Netlify Database (Postgres) and Drizzle persist gameplay and economy data. Netlify Blobs store player artwork. Netlify Image CDN delivers resized images.
- Lootlet Bot uses the Netlify AI Gateway. Requests and replies are private to the requesting player, and the bot reports provider errors rather than inventing a fallback response.

## Local development

Use Node.js 24 or later and the Netlify CLI. From a checkout linked to a Netlify project, install dependencies and start the local environment:

```sh
npm ci
netlify dev --port 8889
```

Open `http://localhost:8889`. For frontend-only work, `npm run dev` starts Vite, but does not provide the Netlify API, image optimization, or database. Netlify Identity is not emulated locally; verify account, marketplace, and multiplayer flows on a deployed preview. Deploys apply the checked-in migrations for their database branch. To make a schema change, edit `db/schema.ts` and generate an additive migration with `npm run db:generate -- --name describe_the_change`.

## Owner and economy

Assign the `lootlet-owner` Identity role only to the verified owner account. Open Manage and search for 'Identity'. Owner Hub authorizes the role on the server; a player cannot grant it through profile settings or signup metadata.

Publishing a pack never lists it. The creator enables listing eligibility and sends a separate request; an owner approves the exact revision. Before approval, the creator can buy their own published pack in Pack Hub and open it from Inventory. The Bazaar reserves individual Blooks and Market resales reserve individual pack units. Direct Blook sell values are subject to the approved pack’s price and economy limits. Daily rewards reset at midnight UTC; hourly rewards reset on the UTC hour.

## Preview smoke checks

Use two verified accounts and one owner role. Confirm the Market is empty, then create a pack with uploaded art and check that publishing alone leaves it empty. Approve the listing separately and verify the other account can buy it, open it once, and see the Blook in the original pack’s Collection. Check trade confirmation after changing an offer, Bazaar purchase and cancellation, and repeat reward claims. Join the same island in two browser sessions and verify motion, chat, prop placement, and reload. Verify a private chat and a Lootlet Bot conversation are unreadable from the other account.
