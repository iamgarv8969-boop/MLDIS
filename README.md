# MLDIS — MediLab and Drug Store Information System

A React/Vite clinical operations dashboard with an Express.js API and a MySQL relational database. This version adds server-verified login, role enforcement, validation, audit logging, resource-oriented REST endpoints, and optimistic concurrency checks.

> **Demo / safety notice:** use synthetic data only. This project is not a certified medical records system and is not ready for live patient care. Read the production-hardening section before exposing it to a network.

## Schedule management

Administrators can add, edit and delete staff/doctor shift entries from **Schedules**. Edit opens a prefilled form for assignee, weekday, shift hours, location and status. Delete requires confirmation and removes the shift from the assigned user’s personal schedule. Schedule create/update/delete APIs remain restricted to Admin; non-admin accounts can only view their own assigned shifts. See `docs/SCHEDULE-MANAGEMENT.md`.

## Features

- Role-based accounts: Admin, Registration (Registration Staff), Doctor, Lab Technician, Dispensary Staff, Store Manager, Billing Clerk, and Patient.
- Registration, clinical summaries, lab/radiology/pathology orders and staged report verification.
- Prescription-linked pharmacy issuing, low-stock requisitions, central store refills, and server-side stock checks.
- OPD/IPD/Emergency invoices, server-calculated tax/discount values, discharge billing and traceable invoice duplication.
- Admin-managed accounts, staff profiles, departments, schedules, global billing configuration and audit log access.
- MySQL schema created automatically when the backend starts.

## Backend protections implemented

- Passwords hashed with bcrypt; initial administrator values come from `.env` (no built-in password).
- Signed bearer tokens backed by revocable server-side sessions and account active/inactive checks.
- Server-side role and field-level permissions, plus role-specific lab/pharmacy/store workflow transitions.
- Zod request validation, Helmet security headers, a JSON request-size limit, and login rate limiting.
- `audit_logs` records for state and security events.
- Resource-oriented APIs for patients, doctors, staff, departments, tests, lab orders, prescriptions, inventories, requisitions, schedules and bills.
- Mutations require `If-Match` with the state version returned by a GET request. MySQL transaction/version locking rejects stale writes with `409 STATE_VERSION_CONFLICT` instead of silently overwriting newer data.
- Prescription issuance checks and decrements dispensary stock, requisition fulfilment transfers central-store stock, and discharge billing totals are calculated on the server. Snapshot writes also validate these stock deltas, reject invalid transitions, and create a discharge bill when the browser omits it.
- Validation tests cover role filters, field permissions, identifier/schema validation, stock-transfer invariants, and server-calculated discharge billing.

The Patient portal can read the shared test catalogue but receives only the linked patient row, that patient’s lab reports, invoices and receipts. Patient payments are checked against bill ownership on the server. The current React UI still syncs its workspace through `PUT /api/state` to avoid rewriting every screen. Entity REST endpoints are also available for integrations. Snapshot writes use a state-version lock and rebuild related relational rows inside a MySQL transaction, while REST writes enforce resource-level permissions and validation. This is a safer demo design, but it is not an optimized row-level persistence architecture for a busy hospital; move the UI to row-level operations and add full integration/load tests before live use.

## Run in WSL (Ubuntu)

### 1. Install MySQL

```bash
sudo apt update
sudo apt install -y mysql-server unzip curl
sudo service mysql start
sudo mysql
```

At the MySQL prompt, create a database and local app user. Replace the example password with a strong password of your own:

```sql
CREATE DATABASE IF NOT EXISTS mldis CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'mldis_user'@'127.0.0.1' IDENTIFIED BY 'change-this-password';
GRANT ALL PRIVILEGES ON mldis.* TO 'mldis_user'@'127.0.0.1';
FLUSH PRIVILEGES;
EXIT;
```

If you already created the database user with another password, use `ALTER USER 'mldis_user'@'127.0.0.1' IDENTIFIED BY 'your-password';` and update `.env` to match.

### 2. Extract the project

Download the latest MLDIS requirements ZIP to the Windows Downloads folder. From Ubuntu/WSL:

