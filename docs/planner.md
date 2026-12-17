# Content calendar on Vercel

Open **Content calendar** in the OpenReply sidebar, or visit `/planner?view=calendar`.
An OpenReply owner or admin approves **Superclerk verbinden** once per browser and selects their Superclerk workspace.
Choose Accounts to connect the posting channels, even if they already receive comments through OpenReply.
Use the same Superclerk workspace on other devices to see the same queue.
No new database, Cloudflare account, application secret or extra cron is required.

## Posting

* Choose **New post**, add media and a caption, then select each destination and its settings. Review TikTok's current creator settings and consent options. Draft, schedule and publish are distinct actions. The date picker uses your browser's local time.
* Files up to 4 MiB pass through the authenticated route. For larger MP4s, use the Superclerk upload link in the composer, then select **Library**. Instagram and TikTok require public media links. Anyone with such a URL can read the file. Superclerk handles storage, publishing, retries and account permissions. Check each destination's status, including pending creator actions, before retrying.
* For a published Instagram feed post or Reel with a permalink, open **All posts** → post details → **Create DM campaign in OpenReply**. Check the Instagram account and confirm the suggested item in the post picker. Only media returned by OpenReply for the selected account can be used. No campaign is automatically activated. For scheduled content the existing next-reel rule still acts on the first new reel, regardless of its source.
* For each Instagram destination, select **Reel → Reel audience**. Standard Reel is the default. Trial Reel · Manual lets you share with followers later in Instagram. Trial Reel · Automatic lets Instagram decide based on performance. Both start with non-followers. Switching to Story or Feed post clears the trial choice.
* In Publishing, open the workspace menu at the top right. **Disconnect Superclerk** revokes this browser's access. Cancel pending posts separately before disconnecting if desired. Revoking access does not cancel scheduled posts or disconnect existing OpenReply DM accounts. Provider limits and billing apply.

## Deployment and maintenance

The canonical HTTPS origin is NEXTAUTH_URL. Keep it aligned with the hostname used to sign in. Moving domains requires a coordinated update of existing OAuth callbacks, webhooks, the worker and any external links. Keep the existing hostname working throughout.
The public OAuth metadata at `/api/planner/client.json` must be reachable directly. Superclerk calls back to `/api/planner/callback`. The app uses PKCE and state. OAuth credentials are encrypted with ENCRYPTION_KEY in a 30-day HttpOnly cookie bound to the workspace and user. This connection is separate from DM credentials. An expired session requires reconnecting.

The UI is adapted from [Postclerk](https://github.com/superclerkhq/postclerk/tree/ec498b9a127f3c7e2705b0dbb8347bf21f89b30c) under the MIT license in `planner/LICENSE`. Its Cloudflare worker, separate login and MCP server are replaced by scoped Next.js routes. No worker from the upstream project is deployed.
Both clients use the same navigation shell and CSS module in `components/sidebar.tsx` and `components/sidebar.module.css`. Define navigation items in `components/navigation.ts`. The Vite build is isolated so its CSS and router do not affect the rest of OpenReply. The build scripts use the nested lockfile and generate `public/planner-ui`. Run `npm run build:planner` after editing that UI, then `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`. Smoke-test the metadata, signed-out API and login redirect. Before relying on delivery, connect a real account and check a draft in the provider workspace. Do not publish a live test without the owner's approval.
