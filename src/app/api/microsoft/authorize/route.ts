import { randomBytes } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { verificarPermisoMesas } from '@/lib/mesas-auth';
import { crearUrlAutorizacion } from '@/lib/microsoft-auth';

export async function GET(request: NextRequest) {
  const permiso = await verificarPermisoMesas();
  if (!permiso.ok) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  const state = randomBytes(32).toString('hex');
  try {
    const response = NextResponse.redirect(crearUrlAutorizacion(state));
    response.cookies.set('uap_microsoft_oauth_state', state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 600,
    });
    return response;
  } catch (error) {
    console.error('No se pudo iniciar la autorización de Microsoft:', error);
    return NextResponse.redirect(new URL('/bedelia-virtual/mesas-examenes?microsoft_error=config', request.url));
  }
}
