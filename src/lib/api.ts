import { formatClock } from '../utils/time';
import { supabase } from './supabase';

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);

  if (supabase) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.access_token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${session.access_token}`);
    }
  }

  if (input === '/api/auth/me' && !headers.has('X-Pace-Start-Label')) {
    headers.set('X-Pace-Start-Label', formatClock(new Date()));
  }

  return fetch(input, { ...init, headers });
}
