import { createClient } from '@/lib/supabase/server';

export async function verificarPermisoMesas(): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) {
    return { ok: false, error: 'Iniciá sesión para gestionar mesas de examen.' };
  }

  const { data: perfil, error } = await supabase
    .from('perfiles_usuarios')
    .select('rol, activo')
    .eq('id', user.id)
    .single();
  if (error || !perfil?.activo || !['admin', 'secretario'].includes(perfil.rol)) {
    return { ok: false, error: 'Solo administración y secretaría pueden gestionar mesas de examen.' };
  }
  return { ok: true };
}
