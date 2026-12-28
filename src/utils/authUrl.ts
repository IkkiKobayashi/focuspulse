export function readAuthErrorFromUrl(search: string, hash: string): string | null {
  const searchRaw = search.startsWith('?') ? search.slice(1) : search;
  const hashRaw = hash.startsWith('#') ? hash.slice(1) : hash;
  const searchParams = new URLSearchParams(searchRaw);
  const hashParams = new URLSearchParams(hashRaw);

  const raw =
    searchParams.get('error_description') ||
    searchParams.get('error') ||
    hashParams.get('error_description') ||
    hashParams.get('error');

  if (!raw) return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function isRecoveryUrl(pathname: string, search: string, hash: string): boolean {
  if (pathname === '/reset-password') return true;
  const searchRaw = search.startsWith('?') ? search.slice(1) : search;
  const hashRaw = hash.startsWith('#') ? hash.slice(1) : hash;
  const searchParams = new URLSearchParams(searchRaw);
  const hashParams = new URLSearchParams(hashRaw);
  return searchParams.get('type') === 'recovery' || hashParams.get('type') === 'recovery';
}
