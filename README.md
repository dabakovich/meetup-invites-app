# Тусовка

A Ukrainian-language event and invitation app built with React Router Framework Mode, Better Auth and SQLite. Hosts publish gatherings with covers and invite guests to private events. Guests can search the public catalog, reserve a seat, leave a comment and return to their events through their profile.

## Run locally

Use Node.js 22.18 or later and npm. From the repository root, run:

```sh
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). Development runs the migrations on first use and seeds three upcoming cultural events once. Register your own account using **Увійти → Реєстрація**. The sample events belong to an editorial account with no login credentials.

To start with an empty catalog on a separate database, use `DATABASE_PATH=data/empty.sqlite SEED_CATALOG=0 npm run dev`. To populate a database explicitly, run `npm run seed`. Repeated seeding preserves edits, bookings and deletions. Uploaded covers, invitations, accounts and sessions survive restarts.

## Try the host and guest flows

1. Select **Створити**, register or sign in, add a future date in Kyiv time, upload a cover and save.
2. For a public event, open **Події** and search its title. For a private event, use **Скопіювати посилання-запрошення** on its detail page.
3. In another browser profile, open the invite, sign in as a different account, then select **Іду**. The browser returns to a clean event URL.
4. Visit **Профіль → Я йду** to reopen the event or cancel. The host can see the participant list, edit the event, replace its invite or confirm deletion.

## Production

Build once and set a stable origin and secret before starting. For a local production smoke test:

```sh
npm ci
npm run build
export PORT=3000
export BETTER_AUTH_URL="http://localhost:$PORT"
export BETTER_AUTH_SECRET="$(openssl rand -hex 32)"
npm start
```

Open [localhost:3000](http://localhost:3000). Keep the same secret across restarts. For a deployed instance, use the public HTTPS origin and store the secret in deployment configuration. A local `.env` file is also supported by the startup scripts.

| Setting | Purpose |
| --- | --- |
| `BETTER_AUTH_URL` | Public origin. Required for production. Development defaults to `http://localhost:5173`. |
| `BETTER_AUTH_SECRET` | Secret of at least 32 characters. Required for production. Development generates and persists a local secret in SQLite. |
| `DATABASE_PATH` | SQLite file, default `data/tusovka.sqlite`. Use a persistent local disk. |
| `DATABASE_MUST_EXIST` | Set to `1` when attaching an existing meetup database. Refuse to initialize a missing, empty or unrecognized database. |
| `TRUSTED_PROXIES` | Express proxy IP addresses or CIDRs, comma-separated. Defaults to `loopback`. |
| `PRIVACY_CONTROLLER`, `PRIVACY_CONTACT` | The data controller’s name and contact information for the registration privacy notice. Set both for a public deployment. |
| `PORT`, `HOST` | Production requires `PORT`. The host defaults to `127.0.0.1` locally and `0.0.0.0` in Docker. |
| `SEED_CATALOG` | Set to `0` to skip the optional starter catalog. Production starts without seeding. |

Run one Node instance behind a TLS-terminating reverse proxy on the same host. Preserve the public Host header and have the proxy overwrite X-Forwarded-For, X-Forwarded-Host and X-Forwarded-Proto with values derived from the connection. Omit invite URLs from access logs. HTTPS enables Secure cookies. The application uses HttpOnly session cookies, same-origin mutation checks, seven-day sessions, persistent per-client and per-email sign-in throttling, and per-account comment limits.

SQLite uses WAL, foreign keys and a busy timeout. Back up using SQLite’s online backup API or the CLI `.backup` command. Keep the database, backups and auth secret private. Uploaded JPEG, PNG and WebP images are limited to 5 MiB and 24 megapixels, decoded and re-encoded as WebP before storage. The cover endpoint applies the same visibility check as the event page.

### Deploy manually with Coolify on the VPS

