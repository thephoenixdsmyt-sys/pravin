
# ReScrap

ReScrap is a peer-to-peer marketplace for reusable materials. The application uses React and TypeScript with Supabase Auth, PostgreSQL, Storage and Realtime. GitHub Pages hosts the Vite build with hash-based routing.

## Run locally

Use Node.js 22.12 or later. Copy `.env.example` to `.env.local` and enter the URL and **publishable** key of a dedicated ReScrap project. Never put a Supabase secret, service-role key, password or SMTP credential into a Vite environment variable.

```sh
npm install
npm run dev
npm run test
npm run build
npx playwright install chromium
npm run test:e2e
```

The npm lockfile is included and the Pages workflow uses `npm ci`. The publishable environment variables are required for the Pages workflow.

## Dedicated Supabase setup

1. Confirm the destination project and review its existing objects. Apply the SQL files under `supabase/migrations` in filename order. The migration files assume a dedicated project.
2. Enable email sign-up and email verification. Configure SMTP for external verification and password recovery. Set the Auth Site URL to the final Pages URL, and allow the staging and local URLs plus their `?flow=recovery` redirects. Password recovery uses a link opened in the browser session that requested it.
3. Keep `app_private` out of exposed Data API schemas. Verify database grants and row-level security with separate user identities. Keep the three application Storage buckets private.
4. Configure Realtime and turn off public channel access for typing broadcasts. The migration subscribes the app tables to the Supabase Realtime publication.
5. For the isolated demo, enable anonymous Auth with project rate limits appropriate to staging. Demo workspaces expire after eight hours. Hosted abuse protection, expired-workspace cleanup and demo asset verification are release gates.
6. Enable Supabase Cron and schedule `select app_private.maintenance();` every ten minutes. This sends one pickup reminder per member per proposal and expires old pending offers. Retain expired workspaces until the project operator approves a cleanup policy that deletes Storage media through the Storage API.
7. Deploy the `delete-account` Edge Function. Set `RESCRAP_ORIGIN` to the site origin, such as `https://thephoenixdsmyt-sys.github.io` for that owner's GitHub Pages subdomain. Verify account deletion and partial-failure recovery in staging before live use.
8. Bootstrap an administrator after their verified sign-up. In the dedicated project's SQL editor, update `app_private.identities.admin` for the exact verified `auth.users.id`. The role cannot be assigned in the app.

## GitHub Pages

Use the confirmed dedicated repository. Under Settings  Pages, choose GitHub Actions. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as Actions variables. Push the source and check the workflow output, public site and verification links. Configure Auth redirects after the final URL is known.

## User guide

- Sign up and verify the email address. Complete your profile under Settings.
- Use **Post scrap** to enter item details, pricing, pickup area and up to six photographs.
- Use Marketplace to search and filter, open details, save a listing or start a conversation.
- In Messages, request the item at its listed price or submit a negotiated offer. Only the seller can reserve the listing.
- Use Exchanges to propose a pickup and share the precise location. The other participant accepts the time. Both accounts confirm collection once the pickup time arrives, then each can send a review.
- Use the Reports menu for unsafe listings, members or conversations. Disputes are submitted from the exchange.

## Demo guide

Open **Try demo** and create a workspace. Send the invite link to a second browser or device. Choose different fictional profiles, then use the marketplace and messaging normally. Production accounts do not populate the demo sample listings.

## Administrator guide

The Administration page shows account and listing activity, user moderation, category management, reports, exchanges, demo workspaces and administrative actions. Pickup addresses and chat attachments stay in participant routes. For a dispute, an administrator can cancel and release the listing after reviewing the report.

See [Architecture and verification](docs/architecture.md) for the schema, workflow and test status.


