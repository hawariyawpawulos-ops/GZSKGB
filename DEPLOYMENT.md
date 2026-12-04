# Deploy to Neon and Render

This application is an Express server with a PostgreSQL database. The repository already includes a Render Blueprint in `render.yaml`; the Blueprint creates the web service, but it does not create a Neon project or set private credentials for you.

## 1. Create the Neon database

1. Create a project in Neon and choose a region close to the Render service.
2. In Neon, create or select the application database and copy its **pooled** connection string (the hostname usually contains `-pooler`).
3. Keep the connection string private. Use Neon's SSL-enabled connection string (`sslmode=require`); do not put a real database URL in Git or this guide.

The app creates its tables and applies the numbered SQL migrations in `migrations/` automatically when it starts. Use a dedicated production Neon database; do not point production at a development database.

## 2. Deploy the Render Blueprint

1. Sign in to Render and connect the GitHub account that can access `hawariyawpawulos-ops/GZSKGB`.
2. Choose **New > Blueprint**, select this repository and its `main` branch, then apply the Blueprint from `render.yaml`.
3. In the new web service's Environment settings, set the following values. Render marks the values with `sync: false` as private values to enter in the dashboard:
   - `DATABASE_URL`: the Neon pooled connection string.
   - `SESSION_SECRET`: a newly generated, unpredictable secret with at least 32 characters.
   - `BOOTSTRAP_ADMIN_PASSWORD`: a unique temporary password (at least 12 characters and no more than 72 UTF-8 bytes). Never use a public example password.
   - `PUBLIC_ORIGIN`: the exact deployed origin, for example `https://your-service.onrender.com`, with no trailing slash. Set this after Render assigns the service URL.
   - `ARIFPAY_API_KEY`: the correct ArifPay key for the payment environment you intend to use. Do not assume a sandbox key processes real payments.
4. Save the environment changes and deploy/redeploy. The build command is `npm ci`; the start command is `npm start`. The service requires Node.js 20 or later.
5. Check the Render deploy logs and open the service URL. The Blueprint health check requests `/`; the server only begins listening after connecting to PostgreSQL and initializing the schema.
6. Sign in with the configured bootstrap username (defaults to `admin`) and temporary password, then immediately change the password. Store credentials securely.

## Important production notes

- Never commit `.env`, Neon credentials, session secrets, or payment keys. Set production secrets in Render's environment settings. The `.env.example` file contains placeholders only.
- `DATABASE_URL` must be the Neon connection string, not a local PostgreSQL URL. Render does not provision the Neon database through this Blueprint.
- The service writes taxpayer documents, profile photos, and public-news attachments to local `uploads/` and `public-news/` directories. Render's service filesystem is not durable across deploys/restarts. This repository does not yet configure durable object storage, so arrange and test durable, access-controlled storage before relying on uploaded production documents.
- Back up the Neon database and verify a restore procedure. Database backups do not include uploaded files.
- The application currently describes its ArifPay integration as sandbox-only. Verify payment-gateway credentials and production readiness with the provider before accepting real payments.
