import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseConfig {
  url: string;
  publishableKey: string;
}

export interface VerifiedSupabaseIdentity {
  userId: string;
  email?: string;
  displayName: string;
}

let cachedVerifyKey = '';
let cachedVerifyClient: SupabaseClient | null = null;

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

function getVerifyClient(config: SupabaseConfig): SupabaseClient {
  const cacheKey = `${config.url}|${config.publishableKey}`;
  if (cachedVerifyClient && cachedVerifyKey === cacheKey) {
    return cachedVerifyClient;
  }
  cachedVerifyClient = createClient(config.url, config.publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  cachedVerifyKey = cacheKey;
  return cachedVerifyClient;
}

export function createUserSupabaseClient(accessToken: string): SupabaseClient {
  const config = getSupabaseConfig();
  if (!config) {
    throw new Error('Supabase is not configured.');
  }
  return createClient(config.url, config.publishableKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function deriveInitialDisplayName(claims: Record<string, unknown>): string {
  // Used solely to seed profiles.username on first sign-in — never for authorization.
  const meta =
    claims.user_metadata && typeof claims.user_metadata === 'object'
      ? (claims.user_metadata as Record<string, unknown>)
      : null;

  const candidates = [
    meta?.username,
    meta?.full_name,
    meta?.name,
    meta?.given_name,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const trimmed = candidate.trim();
      if (trimmed.length >= 2) return trimmed.slice(0, 40);
    }
  }

  const email = typeof claims.email === 'string' ? claims.email.trim() : '';
  const localPart = email.split('@')[0]?.trim() ?? '';
  if (localPart.length >= 2) return localPart.slice(0, 40);

  return 'Friend';
}

export async function verifySupabaseToken(
  token: string
): Promise<VerifiedSupabaseIdentity | null> {
  const config = getSupabaseConfig();
  if (!config || !token) return null;

  try {
    const client = getVerifyClient(config);
    const { data, error } = await client.auth.getClaims(token);
    if (error || !data?.claims) return null;

    const claims = data.claims as unknown as Record<string, unknown>;
    const sub = claims.sub;
    const role = claims.role;
    if (typeof sub !== 'string' || sub.length === 0) return null;
    if (role === 'anon') return null;

    return {
      userId: sub,
      email: typeof claims.email === 'string' ? claims.email : undefined,
      displayName: deriveInitialDisplayName(claims),
    };
  } catch {
    return null;
  }
}
