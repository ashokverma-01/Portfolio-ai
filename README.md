# STUDIO.DEV MERN portfolio

## Run locally

Install dependencies once in the project root. Run the same command from the root, `admin`, or `server` to start the website, admin panel, gateway and all three services.

```powershell
Set-Location D:\Portfolio
npm install
npm run dev
```

Keep the first terminal open. If the full stack is already running, the command prints its URLs and exits. Stop the original process with Ctrl+C before restarting. If PowerShell blocks `npm.ps1`, use `npm.cmd` in place of `npm`.

Copy the root `.env.example` to `D:\Portfolio\.env` and set MongoDB, Cloudinary, and `ADMIN_API_KEY` values. The app also reads the existing `server\.env` if root `.env` is absent. Do not commit real credentials.

The frontend runs at `http://localhost:5173`, the gateway at `http://localhost:3000`, and the content, contact, and media services at ports `5001`, `5002`, and `5003`.

## Chat inbox and WhatsApp alerts

Open **Admin → Chat inbox** to read one row per browser session, sorted by latest activity. Select a row for shared contact details, messages and replies. The admin key protects the inbox. Sent messages are stored in MongoDB without automatic expiry. A session cookie groups messages. The chat records the date, page and input type for submitted messages. It does not store drafts or audio. The visitor can reopen the latest 60 chat entries in the same browser session.

The website opens directly into team chat. Only submitting a new chat message sends its text and guest reference to the linked WhatsApp account. The empty chat explains storage and forwarding before the first message. Opening the chat, typing drafts and viewing history do not send alerts. Follow-up requests and legacy clients trigger generic inbox alerts without their contents.

Use WhatsApp **Reply** on a specific guest alert and send text. The service maps the quoted alert to that browser session, saves the team response and updates the open chat using server-sent events. Use one portfolio service process per linked device. Keep it running to receive messages. If WhatsApp is offline, the message stays in the admin inbox. Follow-up requests require both a mobile number and an email address. Name and city are optional. Number and email format checks do not verify ownership. Contact details require affirmative permission. A visitor can enter a city, add a one-time approximate location rounded to two decimal places, or omit both. Follow-up form data stays out of the owner alert.

Use **Chat inbox → Leads** to find requests. Select a conversation to see earlier messages from the same session. Contact details are self-reported. WhatsApp, Call and Email open the corresponding app for manual follow-up. A map opens only when the admin selects the location link.

Use Node 24 and keep the portfolio service running. Open **Admin → WhatsApp** on localhost or over HTTPS. On mobile, choose WhatsApp in the top menu. Click **Connect WhatsApp** and scan the private code from **Linked devices → Link a device** on the phone. The code refreshes automatically and the pairing window closes after two minutes.

To switch phones, choose **Log out & change number**, then **Log out & show QR**. This disconnects the old phone before starting a new pairing. Cancelling a new scan cannot restore the old session. Existing conversations stay in the inbox. Pending alerts from before the new link stay in the inbox instead of going to another account. **Log out WhatsApp** only disconnects the phone. The admin logout icon signs out of the dashboard separately.

For initial setup from a private terminal under the same Windows account, the CLI is also available.

```powershell
Set-Location D:\Portfolio
npm run whatsapp:link
```

In WhatsApp, open **Linked devices → Link a device** and scan the terminal QR. Wait for the linked confirmation. Keep the QR and the session folder `%USERPROFILE%\.av-portfolio\whatsapp` private. The server reads this folder on the first send. To replace an expired session, stop the portfolio service, unlink the old device in WhatsApp, rename that folder for safekeeping, run the linking command again and restart the app.

By default the alert appears in the linked account's **Message yourself** chat. For a separate recipient, set `WHATSAPP_TO` in the root `.env` to an international number including country code, using digits only. Restart the service after changing that setting.

Chat accepts up to 15 requests per ten minutes per connecting IP. Clients behind a gateway may share the limit. Configure trusted proxy handling and abuse controls before public deployment. [Baileys](https://baileys.wiki/faq) uses an unofficial linked device connection. Use a dedicated account and keep the local session secure.

## Live replies and delivery

An open visitor chat subscribes to `/api/chat/events`. It also checks for missed replies every six seconds while visible and refreshes when the tab comes back or the network reconnects. Configure the reverse proxy to stream SSE without buffering and allow the eight-second keepalive.

New messages reserve a WhatsApp attempt when written to MongoDB. If sending fails, the worker retries after 30 seconds, two minutes and ten minutes, checking due work every ten seconds. It reuses the message ID on each attempt. Delivery can still be duplicated if the provider accepts a request but loses its acknowledgement. An interrupted attempt becomes eligible after one minute. A failed alert remains visible in the admin conversation. The worker ignores old records without delivery metadata.

## Deployment checks

Run `npm test`, `npm run build`, `npm audit --omit=dev` and `npm run check:production`. The last command checks configuration presence in the target environment. It does not verify provider connectivity. Serve the build from `frontend/dist` with SPA fallback over HTTPS on the same origin as `/api`. Set the production CLIENT_URL and a separate random ADMIN_API_KEY of 32 or more characters. Keep the WhatsApp session on persistent storage and use one linked portfolio worker. MongoDB needs index creation permission for the chat queue and reply IDs.

The internal services bind to loopback by default. Set SERVICE_HOST only for a separate private network. Behind a reverse proxy, set TRUSTED_PROXY to the known proxy address or subnet and restrict gateway access to it. Check `/api/health` after startup. For a local read-only smoke test, set LOAD_TEST_PORT to a dedicated local gateway with a disposable database and run `npm run test:load`. The test sends 200 GET requests with ten concurrent clients and uses the normal rate limits.

## Portfolio admin panel

Open `http://localhost:5173/admin` while the development servers are running. Set a private `ADMIN_API_KEY` in the ignored root `.env` (or the existing `server/.env`) before signing in. The panel uses that key for protected API requests and keeps it in the current browser tab session only. It can manage portfolio projects, journal articles, contact inquiries, homepage statistics, and the homepage portrait. Admin uploads set the shared homepage portrait; the file is hosted by Cloudinary and its URL is saved in MongoDB. A public visitor can upload without an account: a private anonymous browser cookie ties one photo to that browser, while the **Site stats** page lists all visitor photos for admin review and deletion. Visitor photos remain until that visitor replaces theirs or an admin deletes it. MongoDB must be reachable for saved content to load.

## Optional local model

The public chat uses human replies only. The standalone model and its tests can be set up with `npm run chat:model` (about 135 MB). The local embedding model matches visitor questions to the curated topics in `services/portfolio/src/localChat.js` and project descriptions in `server/knowledge/portfolio.md`. Update these together when published details change. The runtime uses only local model files and requires no paid API. The older OpenAI ingestion utility is separate and is not needed for chat.

The old HTML pages are now React page trees. `frontend/index.html` remains the Vite entry point.
