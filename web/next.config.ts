import type { NextConfig } from 'next';

const rawUrl = (
  process.env.NEXT_PUBLIC_SUPABASE_URL ??
  process.env.NEXT_SUPABASE_URL ??
  ''
)
  .trim()
  .replace(/^["']|["']$/g, '');

const rawKey = (
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  process.env.NEXT_SUPABASE_ANON_KEY ??
  ''
)
  .trim()
  .replace(/^["']|["']$/g, '');

const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
// Never bundle a Supabase secret/service key into client-side JavaScript.
const safeAnonKey = rawKey.startsWith('sb_secret_') ? '' : rawKey;

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  env: {
    NEXT_PUBLIC_SUPABASE_URL: safeUrl,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: safeAnonKey,
  },
};

export default nextConfig;
