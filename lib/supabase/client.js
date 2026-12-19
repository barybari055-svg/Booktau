import { createBrowserClient } from '@supabase/ssr';

// Placeholders let `next build` succeed in CI before env vars are injected.
// Real values are inlined at build time when NEXT_PUBLIC_* vars are set.
const PLACEHOLDER_URL = 'https://placeholder.supabase.co';
const PLACEHOLDER_KEY = 'placeholder-anon-key';

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || PLACEHOLDER_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || PLACEHOLDER_KEY;
  return createBrowserClient(url, key);
}

export function isSupabaseConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_URL !== PLACEHOLDER_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY !== PLACEHOLDER_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_URL !== 'https://your-project.supabase.co' &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY !== 'your-anon-key',
  );
}

// New registrations and bookings require an operator notice. Existing owners
// still need access to manage appointments during a configuration change.
export function publicIntakeReady() {
  return (
    isSupabaseConfigured() &&
    Boolean(
      process.env.NEXT_PUBLIC_OPERATOR_NAME?.trim() &&
      process.env.NEXT_PUBLIC_PRIVACY_EMAIL?.includes('@') &&
      process.env.NEXT_PUBLIC_STORAGE_NOTICE?.trim() &&
      process.env.NEXT_PUBLIC_RETENTION_NOTICE?.trim(),
    )
  );
}
