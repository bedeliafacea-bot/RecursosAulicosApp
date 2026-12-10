import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { cookies } from 'next/headers';

const TOKEN_COOKIE = 'uap_microsoft_excel_session';
const STATE_COOKIE = 'uap_microsoft_oauth_state';
const SCOPES = 'openid profile offline_access User.Read Files.ReadWrite.All';

interface MicrosoftTokenSet {
  refresh_token: string;
}

function config() {
  const tenant = process.env.MICROSOFT_TENANT_ID || 'organizations';
  const clientId = process.env.MICROSOFT_CLIENT_ID;
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET;
  const redirectUri = process.env.MICROSOFT_REDIRECT_URI;
  const encryptionKey = process.env.MICROSOFT_TOKEN_ENCRYPTION_KEY;
  if (!clientId || !clientSecret || !redirectUri || !encryptionKey) {
    throw new Error('Falta configurar la integración Microsoft en las variables de entorno.');
  }
  const key = Buffer.from(encryptionKey, 'base64');
  if (key.length !== 32) {
    throw new Error('MICROSOFT_TOKEN_ENCRYPTION_KEY debe ser una clave Base64 de 32 bytes.');
  }
  return { tenant, clientId, clientSecret, redirectUri, key };
}

function cifrarTokens(tokens: MicrosoftTokenSet, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(tokens)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64url');
}

function descifrarTokens(valor: string, key: Buffer): MicrosoftTokenSet {
  const contenido = Buffer.from(valor, 'base64url');
  if (contenido.length < 29) throw new Error('La sesión Microsoft guardada no es válida.');
  const decipher = createDecipheriv('aes-256-gcm', key, contenido.subarray(0, 12));
  decipher.setAuthTag(contenido.subarray(12, 28));
  const json = Buffer.concat([decipher.update(contenido.subarray(28)), decipher.final()]).toString();
  const tokens: unknown = JSON.parse(json);
  if (
    !tokens ||
    typeof tokens !== 'object' ||
    !('refresh_token' in tokens) ||
    typeof tokens.refresh_token !== 'string'
  ) {
    throw new Error('La sesión Microsoft guardada no es válida.');
  }
  return tokens as MicrosoftTokenSet;
}

async function solicitarTokens(params: URLSearchParams, tenant: string) {
  const response = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
    cache: 'no-store',
  });
  const payload = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
  };
  if (!response.ok || !payload.access_token || !payload.refresh_token || !payload.expires_in) {
    throw new Error(payload.error_description || `Microsoft no pudo autenticar la aplicación (${response.status}).`);
  }
  return { access_token: payload.access_token, refresh_token: payload.refresh_token };
}

export function crearUrlAutorizacion(state: string) {
  const { tenant, clientId, redirectUri } = config();
  const url = new URL(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/authorize`);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_mode', 'query');
  url.searchParams.set('scope', SCOPES);
  url.searchParams.set('state', state);
  return url;
}

export async function obtenerEstadoOAuth() {
  return (await cookies()).get(STATE_COOKIE)?.value;
}

export async function consumirEstadoOAuth() {
  (await cookies()).delete(STATE_COOKIE);
}

export async function guardarTokensMicrosoft(
  tokenResponse: { refresh_token: string },
) {
  const { key } = config();
  (await cookies()).set(TOKEN_COOKIE, cifrarTokens({ refresh_token: tokenResponse.refresh_token }, key), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function intercambiarCodigoMicrosoft(code: string) {
  const { tenant, clientId, clientSecret, redirectUri } = config();
  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    scope: SCOPES,
  });
  return solicitarTokens(params, tenant);
}

export async function obtenerTokenMicrosoft(): Promise<string> {
  const { tenant, clientId, clientSecret, redirectUri, key } = config();
  const cookieStore = await cookies();
  const cookieValue = cookieStore.get(TOKEN_COOKIE)?.value;
  if (!cookieValue) throw new Error('Conectá primero tu cuenta de Microsoft.');

  const tokens = descifrarTokens(cookieValue, key);
  const refreshed = await solicitarTokens(
    new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      redirect_uri: redirectUri,
      scope: SCOPES,
    }),
    tenant,
  );
  cookieStore.set(TOKEN_COOKIE, cifrarTokens({ refresh_token: refreshed.refresh_token }, key), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return refreshed.access_token;
}

export async function desconectarMicrosoft() {
  (await cookies()).delete(TOKEN_COOKIE);
}