```bash
WINUSER=$(cmd.exe /c 'echo %USERNAME%' | tr -d '\r')
mkdir -p ~/projects
unzip -o "/mnt/c/Users/$WINUSER/Downloads/mldis-requirements.zip" -d ~/projects
cd ~/projects/mldis-mysql
```

### 3. Configure secrets

```bash
cp .env.example .env
nano .env
```

Set `DB_PASSWORD` to the MySQL password you chose, and replace the authentication placeholders. Generate a random JWT secret in a separate terminal with:

```bash
openssl rand -hex 32
```

Paste that output into `JWT_SECRET`. Set `ADMIN_EMAIL` to the administrator email you will type at sign-in and `ADMIN_PASSWORD` to a unique password of at least 12 characters. The login screen starts with a blank email field so it does not silently use an address that differs from your `.env`. Keep `.env` private; it should not be committed or shared. The first server start creates an administrator if the database has no Admin account. It seeds synthetic demo records only if the database has no saved application state.

### 4. Install dependencies and run

Node.js 18 or newer is required (Node.js 22 is recommended).

```bash
node -v
npm install
npm test
npm run dev
```

### Login troubleshooting / administrator recovery

The first administrator credentials are **exactly** the `ADMIN_EMAIL` and `ADMIN_PASSWORD` values in your `.env` file. The `.env.example` placeholders are not valid credentials. If the database already has an administrator but you no longer know the password, stop `npm run dev`, update `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`, then run this recovery command from the project root:

```bash
npm run admin:reset
npm run dev
```

The recovery script creates the configured administrator if none exists, or resets the password for that same existing administrator and revokes its sessions. It refuses to turn a non-admin account into an administrator. Use a unique password of at least 12 characters and a random `JWT_SECRET` generated with `openssl rand -hex 32`.

If sign-in says the API cannot be reached, check the backend terminal: the server must report that it connected to MySQL and is listening on port 8787. Confirm with:

```bash
curl http://localhost:8787/api/health
```

Open the Windows browser:

- Dashboard: <http://localhost:5173>
- API health check: <http://localhost:8787/api/health>

The health endpoint should return HTTP 200 with `"storage":"MySQL"` and `"status":"connected"`. Keep the terminal running. A successful health response confirms connectivity only; it does not prove every business workflow is correct.


## Frontend troubleshooting and resilience

The React frontend now normalizes API state before rendering, uses local calendar dates rather than UTC-derived date strings, includes a Retry connection action when the authenticated workspace fails to load, and provides a visible error boundary for unexpected rendering failures. If a rendering error repeats, open the browser Developer Tools Console and copy the first red error message; the boundary is a recovery aid, not a substitute for diagnosing that error.

## Authentication

`POST /api/auth/login` accepts `{ "email": "...", "password": "..." }` and returns a bearer token. Use the account credentials defined in `.env` for first sign-in. Tokens are held in browser session storage by the current UI. Admin can create subsequent login accounts from **Administration → Create login**.

All routes below except `GET /api/health` and `POST /api/auth/login` require:

```http
Authorization: Bearer <access-token>
```

### Auth endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/auth/login` | Sign in (rate limited) |
| `GET` | `/api/auth/me` | Verify current session and role |
| `POST` | `/api/auth/logout` | Revoke the current session |
| `POST` | `/api/auth/change-password` | Change own password; revokes existing sessions |

`POST /api/auth/change-password` body: `{ "currentPassword": "...", "newPassword": "at-least-8-characters" }`.

### Resource API

Each collection supports `GET /api/v1/:resource`; permitted roles can use `POST`. Record endpoints are `GET /api/v1/:resource/:id`, permitted roles can use `PATCH`, and the limited admin deletions use `DELETE`.

Common resource names: `patients`, `doctors`, `staff`, `departments`, `tests`, `labOrders`, `prescriptions`, `inventory`, `storeInventory`, `requisitions`, `bills`, `paymentReceipts`, and `schedules`. Patient role responses are scoped to the single `patient_id` linked to that account. Collection GETs accept `q`, `page`, and `limit`. Reads return an `ETag` and `X-State-Version` header. Every mutation must pass that version as `If-Match`, for example `If-Match: "12"`; if another write occurred, the server returns `409` and the caller should reload and review the latest data before retrying.

