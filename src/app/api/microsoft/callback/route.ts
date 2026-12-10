import { NextRequest, NextResponse } from 'next/server';
import { verificarPermisoMesas } from '@/lib/mesas-auth';
import {
  consumirEstadoOAuth,
  intercambiarCodigoMicrosoft,
  guardarTokensMicrosoft,
  obtenerEstadoOAuth,
} from '@/lib/microsoft-auth';

export async function GET(request: NextRequest) {
  const destino = new URL('/bedelia-virtual/mesas-examenes', request.url);
  const permiso = await verificarPermisoMesas();
  if (!permiso.ok) return NextResponse.redirect(new URL('/login', request.url));

  const { searchParams } = request.nextUrl;
  if (searchParams.has('error')) {
    destino.searchParams.set('microsoft_error', 'consent');
    return NextResponse.redirect(destino);
  }

  const state = searchParams.get('state');
  const code = searchParams.get('code');
  const stateGuardado = await obtenerEstadoOAuth();
  await consumirEstadoOAuth();
  if (!state || !stateGuardado || state !== stateGuardado || !code) {
    destino.searchParams.set('microsoft_error', 'state');
    return NextResponse.redirect(destino);
  }

  try {
    const tokens = await intercambiarCodigoMicrosoft(code);
    await guardarTokensMicrosoft(tokens);
    destino.searchParams.set('microsoft_connected', '1');
    return NextResponse.redirect(destino);
  } catch (error) {
    console.error('Falló la autorización de Microsoft:', error);
    destino.searchParams.set('microsoft_error', 'token');
    return NextResponse.redirect(destino);
  }
}
