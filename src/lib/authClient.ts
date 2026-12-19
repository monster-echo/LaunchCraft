export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  provider: 'email' | 'github';
}

export interface AuthSessionResponse {
  authenticated: boolean;
  user: AuthUser | null;
  providers: {
    emailOtp: boolean;
    github: boolean;
  };
}

export async function fetchCurrentSession(): Promise<AuthSessionResponse> {
  const resp = await fetch('/api/auth/me', { credentials: 'same-origin' });
  if (!resp.ok) {
    return {
      authenticated: false,
      user: null,
      providers: { emailOtp: true, github: false },
    };
  }
  return (await resp.json()) as AuthSessionResponse;
}

export async function sendEmailOtp(email: string): Promise<{
  ok: boolean;
  delivery?: 'resend' | 'console';
  devCode?: string;
  error?: string;
}> {
  const resp = await fetch('/api/auth/send-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ email }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    delivery?: 'resend' | 'console';
    devCode?: string;
    error?: string;
  };
  if (!resp.ok) {
    return { ok: false, error: data.error || 'Failed to send verification code.' };
  }
  return {
    ok: true,
    delivery: data.delivery,
    devCode: data.devCode,
  };
}

export async function verifyEmailOtp(
  email: string,
  code: string
): Promise<{ ok: boolean; user?: AuthUser; error?: string }> {
  const resp = await fetch('/api/auth/verify-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ email, code }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    user?: AuthUser;
    error?: string;
  };
  if (!resp.ok || !data.user) {
    return { ok: false, error: data.error || 'Invalid verification code.' };
  }
  return { ok: true, user: data.user };
}

export async function logoutSession(): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
  }).catch(() => {});
}
