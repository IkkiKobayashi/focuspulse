import { describe, expect, it } from 'vitest';
import { isRecoveryUrl, readAuthErrorFromUrl } from '../src/utils/authUrl.js';

describe('authUrl helpers', () => {
  it('reads expired reset link error_description from hash', () => {
    expect(
      readAuthErrorFromUrl(
        '',
        '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
      )
    ).toBe('Email link is invalid or has expired');
  });

  it('reads OAuth error_description from search params', () => {
    expect(
      readAuthErrorFromUrl('?error=access_denied&error_description=User+cancelled', '')
    ).toBe('User cancelled');
  });

  it('falls back to error code when error_description is missing', () => {
    expect(readAuthErrorFromUrl('', '#error=server_error')).toBe('server_error');
  });

  it('returns null when URL has no auth errors', () => {
    expect(readAuthErrorFromUrl('', '')).toBeNull();
    expect(readAuthErrorFromUrl('?code=abc123', '#access_token=tok&type=recovery')).toBeNull();
  });

  it('detects recovery URLs by pathname, search, or hash', () => {
    expect(isRecoveryUrl('/reset-password', '', '')).toBe(true);
    expect(isRecoveryUrl('/', '', '#access_token=abc&type=recovery')).toBe(true);
    expect(isRecoveryUrl('/', '?type=recovery', '')).toBe(true);
    expect(isRecoveryUrl('/login', '', '')).toBe(false);
    expect(isRecoveryUrl('/', '?code=abc', '#access_token=abc&type=signup')).toBe(false);
  });
});