Use **Public Repository** with branch `production` and the [Dockerfile build pack](https://coolify.io/docs/applications/builds/dockerfile). Coolify builds the image on the server. There is no GitHub Actions deploy job. Select **Advanced → Deployment → Auto deploy → Manual deployments only** (or turn off Auto Deploy). No webhook, registry credentials or GitHub SSH deployment secrets are needed.

These settings assume the Coolify proxy handles HTTPS. The legacy `compose.yaml` was for a separate system Caddy on the host. It binds to loopback and uses `/app/data/tusovka.sqlite` in the `meetup-invites_data` volume. **Check which database contains the live data before cutover.** If system Caddy still serves other sites on ports 80/443, plan their routing before switching proxies. Do not stop a shared proxy just for this app.

#### Check and back up the database

On the VPS, verify the file, tables, migration history and expected event count. Run as a user with access to the database and with the SQLite CLI installed. Stop the old app before the final backup. Keep the old volume until you have verified the new deployment.

```sh
db=/home/ubuntu/deployments/meetup-invites/party.sqlite
ls -ldn "$(dirname "$db")" "$db"
sqlite3 -readonly "$db" 'SELECT name FROM migrations ORDER BY name; SELECT count(*) FROM events;'
```

Expect at least `001-initial.sql` and your event count. If the file is missing, the schema differs or the data looks wrong, resolve that before deploying. The app applies pending migrations on startup. Make a private backup outside the mount and check it.

```sh
umask 077
backup="$HOME/party-$(date +%Y%m%d-%H%M%S).sqlite"
sqlite3 -readonly "$db" ".backup '$backup'" && sqlite3 -readonly "$backup" 'PRAGMA integrity_check;'
```

Expect `ok`. The image runs as `node` (normally UID/GID 1000:1000). Give that user read/write access to the database and read/write/traverse access to its directory, including existing WAL files. Keep unrelated files, backups and the old private `.env` outside the mounted directory. Avoid broad permission changes.

#### Configure the application

| Setting | Value |
| --- | --- |
| Base Directory / Dockerfile Location | `/` and `/Dockerfile` |
| Ports Exposes | Set the internal HTTP port here, for example `3001`. |
| Port Mappings | Leave empty. The Coolify proxy connects over Docker networking. |
| Domain | `https://meetups.tada.wtf` or your public hostname. Leave the domain's Port field blank to follow Ports Exposes. |
| Container naming | **Consistent name (no rolling updates)** or a unique fixed container name. Keep one instance to avoid two versions migrating or serving the same database. Expect a short interruption on redeploy. |
| Dashboard Healthcheck | Off. The Dockerfile already checks `GET /` with Node. |
| Build / Start commands | Leave empty. The Dockerfile supplies both. |

Coolify [sets PORT automatically](https://coolify.io/docs/applications/configuration/environment-variables) from the first exposed port. Remove any manual `PORT` variable in Coolify so it cannot override this setting. Both the server and Docker health check use that value. To change the port, edit **Ports Exposes**, save and redeploy. Standalone Compose users must set `PORT` in their shell or `.env`.

Under **Persistent Storage → Add → Directory Mount**, set the source directory to `/home/ubuntu/deployments/meetup-invites` and destination directory to `/app/data` with write access. Mount the directory because SQLite creates `party.sqlite-wal` and `party.sqlite-shm` beside the main file. No additional volume is needed at that destination.

For the variables below and `BETTER_AUTH_SECRET`, choose **Build time → Not available during build** and **Runtime → Available in the container** in Coolify. The Dockerfile sets `NODE_ENV=production` in the runtime image, so leave it unset in Coolify.

The build stage installs development dependencies for the React Router CLI and prunes them after compilation. If an older deployment fails with `react-router: not found`, check that the deployed Dockerfile runs `npm ci --include=dev`.

```dotenv
HOST=0.0.0.0
DATABASE_PATH=/app/data/party.sqlite
DATABASE_MUST_EXIST=1
BETTER_AUTH_URL=https://meetups.tada.wtf
```

- Set `BETTER_AUTH_SECRET` to the existing production secret (at least 32 characters). Set `PRIVACY_CONTROLLER` and `PRIVACY_CONTACT` for the registration notice.
- Set `TRUSTED_PROXIES` to the Coolify proxy IP on the application's Docker network so sign-in limits use the visitor's address. On the VPS run `docker inspect --format '{{range $name, $net := .NetworkSettings.Networks}}{{println $name $net.IPAddress}}{{end}}' coolify-proxy` and use the address on the shared network, usually `coolify`. Recheck it if the proxy is recreated. Trust only proxies that control the forwarded headers.

Push the prepared commit to the selected branch, then click **Deploy**. Confirm the port in the startup log matches **Ports Exposes**, open the public URL, verify a known event and sign in. Redeploy once and confirm the same data remains. If startup fails, check the mount, file ownership and migration history before changing the database guard.

## Verification

```sh
npm run typecheck
npm test
```

The test command builds the production bundles, then runs integration tests against temporary databases. The checks cover private event and cover access, invite redemption across sign-in, host-only management, origin validation, comments, idempotent RSVP/cancellation, image validation two separate SQLite connections racing for the final seat, and production startup behind a local reverse proxy.

## Code

- `app/routes/` contains the five screens, invite redemption, protected cover delivery and logout.
- `app/server/` handles authentication, visibility, uploads, rate limits and transactional seat allocation.
- `migrations/` contains versioned SQL. Event covers and invitation grants live in the same database as events.
- `scripts/` contains the production server and optional starter catalog.