Examples:

```bash
# Health check
curl http://localhost:8787/api/health

# Sign in (replace email/password with values from .env)
curl -s -X POST http://localhost:8787/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@medilab.local","password":"REPLACE_WITH_YOUR_ADMIN_PASSWORD"}'

# Once you have copied the returned token into TOKEN:
curl -s http://localhost:8787/api/v1/patients \
  -H "Authorization: Bearer $TOKEN"

# Create a patient: first read X-State-Version, replace 12 with that version.
curl -X POST http://localhost:8787/api/v1/patients \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -H 'If-Match: "12"' \
  -d '{"name":"Demo Patient","age":30,"sex":"Other","phone":"0000000000","department":"General Medicine","doctorId":"DOC-001","visitType":"OPD","registered":"2026-10-29","status":"Registered","summary":"Demo only","allergies":"Not recorded"}'
```

### Admin endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/v1/users` | List accounts (never returns password hashes) |
| `POST` | `/api/v1/users` | Create account and linked staff profile; min 8-character password (blank generates a temporary password) |
| `PATCH` | `/api/v1/users/:id` | Change name, email, contact number or active status |
| `POST` | `/api/v1/users/:id/reset-password` | Reset password and revoke that account's sessions |
| `GET` | `/api/v1/audit-logs?page=1&limit=25` | Paginated audit trail |
| `GET/PATCH` | `/api/v1/config` | Read/update global billing configuration (PATCH Admin only) |
| `POST` | `/api/v1/bills/:id/duplicate` | Create a traceable duplicate invoice (Admin/Billing Clerk) |
| `GET/PUT` | `/api/state` | Existing dashboard snapshot sync (PUT requires `If-Match`) |
| `POST` | `/api/reset` | Admin-only destructive reset of application records (preserves accounts/audit history) |

User creation body: `{ "name":"Staff Name", "email":"staff@example.test", "password":"Admin@1234", "role":"Registration", "department":"Front desk", "contactNo":"9000000000" }`. The server creates a linked `staff` record unless `staffId` is supplied. For `role: "Patient"`, provide `patientId`; the account receives only that patient record, associated reports, bills and receipts. Staff-account validation is documented in `docs/Requirements-Mapping.md`. Bootstrap Admin credentials still require a unique password of at least 12 characters. Keep credentials out of source control.

## Database tables

The schema in `database/schema.sql` contains clinical/operations tables (`departments`, `doctors`, `staff`, `tests`, `patients`, `medicines`, `dispensary_stock`, `central_store_stock`, `lab_orders`, `prescriptions`, `requisitions`, `bills`, `bill_items`, `schedules`, `activity`, `system_config`, `system_meta`) plus `user_accounts`, `auth_sessions`, and `audit_logs`. Foreign keys enforce core record relationships.

## Troubleshooting

- `ER_ACCESS_DENIED_ERROR`: confirm `DB_USER`/`DB_PASSWORD` in `.env` match MySQL.
- `ECONNREFUSED 127.0.0.1:3306`: run `sudo service mysql start`.
- Backend startup complains about `JWT_SECRET` or `ADMIN_PASSWORD`: replace the placeholders in `.env`.
- `INVALID_CREDENTIALS`: enter the exact `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`; if needed, stop the server and run `npm run admin:reset`.
- `Cannot reach the MLDIS API`: start MySQL, then run `npm run dev` from the project root and inspect the backend terminal for startup errors.
- `If-Match required`: retrieve the current version from a GET response's `X-State-Version` header.
- `409 STATE_VERSION_CONFLICT`: reload the affected data and re-apply the intended change rather than automatically overwriting someone else's write.
- `npm` cannot find scripts: verify `pwd` is `~/projects/mldis-mysql` and `package.json` exists.

## Deploy online (Railway: one app service + one MySQL service)

The app can be deployed as one Node service: Vite builds the React frontend into `dist/`, and Express serves those files in production alongside the `/api` routes. The browser and API therefore share one public URL. Railway's MySQL service supplies the database; keep it private to the Railway project.

### 1. Put the project on GitHub

