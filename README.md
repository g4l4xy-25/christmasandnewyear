# Decor Adeep's Tree

A responsive Christmas wish tree built with React, Vite, TypeScript, Tailwind CSS, Framer Motion, Lucide, and Supabase.

## Run locally

1. Install Node.js 20+.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and set `VITE_SUPABASE_ANON_KEY` to the project's public anon/publishable key from Supabase **Settings → API**. Auth links always redirect to the deployed site. The project URL is prefilled in this workspace's `.env`. Never put the PostgreSQL connection string, database password, or service-role key in the Vite app.
4. Apply the SQL files in `supabase/migrations/` in filename order. Apply the admin-account migration only after the Auth user exists.
5. In Supabase Auth → Sign In / Providers, enable Anonymous Sign-Ins for guests and email/password sign-in for the admin, and set the minimum password length to 8 to match the reset form. Consider enabling CAPTCHA to limit automated guest account creation. In Auth → URL Configuration, set the Site URL to `https://g4l4xy-25.github.io/christmasandnewyear/` and add it to the allowed redirect URLs for admin password recovery.
6. Create Adeep's account through Supabase Auth. The admin-account migration adds that existing account to `public.admin_users`. Never put the service-role key or admin password in this frontend.
7. Run `npm run dev`; run `npm run build` for a production build.

Without Supabase environment variables, the app renders a read-only preview using sample wishes. Guest submissions, private replies, realtime updates, and dashboard data require a configured Supabase project with Anonymous Sign-Ins enabled. Guests don't enter email or password; their private replies and resolutions remain available only in the same browser session.

## Resolution constellation

The New Year page stores each visitor's 2027 resolution in a private `resolutions` table using a guest session. RLS allows only that author and the authorized admin to read the words. The public `public_resolution_stars` view exposes only generated star coordinates and visual attributes—never text, identity, record IDs, or submission timestamps. A database trigger generates and preserves each star's position and broadcasts a refresh notification. Visitors can revisit their private resolutions in the same browser session; the admin can privately associate a constellation star with its resolution from the dashboard's **2027 resolutions** tab.

## Supabase connection

The hosted project URL and publishable key are configured in `.env` for local Vite development. `.env` is ignored by Git and must never contain a Supabase secret key or database password. The app checks its real `public_wishes` view during startup; it does not use or log demo-table data as a connectivity test. The project also includes the wishes/replies schema, resolution star schema, a private `adeep-private` Storage bucket, and an authenticated `health-check` Edge Function.

## Privacy design

The public tree reads from `public_wishes`, which replaces anonymous display names with `Anonymous`. Direct public access to the private `wishes` and `wish_replies` tables is denied. Guest submissions use anonymous Supabase Auth sessions, so Row Level Security restricts wish identity and reply content to the author in that browser session and the authorized admin; the admin allow-list is managed in the database, not in frontend code. Replies record their recipient server-side for scoped realtime notifications. Anonymous display names are kept in the private table so Adeep can identify the author.

The public views are explicit read-only projections; public roles cannot write through them. Admin inbox views use `security_invoker`, omit Auth emails, and rely on the underlying RLS policies. Trigger helpers are not exposed as callable client RPCs. Supabase may still flag the two intentional public projection views as security-definer views because they bypass table RLS to return only their approved public fields.

## GitHub Pages

The `Deploy to GitHub Pages` workflow builds the app with the repository base path and deploys it to `https://g4l4xy-25.github.io/christmasandnewyear/`. It uses the Supabase URL and publishable key supplied at build time; publishable keys are intended for browser apps, while private access remains enforced by database grants and RLS.

The app requests admin password recovery through Supabase Auth; guest wish and resolution submissions don't send sign-in links. Keep `https://g4l4xy-25.github.io/christmasandnewyear/` as the Supabase Site URL and allowed redirect URL for recovery callbacks.

For admin recovery, configure the Supabase Auth **Reset password** email template to include `{{ .Token }}`. After requesting a code at **Admin access → Forgot your password?**, select **Enter recovery code** in that same dialog. The app accepts six- or eight-digit codes and verifies them with Supabase before showing the new-password form. If verification fails, request a fresh code from the recovery dialog and use only the newest email once.
