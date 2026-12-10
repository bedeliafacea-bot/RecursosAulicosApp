'use server';

import { cargarMesasDesdeExcel, guardarAulasEnExcel } from '@/lib/microsoft-excel';
import { verificarPermisoMesas } from '@/lib/mesas-auth';
import { obtenerTokenMicrosoft, desconectarMicrosoft } from '@/lib/microsoft-auth';
import type { MesaExamen } from '@/lib/mesas-examenes';

export async function estadoMicrosoftMesasAction(): Promise<{ conectado: boolean; error?: string }> {
  const permiso = await verificarPermisoMesas();
  if (!permiso.ok) return { conectado: false, error: permiso.error };
  try {
    await obtenerTokenMicrosoft();
    return { conectado: true };
  } catch (error) {
    if (error instanceof Error && error.message === 'Conectá primero tu cuenta de Microsoft.') {
      return { conectado: false };
    }
    return {
      conectado: false,
      error: error instanceof Error ? error.message : 'No se pudo validar la conexión Microsoft.',
    };
  }
}

export async function desconectarMicrosoftMesasAction(): Promise<{ ok: boolean; error?: string }> {
  const permiso = await verificarPermisoMesas();
  if (!permiso.ok) return { ok: false, error: permiso.error };
  await desconectarMicrosoft();
  return { ok: true };
}

export async function cargarMesasExamenesAction(
  link: string,
): Promise<{ ok: boolean; nombre?: string; mesas?: MesaExamen[]; error?: string }> {
  const permiso = await verificarPermisoMesas();
  if (!permiso.ok) return { ok: false, error: permiso.error };
  if (!link.trim()) return { ok: false, error: 'Pegá el enlace del archivo de la mesa de examen.' };
  try {
    const libro = await cargarMesasDesdeExcel(link.trim());
    return { ok: true, ...libro };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo leer el Excel de SharePoint.',
    };
  }
}

export async function guardarAulasExamenesAction(datos: {
  link: string;
  cambios: Array<{ rowIndex: number; aula: string; fingerprint: string }>;
}): Promise<{ ok: boolean; archivo?: string; cantidad?: number; error?: string }> {
  const permiso = await verificarPermisoMesas();
  if (!permiso.ok) return { ok: false, error: permiso.error };
  if (!datos.link.trim() || !datos.cambios.length) {
    return { ok: false, error: 'No hay asignaciones listas para guardar.' };
  }
  if (
    datos.cambios.some(
      (cambio) =>
        !Number.isInteger(cambio.rowIndex) ||
        cambio.rowIndex < 0 ||
        !cambio.aula.trim() ||
        !/^[a-f0-9]{64}$/.test(cambio.fingerprint),
    )
  ) {
    return { ok: false, error: 'La propuesta de aulas contiene datos inválidos. Volvé a cargar el archivo.' };
  }

  try {
    const resultado = await guardarAulasEnExcel(datos.link.trim(), datos.cambios);
    return { ok: true, ...resultado };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudieron guardar las aulas en Excel.',
    };
  }
}