1. Extract the ZIP and open a terminal in the `mldis-mysql` project folder.
2. Initialize Git and push the project to a new **private** GitHub repository. Do not upload `.env`, passwords, or real patient data.

```bash
git init -b main
git add .
git commit -m "Prepare MLDIS for deployment"
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
git push -u origin main
```

If Git asks for a name/email, configure `git config --global user.name` and `git config --global user.email` first. Create the empty GitHub repository in the browser before running `git remote add`.

### 2. Create the MySQL service

1. Sign in to Railway and create a new project.
2. Choose **New → Database → MySQL** and wait until the database deployment is healthy.
3. Keep MySQL private; the app service in the same Railway project can use Railway's private service variables. Do not enable public TCP access unless you specifically need an external database client.

Railway provides `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, and `MYSQLDATABASE` for its MySQL service.

### 3. Deploy the Node app

1. In the same Railway project choose **New → GitHub Repo** and select your MLDIS repository.
2. Set the app service build command to:

```bash
npm install && npm run build
```

3. Set the start command to:

```bash
npm start
```

4. In the app service's **Variables** tab, add the following variables. In the reference values below, `MySQL` must match the exact name of your Railway MySQL service. If you named it differently, update the prefix in each reference.

```dotenv
NODE_ENV=production
PORT=8080
DB_HOST=${{MySQL.MYSQLHOST}}
DB_PORT=${{MySQL.MYSQLPORT}}
DB_NAME=${{MySQL.MYSQLDATABASE}}
DB_USER=${{MySQL.MYSQLUSER}}
DB_PASSWORD=${{MySQL.MYSQLPASSWORD}}
DB_POOL_SIZE=10
JWT_SECRET=PASTE_A_RANDOM_SECRET_HERE
SESSION_TTL_HOURS=8
ADMIN_EMAIL=your-admin-email@example.com
ADMIN_NAME=MLDIS Administrator
ADMIN_PASSWORD=USE_A_UNIQUE_PASSWORD_OF_AT_LEAST_12_CHARACTERS
```

Generate `JWT_SECRET` locally with `openssl rand -hex 32`. Set a unique, strong `ADMIN_PASSWORD`. Do not use the example placeholders, commit these secrets to Git, or send them in chat. The first successful server start creates the configured administrator if no Admin account exists.

5. Deploy the app service. In its **Networking** settings, generate a public domain and set the target port to `8080` (the value configured in `PORT`). Set the service health-check path to `/api/health` if the dashboard offers the option.
6. Wait for deployment to finish. Open the generated `https://...up.railway.app` URL. The app and API are served from that same HTTPS domain.

### 4. Verify deployment

