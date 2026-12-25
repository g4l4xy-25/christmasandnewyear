# Decor Adeep's Tree

A responsive Christmas wish tree built with React, Vite, TypeScript, Tailwind CSS, Framer Motion, Lucide, and Supabase.

## Run locally

1. Install Node.js 20+.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and set `VITE_SUPABASE_ANON_KEY` to the project's public anon/publishable key from Supabase **Settings → API**. The project URL is prefilled in this workspace's `.env`. Never put the PostgreSQL connection string, database password, or service-role key in the Vite app.
4. Apply both SQL files in `supabase/migrations/` in filename order in the Supabase SQL editor.
5. In Supabase Auth, enable email OTP and configure the allowed redirect URLs for your local and deployed sites.
6. Create Adeep's account through Supabase Auth. Insert that account's UUID into `public.admin_users` using the SQL comment at the end of the migration. Never put the service-role key or admin password in this frontend.
7. Run `npm run dev`; run `npm run build` for a production build.

Without Supabase environment variables, the app renders a read-only preview using sample wishes. Sign-in, wish submission, private replies, realtime updates, and dashboard data require a configured Supabase project.

## Resolution constellation

The New Year page stores each signed-in visitor's 2027 resolution in a private `resolutions` table. RLS allows only that author and the authorized admin to read the words. The public `public_resolution_stars` view exposes only generated star coordinates and visual attributes—never text, identity, record IDs, or submission timestamps. A database trigger generates and preserves each star's position and broadcasts a refresh notification. Visitors can revisit their own private resolutions; the admin can privately associate a constellation star with its resolution from the dashboard's **2027 resolutions** tab.

## Supabase connection

The hosted project URL and publishable key are configured in `.env` for local Vite development. `.env` is ignored by Git and must never contain a Supabase secret key or database password. The project currently includes the test `todos` table, the wishes/replies schema, resolution star schema, a private `adeep-private` Storage bucket, and an authenticated `health-check` Edge Function.

## Privacy design

The public tree reads from `public_wishes`, which replaces anonymous display names with `Anonymous`. Direct public access to the private `wishes` and `wish_replies` tables is denied. Row Level Security restricts wish identity and reply content to the wish author and the authorized admin; the admin allow-list is managed in the database, not in frontend code. Replies record their recipient server-side for scoped realtime notifications. Anonymous display names are kept in the private table so Adeep can identify the author.

For Vercel, add the two `VITE_SUPABASE_*` variables in project environment settings and deploy the Vite app. The Supabase anon key is designed for browser use; all private access is enforced by database grants and RLS.
