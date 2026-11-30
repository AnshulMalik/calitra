// Dev helper: prints a one-time sign-in link for a seeded user, so you can
// sign in without opening the local mail inbox (http://127.0.0.1:54324).
// Usage: npm run login-link -- m.suzuki@mse.hokuto-u.ac.jp [/q/<token>]
import { config } from 'dotenv';
import { createClient } from '@supabase/supabase-js';

config({ path: ['.env.local', '.env'] });
const [email, next = '/'] = process.argv.slice(2);
if (!email) { console.error('Usage: npm run login-link -- <email> [next-path]'); process.exit(1); }

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
if (error) { console.error(error.message); process.exit(1); }
const base = process.env.APP_URL ?? 'http://localhost:3000';
const u = new URL('/auth/confirm', base);
u.searchParams.set('next', next);
u.searchParams.set('token_hash', data.properties.hashed_token);
u.searchParams.set('type', 'magiclink');
console.log(u.toString());