Open `https://YOUR-APP-DOMAIN/api/health`. A successful response should include `"ok":true`, `"storage":"MySQL"`, and `"status":"connected"`. Then open the base app URL, choose the correct role portal, and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` configured on the app service. Create other staff/patient accounts from the Admin dashboard.

If deployment fails, inspect the app service's deploy logs. Common causes are incorrect MySQL service-reference names, missing secrets, the wrong public target port, or the MySQL service not yet being healthy. Never use the local WSL `.env` file as the deployed database credentials unless you intentionally configured that same remote database.

### Hosting caveat

Railway plans, usage charges, regions and service limits can change; check current pricing before deploying. This setup is suitable for a class/demo deployment with synthetic records, not live clinical operations. It does not turn the app into a certified or production-hardened health-record platform. Backups/restore drills, legal/privacy review, monitoring, security assessment and thorough concurrency/load tests are still required before any real patient data is considered.

## Production-hardening still required

This implementation is a stronger educational/demo backend, not a fully production-ready clinical platform. Before live use, have it reviewed and tested for the applicable healthcare/privacy laws; deploy behind HTTPS and a properly configured reverse proxy; tighten database network permissions; add backup/restore drills, monitoring and alerting; assess encryption-at-rest and secret management; add exhaustive integration/load/security tests; and replace full-state snapshot writes with row-level SQL transactions/repository functions to improve throughput and multi-user behavior. The current browser session token mechanism should also be reviewed for the intended threat model, including XSS protections and secure deployment headers. Do not store real patient data in this demo.


## Supplied case-study requirements

The supplied use-case list, data dictionary, 15 staff-account validation test cases and structured chart are mapped in [`docs/Requirements-Mapping.md`](docs/Requirements-Mapping.md). The structured-chart hierarchy is also provided as Mermaid source in [`docs/structured-chart.mmd`](docs/structured-chart.mmd). The original uploaded template is retained under `docs/Template_Structured_Chart.pdf`.

## Separate role sign-in portals and dashboards

The login page first asks the user to choose one of eight workspaces: Administrator, Registration Staff, Doctor, Lab Technician, Dispensary Staff, Store Manager, Billing Clerk, or Patient. Each choice opens a role-labelled sign-in screen. The selected role is sent to the API as `expectedRole`; the server rejects valid credentials when the account is not assigned to that workspace. Users can also open a role sign-in directly with `?portal=admin`, `?portal=registration`, `?portal=doctor`, `?portal=lab-technician`, `?portal=dispensary`, `?portal=store`, `?portal=billing`, or `?portal=patient`.

The dashboard greeting is personalized to the signed-in account, and dashboard metrics and work queues are selected by role. Doctor accounts must be linked to a Doctor profile when created in Administration. The linked Doctor ID scopes the doctor's patient cases, lab orders and prescriptions. Lab Technician worklists show unassigned orders plus orders assigned to that technician's linked staff profile. Patient portals remain scoped to the linked Patient ID.

### Opening an individual role portal

Open the common application URL with the role query parameter to go straight to a role-specific sign-in page:

| Workspace | URL |
|---|---|
| Administrator | `http://localhost:5173/?portal=admin` |
| Registration Staff | `http://localhost:5173/?portal=registration` |
| Doctor | `http://localhost:5173/?portal=doctor` |
| Lab Technician | `http://localhost:5173/?portal=lab-technician` |
| Dispensary Staff | `http://localhost:5173/?portal=dispensary` |
| Store Manager | `http://localhost:5173/?portal=store` |
| Billing Clerk | `http://localhost:5173/?portal=billing` |
| Patient | `http://localhost:5173/?portal=patient` |

Each role portal uses the same authentication service and MySQL accounts, but the server checks that the signed-in account has the role selected on the portal. An Admin creates and activates staff/patient accounts from Administration. A Doctor account must be linked to a Doctor profile; a Patient account must be linked to one Patient ID. The signed-in user's display name appears on the dashboard, while the workspace cards and worklist are based on that account's role and permitted records. Doctor, Lab Technician and Patient records are scoped to their linked profile.


## Deploy the combined app to Railway (React + Express + MySQL)

This project can run as one public web service: Vite builds the React app into `dist/`, and Express serves `dist/` plus the `/api/*` routes from the same origin. A separate Railway MySQL service stores application data. The Express server listens on Railway's injected `PORT` and binds to `0.0.0.0`.

### 1. Push the project to a private GitHub repository

Create a **private, empty** repository on GitHub (do not initialize it with a README). Extract the project, then from the project root run:

```bash
sudo apt update && sudo apt install -y git
git init -b main
git add .
git status --short
# Confirm .env is NOT listed. The repository .gitignore excludes it.
git commit -m "Prepare MLDIS for Railway deployment"
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/YOUR_REPOSITORY.git
git push -u origin main
```

Replace the GitHub username and repository. Never commit `.env`, credentials, patient data or database exports.

### 2. Create the MySQL service

In Railway, create a project and choose **New → Database → MySQL**. Keep the database private; the application connects over Railway's private network. The MySQL service exposes `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, and `MYSQLDATABASE`.

### 3. Deploy the web service

In the same Railway project choose **New → GitHub Repo**, connect your GitHub account, and select the repository. In the web service settings use:

- Root directory: `/` (the repository root contains `package.json`)
- Build command: `npm run build`
- Start command: `npm start`
- Healthcheck path: `/api/health` (optional but recommended)

Do not set a fixed `PORT`; Railway injects it. The app listens on `process.env.PORT` and `0.0.0.0`.

### 4. Add web-service variables

In the web service's **Variables** tab add these variables. If your MySQL service has a different name than `MySQL`, replace `MySQL` in each reference with the exact Railway service name.

