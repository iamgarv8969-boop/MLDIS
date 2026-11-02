# Deploy MLDIS on Render (React + Express + MySQL)

This project serves the Vite-built React frontend and Express API from one Render Web Service. MySQL runs as a separate private Docker service using Render's official `render-examples/mysql` template.

## Important cost and persistence notes

- Render's MySQL template is a self-managed MySQL service, not Render Managed Postgres.
- MySQL must have a persistent disk at `/var/lib/mysql`. Render documents persistent disks as available on paid services; the database service therefore is not a fully free deployment.
- Keep MySQL private. Do not generate a public database URL or expose port 3306 to the internet.
- Render's free web services spin down after 15 minutes without traffic; the first request after sleep can be delayed.
- Back up a custom MySQL database with `mysqldump`. Do not use a Render disk snapshot as a MySQL database restore procedure.

## A. Push this project to GitHub

1. Create a **private, empty** GitHub repository, e.g. `MLDIS`.
2. From this project root, run:

```bash
git init -b main
git add .
git status --short
git commit -m "Prepare MLDIS for Render"
git remote add origin https://github.com/YOUR_USERNAME/MLDIS.git
git push -u origin main
```

3. Confirm `.env` is not tracked. The project's `.gitignore` excludes `.env`.

## B. Create the MySQL service on Render

1. In GitHub, open https://github.com/render-examples/mysql and choose **Use this template** (or fork it). Create a separate repository, e.g. `mldis-mysql-db`.
2. In Render, choose **New + → Private Service** and connect the `mldis-mysql-db` repository.
3. Choose the same Render region that you will use for the MLDIS web service.
4. Set **Language/Runtime: Docker** and use the repository's root Dockerfile.
5. Add these environment variables to the MySQL service:

```text
MYSQL_DATABASE = mldis
MYSQL_USER = mldis_user
MYSQL_PASSWORD = <a strong, unique database-user password>
MYSQL_ROOT_PASSWORD = <a different strong root password>
```

6. Under **Advanced → Disk**, add a persistent disk:
   - Mount path: `/var/lib/mysql`
   - Size: `10 GB` (or a larger size if required; Render does not allow reducing it later)
7. Save/create the private service and wait until its deploy is live.
8. Copy the private network hostname shown by Render. It should be a hostname such as `mysql-foo`; the full private address is typically shown with `:3306`. Use only the hostname in `DB_HOST`, and `3306` in `DB_PORT`.

Do not expose MySQL publicly. The web service and MySQL private service must be in the same Render workspace and region for private-network communication.

## C. Create the MLDIS Web Service

1. In the same Render workspace, choose **New + → Web Service**.
2. Connect the private GitHub repository containing MLDIS.
3. Configure:
   - Name: `mldis`
   - Branch: `main`
   - Runtime: `Node`
   - Root directory: leave blank (the repository root contains `package.json`)
   - Build command: `npm install --include=dev && npm run build`
   - Start command: `npm start`
   - Health check path: `/api/health`
4. Select a plan. A free web service sleeps after 15 minutes of inactivity; choose a paid plan if you need it continuously available.
5. Use the same region as the MySQL private service.

The `.node-version` file pins Node.js `24.22.1` for the Render build.

## D. Set MLDIS Web Service variables

In the MLDIS Web Service → **Environment**, add:

```text
NODE_ENV = production
DB_HOST = <private MySQL hostname copied from Render, without :3306>
DB_PORT = 3306
DB_NAME = mldis
DB_USER = mldis_user
DB_PASSWORD = <same value as MYSQL_PASSWORD on the MySQL service>
DB_POOL_SIZE = 10
JWT_SECRET = <random secret, at least 32 characters>
SESSION_TTL_HOURS = 8
ADMIN_EMAIL = <your administrator email>
ADMIN_NAME = MLDIS Administrator
ADMIN_PASSWORD = <unique password, at least 12 characters>
```

Generate secrets locally in WSL:

```bash
openssl rand -hex 32   # use for JWT_SECRET
openssl rand -hex 24   # can be used for MYSQL_PASSWORD
openssl rand -hex 24   # can be used for MYSQL_ROOT_PASSWORD
```

Use the generated database-user password consistently in `MYSQL_PASSWORD` and `DB_PASSWORD`. Keep the root password separate. Do not commit secrets to GitHub or put them in source files. Do not manually set `PORT`; Render supplies it. The application listens on `process.env.PORT` and binds to `0.0.0.0`.

## E. Deploy and verify

1. Apply the environment variables. Render will deploy/redeploy the web service.
2. Open the MLDIS service logs. The app should report that it connected to MySQL and is listening.
3. Open `https://YOUR-RENDER-SERVICE.onrender.com/api/health`. It should return HTTP 200 and include `"storage":"MySQL"` and `"status":"connected"`.
4. Open `https://YOUR-RENDER-SERVICE.onrender.com/` and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
5. Create the remaining role accounts from **Administration → Create Login**. Link Doctor accounts to Doctor profiles and Patient accounts to Patient IDs.
6. Test one harmless demo workflow, reload the page, and confirm the record persists. Use synthetic data only.

## Troubleshooting

- `ECONNREFUSED` / `ETIMEDOUT`: check the MySQL service is live, the two services share a region, and `DB_HOST` is the private hostname (not `127.0.0.1`, not a URL, and not a public URL).
- `ER_ACCESS_DENIED_ERROR`: ensure `DB_USER` and `DB_PASSWORD` exactly match `MYSQL_USER` and `MYSQL_PASSWORD` on the MySQL service.
- `Unknown database`: ensure `MYSQL_DATABASE` and `DB_NAME` both equal `mldis`; check MySQL startup logs.
- `Vite: command not found`: verify the build command is exactly `npm install --include=dev && npm run build`.
- `Not found` at `/`: confirm build completed and `dist/index.html` was generated.
- Login fails: verify `ADMIN_EMAIL`/`ADMIN_PASSWORD` in the web service variables and review the app logs. The server bootstraps the configured admin account when it starts if no admin account exists.

## Backups

Use `mysqldump` to create regular logical backups and test restoration. Render explicitly advises against restoring a custom MySQL database by restoring a disk snapshot, because this can corrupt or lose database data.

## Official references

- Render MySQL deployment: https://render.com/docs/deploy-mysql
- Render web services: https://render.com/docs/web-services
- Render persistent disks: https://render.com/docs/disks
- Render Node.js version: https://render.com/docs/node-version
- Render MySQL template: https://github.com/render-examples/mysql