```dotenv
NODE_ENV=production
DB_HOST=${{MySQL.MYSQLHOST}}
DB_PORT=${{MySQL.MYSQLPORT}}
DB_NAME=${{MySQL.MYSQLDATABASE}}
DB_USER=${{MySQL.MYSQLUSER}}
DB_PASSWORD=${{MySQL.MYSQLPASSWORD}}
DB_POOL_SIZE=10
JWT_SECRET=REPLACE_WITH_RANDOM_SECRET
SESSION_TTL_HOURS=8
ADMIN_EMAIL=your-admin-email@example.com
ADMIN_NAME=MLDIS Administrator
ADMIN_PASSWORD=REPLACE_WITH_UNIQUE_PASSWORD_AT_LEAST_12_CHARS
```

Generate a secret locally with `openssl rand -hex 32`. Set `ADMIN_PASSWORD` to a unique password of at least 12 characters. Do not paste real passwords into GitHub or this README. Do not set `DB_HOST=127.0.0.1` in Railway; that would point to the web container, not the MySQL service.

Railway variable references inject the MySQL service values at runtime. Review and apply the staged variable changes, then redeploy. The API creates the required tables and seeds synthetic demo records only when the database has no saved application state.

### 5. Generate the public domain

After the web service deploys successfully, open its **Settings → Networking → Public Networking → Generate Domain**. Railway will assign an HTTPS `*.up.railway.app` address. The generated domain is the single entry point for the frontend and API. The MySQL service should remain private.

### 6. Verify

Open `https://YOUR-RAILWAY-DOMAIN/api/health`. A successful response should have HTTP 200 and include `"storage":"MySQL"` and `"status":"connected"`. Then open the base domain and test the role login portals, account creation, and sample workflows using synthetic data. Check Railway deployment logs if the health endpoint fails.

### Notes

- Railway billing/usage charges may apply; review the current Railway pricing before deploying.
- Keep production and development databases separate. Back up the database before schema or app changes.
- This is an educational demo, not a certified clinical application. Do not enter real patient data. Complete security, privacy, backup/restore, integration and load testing before any real clinical use.


## Dashboards mapped to the structured chart

The role dashboards use the six processes from the supplied `0.0 MediLab & Drug Store System` chart: User Management, Patient Management, Lab Booking, Report Generation, Order Medicine, and Billing & Payment. Each role sees the process cards relevant to its workspace. See [`docs/STRUCTURED-CHART-DASHBOARDS.md`](docs/STRUCTURED-CHART-DASHBOARDS.md) for process-to-role traceability.

## Patient Registry visibility

The Patient Registry page and navigation item are restricted to the **Admin** and **Registration** roles. Other roles are redirected to their dashboard if a registry navigation attempt is made, and the API collection endpoint `GET /api/v1/patients` returns `403 PATIENT_REGISTRY_FORBIDDEN` for other roles. Role-scoped clinical, laboratory, pharmacy, billing, and patient-portal workflows retain only the patient information needed for their linked tasks; this does not expose the Patient Registry.


### Billing access by role

Billing & Invoices is available only to Admin, Billing Clerk, and Patient accounts. Dispensary Staff can manage prescriptions, dispensary stock, and replenishment requests, but cannot view invoices or payment receipts, open the billing workspace, create invoices, or record bill payments. The API enforces the same restrictions as the dashboard.

## Secure login account form validation

The Create Secure Login Account form validates required fields in the browser and repeats validation in the Express API. Contact numbers must contain exactly 10 digits; country prefixes such as `+91`, spaces, hyphens and letters are rejected. See [`docs/ACCOUNT-VALIDATION.md`](docs/ACCOUNT-VALIDATION.md) for the full valid/invalid field rules and tests.

Run the focused shared validation tests with `node --test test/account-validation.test.js` or install project dependencies and run the full suite with `npm test`.

Schedule access is Admin-only for the full roster. Non-admin users see only their own assigned shifts on their dashboard; see `docs/SCHEDULE-ACCESS.md`.

## Header search

The top-bar search searches across records available to the signed-in role and displays a selectable results list. See `docs/HEADER-SEARCH.md` for searchable record types and keyboard controls. Search uses only role-scoped application state and does not grant additional permissions.
