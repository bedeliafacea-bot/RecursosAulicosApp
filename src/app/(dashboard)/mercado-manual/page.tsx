'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { ArrowRight, CalendarDays, Download, Printer, Trash2 } from 'lucide-react';
import { analizarTextoPegado } from '@/lib/mercado-manual';
import type { FilaPegada } from '@/lib/mercado-manual';
import { createClient } from '@/lib/supabase/client';

interface RegistroMercado {
  id: string;
  fecha: string;
  hora: string;
  operacion: string;
  estado: string;
  monto: number;
}

const STORAGE_PREFIX = 'recursos-aulicos:mercado-manual:v1:';
const MIGRATED_PREFIX = 'recursos-aulicos:mercado-manual:shared:v1:';
const CAJA_IMPORT_PREFIX = 'recursos-aulicos:mercado-manual:caja-pending:v1:';

function fechaLocalActual() {
  const hoy = new Date();
  const anio = hoy.getFullYear();
  const mes = String(hoy.getMonth() + 1).padStart(2, '0');
  const dia = String(hoy.getDate()).padStart(2, '0');
  return `${anio}-${mes}-${dia}`;
}

function esRegistroMercado(valor: unknown): valor is RegistroMercado {
  if (!valor || typeof valor !== 'object') return false;
  const registro = valor as Record<string, unknown>;
  return (
    typeof registro.id === 'string' &&
    typeof registro.fecha === 'string' &&
    typeof registro.hora === 'string' &&
    typeof registro.operacion === 'string' &&
    typeof registro.estado === 'string' &&
    typeof registro.monto === 'number' &&
    Number.isFinite(registro.monto)
  );
}

function escaparCsv(valor: string) {
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return `"${seguro.replace(/"/g, '""')}"`;
}

function mensajeError(error: unknown) {
  return error instanceof Error ? error.message : 'Error desconocido.';
}

function formatoFecha(fecha: string) {
  return new Date(`${fecha}T00:00:00`).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatoFechaCorta(fecha: string) {
  const [anio, mes, dia] = fecha.split('-');
  return `${dia}/${mes}/${anio}`;
}

function agruparPorFecha(registros: RegistroMercado[]) {
  const grupos = new Map<string, RegistroMercado[]>();
  for (const registro of registros) {
    const grupo = grupos.get(registro.fecha) || [];
    grupo.push(registro);
    grupos.set(registro.fecha, grupo);
  }
  return Array.from(grupos.entries());
}

export default function MercadoManualPage() {
  const { user, rol } = useAuth();
  const storageKey = user?.id ? `${STORAGE_PREFIX}${user.id}` : null;
  const puedeVerDatosCompartidos = rol === 'admin' || rol === 'secretario';
  const [registros, setRegistros] = useState<RegistroMercado[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [storageError, setStorageError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [fecha, setFecha] = useState('');
  const [fechaDesdeFormulario, setFechaDesdeFormulario] = useState('');
  const [fechaHastaFormulario, setFechaHastaFormulario] = useState('');
  const [registrosSeleccionadosIds, setRegistrosSeleccionadosIds] = useState<Set<string>>(new Set());
  const [textoPegado, setTextoPegado] = useState('');
  const [filasPegadas, setFilasPegadas] = useState<FilaPegada[]>([]);
  const [filasOmitidas, setFilasOmitidas] = useState(0);
  const [errorPegado, setErrorPegado] = useState('');
  const [avisoImportacion, setAvisoImportacion] = useState('');

  useEffect(() => {
    const hoy = fechaLocalActual();
    setFecha((actual) => actual || hoy);
    setFechaDesdeFormulario((actual) => actual || hoy);
    setFechaHastaFormulario((actual) => actual || hoy);
  }, []);

  useEffect(() => {
    setLoadedKey(null);
    setRegistros([]);
    setStorageError('');

    if (!storageKey) {
      setStorageError('Necesitás iniciar sesión para usar este registro.');
      return;
    }
    if (!rol) return;

    let cancelado = false;
    const cargarRegistros = async () => {
      try {
        if (puedeVerDatosCompartidos) {
          const claveMigracion = `${MIGRATED_PREFIX}${user?.id}`;
          if (!window.localStorage.getItem(claveMigracion)) {
            const guardado = window.localStorage.getItem(storageKey);
            const datos: unknown = guardado ? JSON.parse(guardado) : [];
            if (!Array.isArray(datos) || !datos.every(esRegistroMercado)) {
              throw new Error('Los datos guardados no tienen el formato esperado.');
            }

            if (datos.length > 0) {
              const { error } = await createClient()
                .from('mercado_manual')
                .upsert(datos, {
                  onConflict: 'fecha,hora,operacion',
                  ignoreDuplicates: true,
                });
              if (error) throw new Error(error.message);
            }
            window.localStorage.setItem(claveMigracion, 'true');
          }

          const { data, error } = await createClient()
            .from('mercado_manual')
            .select('id, fecha, hora, operacion, estado, monto')
            .order('fecha', { ascending: true })
            .order('hora', { ascending: true });
          if (error) throw new Error(error.message);

          const datos = (data || []).map((registro) => ({
            ...registro,
            monto: Number(registro.monto),
          }));
          if (!datos.every(esRegistroMercado)) {
            throw new Error('Los datos compartidos no tienen el formato esperado.');
          }
          if (!cancelado) setRegistros(datos);
        } else {
          const guardado = window.localStorage.getItem(storageKey);
          const datos: unknown = guardado ? JSON.parse(guardado) : [];
          if (!Array.isArray(datos) || !datos.every(esRegistroMercado)) {
            throw new Error('Los datos guardados no tienen el formato esperado.');
          }
          if (!cancelado) setRegistros(datos);
        }

        if (!cancelado) setLoadedKey(storageKey);
      } catch (error) {
        if (!cancelado) {
          const origen = puedeVerDatosCompartidos ? 'la base de datos' : 'este navegador';
          setStorageError(`No se pudieron cargar los datos de ${origen}. ${mensajeError(error)}`);
        }
      }
    };

    void cargarRegistros();
    return () => {
      cancelado = true;
    };
  }, [storageKey, rol, puedeVerDatosCompartidos, user?.id]);

  const cargado = storageKey !== null && loadedKey === storageKey;
  const registrosDelDia = useMemo(
    () =>
      registros
        .filter((registro) => registro.fecha === fecha)
        .sort((a, b) => b.hora.localeCompare(a.hora) || b.id.localeCompare(a.id)),
    [fecha, registros]
  );
  const periodoFormularioValido =
    Boolean(fechaDesdeFormulario && fechaHastaFormulario) &&
    fechaDesdeFormulario <= fechaHastaFormulario;
  const registrosFormulario = useMemo(
    () =>
      periodoFormularioValido
        ? registros
            .filter(
              (registro) =>
                registro.fecha >= fechaDesdeFormulario &&
                registro.fecha <= fechaHastaFormulario
            )
            .sort(
              (a, b) =>
                a.fecha.localeCompare(b.fecha) ||
                a.hora.localeCompare(b.hora) ||
                a.id.localeCompare(b.id)
            )
        : [],
    [fechaDesdeFormulario, fechaHastaFormulario, periodoFormularioValido, registros]
  );
  const registrosFormularioPorDia = useMemo(
    () => agruparPorFecha(registrosFormulario),
    [registrosFormulario]
  );
  const registrosSeleccionados = useMemo(
    () => registrosFormulario.filter((registro) => registrosSeleccionadosIds.has(registro.id)),
    [registrosFormulario, registrosSeleccionadosIds]
  );
  const registrosSeleccionadosPorDia = useMemo(
    () => agruparPorFecha(registrosSeleccionados),
    [registrosSeleccionados]
  );
  const todosLosRegistrosSeleccionados =
    registrosFormulario.length > 0 &&
    registrosFormulario.every((registro) => registrosSeleccionadosIds.has(registro.id));
  const totalFormulario = registrosFormulario.reduce((total, registro) => total + registro.monto, 0);
  const puedePasarACaja = rol === 'admin' || rol === 'secretario';

  const textoPeriodoFormulario = !fechaDesdeFormulario || !fechaHastaFormulario
    ? ''
    : fechaDesdeFormulario === fechaHastaFormulario
      ? formatoFecha(fechaDesdeFormulario)
      : `${formatoFecha(fechaDesdeFormulario)} al ${formatoFecha(fechaHastaFormulario)}`;

  async function guardarRegistros(nuevosRegistros: RegistroMercado[]) {
    if (!storageKey || !cargado) return false;
    setGuardando(true);
    try {
      if (puedeVerDatosCompartidos) {
        const idsActuales = new Set(registros.map((registro) => registro.id));
        const idsNuevos = new Set(nuevosRegistros.map((registro) => registro.id));
        const eliminados = [...idsActuales].filter((id) => !idsNuevos.has(id));
        const agregados = nuevosRegistros.filter((registro) => !idsActuales.has(registro.id));
        const supabase = createClient();

        if (eliminados.length > 0) {
          const { error } = await supabase.from('mercado_manual').delete().in('id', eliminados);
          if (error) throw new Error(error.message);
        }
        if (agregados.length > 0) {
          const { error } = await supabase.from('mercado_manual').upsert(agregados, {
            onConflict: 'fecha,hora,operacion',
            ignoreDuplicates: true,
          });
          if (error) throw new Error(error.message);
        }

        const { data, error } = await supabase
          .from('mercado_manual')
          .select('id, fecha, hora, operacion, estado, monto')
          .order('fecha', { ascending: true })
          .order('hora', { ascending: true });
        if (error) throw new Error(error.message);
        const datos = (data || []).map((registro) => ({
          ...registro,
          monto: Number(registro.monto),
        }));
        if (!datos.every(esRegistroMercado)) {
          throw new Error('Los datos compartidos no tienen el formato esperado.');
        }
        setRegistros(datos);
      } else {
        window.localStorage.setItem(storageKey, JSON.stringify(nuevosRegistros));
        setRegistros(nuevosRegistros);
      }
      setStorageError('');
      return true;
    } catch (error) {
      const destino = puedeVerDatosCompartidos ? 'la base de datos' : 'este navegador';
      setStorageError(`No se pudieron guardar los cambios en ${destino}. ${mensajeError(error)}`);
      return false;
    } finally {
      setGuardando(false);
    }
  }

  async function borrarRegistro(id: string) {
    const registro = registros.find((item) => item.id === id);
    if (!registro || !window.confirm(`¿Borrar la operación ${registro.operacion}?`)) return;
    if (!(await guardarRegistros(registros.filter((item) => item.id !== id)))) return;
    setRegistrosSeleccionadosIds((actuales) => {
      const nuevos = new Set(actuales);
      nuevos.delete(id);
      return nuevos;
    });
  }

  function alternarSeleccion(id: string) {
    setRegistrosSeleccionadosIds((actuales) => {
      const nuevos = new Set(actuales);
      if (nuevos.has(id)) nuevos.delete(id);
      else nuevos.add(id);
      return nuevos;
    });
  }

  function alternarSeleccionDelDia(filas: RegistroMercado[]) {
    const todosSeleccionados = filas.every((registro) =>
      registrosSeleccionadosIds.has(registro.id)
    );
    setRegistrosSeleccionadosIds((actuales) => {
      const nuevos = new Set(actuales);
      filas.forEach((registro) => {
        if (todosSeleccionados) nuevos.delete(registro.id);
        else nuevos.add(registro.id);
      });
      return nuevos;
    });
  }

  function alternarSeleccionDelRango() {
    setRegistrosSeleccionadosIds((actuales) => {
      const nuevos = new Set(actuales);
      if (todosLosRegistrosSeleccionados) {
        registrosFormulario.forEach((registro) => nuevos.delete(registro.id));
      } else {
        registrosFormulario.forEach((registro) => nuevos.add(registro.id));
      }
      return nuevos;
    });
  }

  function pasarSeleccionACaja() {
    if (!user?.id || !cargado || !puedePasarACaja || registrosSeleccionados.length === 0) return;

    try {
      const importes = registrosSeleccionados.map(({ fecha, monto }) => ({ fecha, monto }));
      window.localStorage.setItem(
        `${CAJA_IMPORT_PREFIX}${user.id}`,
        JSON.stringify(importes)
      );
    } catch (error) {
      setStorageError(`No se pudo preparar el envío a Caja. ${mensajeError(error)}`);
      return;
    }

    window.location.assign('/facturacion');
  }

  function prepararPegado() {
    setErrorPegado('');
    setAvisoImportacion('');
    setFilasPegadas([]);
    setFilasOmitidas(0);
    if (!fecha) {
      setErrorPegado('Elegí la fecha de referencia antes de analizar el texto.');
      return;
    }

    const resultado = analizarTextoPegado(textoPegado, fecha);
    if (resultado.operacionesDetectadas === 0) {
      setErrorPegado('No encontré operaciones con el formato “Operación 123…”.');
      return;
    }
    if (resultado.filas.length === 0) {
      setErrorPegado(`Encontré ${resultado.operacionesDetectadas} operación(es), pero no pude interpretar sus datos completos.`);
      return;
    }

    setFilasPegadas(resultado.filas);
    setFilasOmitidas(resultado.omitidas);
  }

  async function importarPegado() {
    const existentes = new Set(
      registros.map((registro) => `${registro.fecha}|${registro.hora}|${registro.operacion}`)
    );
    const nuevasFilas: RegistroMercado[] = [];
    let duplicadas = 0;

    for (const fila of filasPegadas) {
      const clave = `${fila.fecha}|${fila.hora}|${fila.operacion}`;
      if (existentes.has(clave)) {
        duplicadas += 1;
        continue;
      }
      existentes.add(clave);
      nuevasFilas.push({
        ...fila,
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      });
    }

    if (nuevasFilas.length === 0) {
      setAvisoImportacion(`No se agregaron filas nuevas. ${duplicadas} ya estaban cargadas.`);
      return;
    }

    if (!(await guardarRegistros([...registros, ...nuevasFilas]))) return;
    const fechasImportadas = nuevasFilas
      .map((fila) => fila.fecha)
      .sort((a, b) => a.localeCompare(b));
    setFecha(fechasImportadas[fechasImportadas.length - 1]);
    setFechaDesdeFormulario(fechasImportadas[0]);
    setFechaHastaFormulario(fechasImportadas[fechasImportadas.length - 1]);
    setRegistrosSeleccionadosIds(new Set());
    setAvisoImportacion(
      `Se agregaron ${nuevasFilas.length} operación(es)${duplicadas ? `; ${duplicadas} duplicada(s) no se repitieron` : ''}.`
    );
  }

  function descargarCsv() {
    const filas = [
      ['Hora', 'Número de operación', 'Estado', 'Monto'],
      ...registrosDelDia.map((registro) => [
        registro.hora,
        escaparCsv(registro.operacion),
        escaparCsv(registro.estado),
        String(registro.monto),
      ]),
    ];
    const contenido = `\uFEFF${filas.map((fila) => fila.join(';')).join('\r\n')}`;
    const archivo = new Blob([contenido], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(archivo);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = `mercado-${fecha}.csv`;
    enlace.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <>
    <div className="no-print-zone mx-auto max-w-5xl space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-uap-azul-medio">
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            Carga desde texto copiado
          </div>
          <h1 className="text-3xl font-black tracking-tight text-uap-azul">Actividad de Mercado Pago</h1>
          <p className="mt-2 max-w-2xl text-sm text-uap-gris">
            Pegá la actividad de Mercado Pago para ordenar las operaciones. Podés pasar a Caja los importes de las operaciones seleccionadas; esto no modifica Mercado Pago.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {puedePasarACaja && (
            <button
              type="button"
              onClick={pasarSeleccionACaja}
              disabled={!cargado || registrosSeleccionados.length === 0}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
              Pasar selección a Caja ({registrosSeleccionados.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!cargado || !periodoFormularioValido || registrosSeleccionados.length === 0}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-uap-azul px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-uap-azul-oscuro disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Imprimir selección ({registrosSeleccionados.length})
          </button>
          <button
            type="button"
            onClick={descargarCsv}
            disabled={!cargado || registrosDelDia.length === 0}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-uap-azul bg-white px-4 py-2 text-sm font-bold text-uap-azul shadow-sm transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Descargar CSV del día
          </button>
        </div>
      </header>

      <section className="rounded-2xl border border-uap-borde bg-white p-5 shadow-uap">
        <div className="mb-5 space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex items-center gap-3 text-sm font-bold text-uap-azul">
            <span>Día base si el texto pegado no trae fecha</span>
            <input
              type="date"
              required
              value={fecha}
              onChange={(event) => {
                setFecha(event.target.value);
                setFilasPegadas([]);
                setFilasOmitidas(0);
                setErrorPegado('');
                setAvisoImportacion('');
              }}
              className="min-h-10 rounded-lg border border-uap-borde px-3 text-sm font-semibold text-slate-700 focus:border-uap-azul-medio focus:outline-none focus:ring-2 focus:ring-uap-azul-medio/20"
            />
          </label>
          <div className="flex gap-5 text-sm">
            <div><span className="text-uap-gris">Operaciones del rango</span><strong className="ml-2 text-uap-azul">{registrosFormulario.length}</strong></div>
            <div><span className="text-uap-gris">Monto del rango</span><strong className="ml-2 text-uap-azul">{totalFormulario.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</strong></div>
          </div>
          </div>
          <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-end">
            <p className="mr-2 text-sm font-bold text-uap-azul">Días a incluir en el formulario impreso</p>
            <label className="space-y-1 text-xs font-bold text-slate-600">
              Desde
              <input
                type="date"
                value={fechaDesdeFormulario}
                onChange={(event) => {
                  setFechaDesdeFormulario(event.target.value);
                  setRegistrosSeleccionadosIds(new Set());
                }}
                className="block min-h-10 rounded-lg border border-uap-borde px-3 text-sm font-semibold text-slate-700 focus:border-uap-azul-medio focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs font-bold text-slate-600">
              Hasta
              <input
                type="date"
                value={fechaHastaFormulario}
                onChange={(event) => {
                  setFechaHastaFormulario(event.target.value);
                  setRegistrosSeleccionadosIds(new Set());
                }}
                className="block min-h-10 rounded-lg border border-uap-borde px-3 text-sm font-semibold text-slate-700 focus:border-uap-azul-medio focus:outline-none"
              />
            </label>
            {fechaDesdeFormulario && fechaHastaFormulario && !periodoFormularioValido && (
              <p role="alert" className="text-xs font-semibold text-red-700">
                La fecha “Desde” no puede ser posterior a “Hasta”.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={todosLosRegistrosSeleccionados}
                onChange={alternarSeleccionDelRango}
                disabled={!periodoFormularioValido || registrosFormulario.length === 0}
                className="h-4 w-4 rounded border-slate-300 text-uap-azul focus:ring-uap-azul"
              />
              Seleccionar todas las operaciones del rango
            </label>
            <p className="text-xs text-uap-gris">
              {registrosSeleccionados.length} seleccionada(s). Para dividir un día en recibos, imprimí una selección y luego elegí las restantes.
            </p>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-5">
          <label htmlFor="mercado-texto-pegado" className="block text-sm font-bold text-uap-azul">
            Pegá aquí la actividad copiada de Mercado Pago
          </label>
          <p className="mt-1 text-xs text-uap-gris">
            Reconoce la hora, número de operación, estado, monto y encabezados como “24 de noviembre”. Lo que no pueda interpretar se informa antes de guardar.
          </p>
          <textarea
            id="mercado-texto-pegado"
            rows={7}
            value={textoPegado}
            onChange={(event) => {
              setTextoPegado(event.target.value);
              setFilasPegadas([]);
              setErrorPegado('');
              setAvisoImportacion('');
            }}
            placeholder={'Pegá el texto copiado. Por ejemplo:\n10:54\nVenta con código QR\nOperación 123456789\nAprobado\n+\n$\n750'}
            className="mt-3 w-full rounded-lg border border-uap-borde px-3 py-2 font-mono text-xs leading-5 text-slate-800 focus:border-uap-azul-medio focus:outline-none focus:ring-2 focus:ring-uap-azul-medio/20"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={prepararPegado}
              disabled={!cargado}
              className="min-h-10 rounded-lg border border-uap-azul px-4 py-2 text-sm font-bold text-uap-azul transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Ordenar y revisar
            </button>
            {filasPegadas.length > 0 && (
              <button
                type="button"
                onClick={() => void importarPegado()}
                disabled={guardando}
                className="min-h-10 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-700"
              >
                {guardando ? 'Guardando...' : `Guardar ${filasPegadas.length} operación(es)`}
              </button>
            )}
          </div>
          {errorPegado && <p role="alert" className="mt-3 text-sm font-medium text-red-700">{errorPegado}</p>}
          {filasOmitidas > 0 && (
            <p role="status" className="mt-3 text-sm font-medium text-amber-700">
              No se pudieron interpretar {filasOmitidas} operación(es); revisá el texto antes de importar.
            </p>
          )}
          {avisoImportacion && <p role="status" className="mt-3 text-sm font-medium text-emerald-700">{avisoImportacion}</p>}
          {filasPegadas.length > 0 && (
            <div className="mt-4 overflow-x-auto rounded-xl border border-uap-borde">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3">Hora</th>
                    <th scope="col" className="px-4 py-3">Número de operación</th>
                    <th scope="col" className="px-4 py-3">Estado</th>
                    <th scope="col" className="px-4 py-3 text-right">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {Array.from(new Set(filasPegadas.map((fila) => fila.fecha)))
                    .sort((a, b) => b.localeCompare(a))
                    .flatMap((fechaGrupo) => [
                      <tr key={`fecha-${fechaGrupo}`} className="bg-blue-50">
                        <th colSpan={4} scope="rowgroup" className="px-4 py-2 text-xs font-extrabold uppercase text-uap-azul">
                          {formatoFecha(fechaGrupo)}
                        </th>
                      </tr>,
                      ...filasPegadas
                        .filter((fila) => fila.fecha === fechaGrupo)
                        .sort((a, b) => b.hora.localeCompare(a.hora))
                        .map((fila) => (
                          <tr key={`${fila.fecha}-${fila.hora}-${fila.operacion}`} className="text-slate-700">
                            <td className="whitespace-nowrap px-4 py-3 font-semibold">{fila.hora}</td>
                            <td className="px-4 py-3 font-mono text-xs">{fila.operacion}</td>
                            <td className="px-4 py-3">{fila.estado}</td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-bold">
                              {fila.monto.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}
                            </td>
                          </tr>
                        )),
                    ])}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {storageError && (
          <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {storageError}
          </p>
        )}

        {!cargado && !storageError && (
          <p className="mt-4 text-sm text-uap-gris">Cargando registros...</p>
        )}

        {cargado && (
          <div className="mt-6 overflow-x-auto rounded-xl border border-uap-borde">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-3">Hora</th>
                  <th scope="col" className="px-4 py-3">Número de operación</th>
                  <th scope="col" className="px-4 py-3">Estado</th>
                  <th scope="col" className="px-4 py-3 text-right">Monto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {registrosFormularioPorDia.flatMap(([fechaGrupo, filas]) => {
                  const seleccionadasDelDia = filas.filter((registro) =>
                    registrosSeleccionadosIds.has(registro.id)
                  ).length;
                  const todasSeleccionadas = seleccionadasDelDia === filas.length;
                  const algunasSeleccionadas =
                    seleccionadasDelDia > 0 && !todasSeleccionadas;

                  return [
                    <tr key={`fecha-${fechaGrupo}`} className="bg-blue-50">
                      <th colSpan={4} scope="rowgroup" className="px-4 py-2 text-xs font-extrabold uppercase text-uap-azul">
                        <label className="inline-flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={todasSeleccionadas}
                            ref={(elemento) => {
                              if (elemento) elemento.indeterminate = algunasSeleccionadas;
                            }}
                            onChange={() => alternarSeleccionDelDia(filas)}
                            aria-label={`Seleccionar todas las operaciones del ${formatoFechaCorta(fechaGrupo)}`}
                            className="h-4 w-4 rounded border-slate-300 text-uap-azul focus:ring-uap-azul"
                          />
                          {formatoFechaCorta(fechaGrupo)}
                        </label>
                      </th>
                    </tr>,
                    ...filas.map((registro) => (
                      <tr key={registro.id} className="text-slate-700">
                        <td className="whitespace-nowrap px-4 py-3 font-semibold">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={registrosSeleccionadosIds.has(registro.id)}
                              onChange={() => alternarSeleccion(registro.id)}
                              aria-label={`Seleccionar operación ${registro.operacion}`}
                              className="h-4 w-4 rounded border-slate-300 text-uap-azul focus:ring-uap-azul"
                            />
                            {registro.hora}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span>{registro.operacion}</span>
                            <button
                              type="button"
                              onClick={() => void borrarRegistro(registro.id)}
                              disabled={guardando}
                              aria-label={`Borrar operación ${registro.operacion}`}
                              className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-sans text-xs font-bold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Borrar
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3">{registro.estado}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-bold">
                          {registro.monto.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}
                        </td>
                      </tr>
                    )),
                  ];
                })}
                {registrosFormulario.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-sm text-uap-gris">
                      No hay operaciones cargadas en este rango. Pegá la actividad para importar operaciones.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-4 text-xs leading-relaxed text-uap-gris">
          {puedeVerDatosCompartidos
            ? 'Los registros de administración y secretaría se comparten entre ambas cuentas. Descargá el CSV para conservar una copia.'
            : 'Tus registros se guardan en este navegador y no se sincronizan con otros dispositivos. Descargá el CSV para conservar una copia.'}
        </p>
      </section>
    </div>
    <section className="print-mercado-report">
      <header className="print-mercado-header">
        <img src="/img/logo-uap.png" alt="Logo de la Universidad Adventista del Plata" />
        <div>
          <p className="print-mercado-institution">Universidad Adventista del Plata</p>
        </div>
      </header>
      <div className="print-mercado-title">
        <h1>Registro Mercado Pago</h1>
        <p>Mercado Pago · {textoPeriodoFormulario}</p>
      </div>
      <table className="print-mercado-table">
        <thead>
          <tr>
            <th>Hora</th>
            <th>Operación</th>
            <th>Estado</th>
            <th>Monto</th>
          </tr>
        </thead>
        <tbody>
          {registrosSeleccionadosPorDia.flatMap(([fechaGrupo, filas]) => [
            <tr key={`fecha-${fechaGrupo}`} className="print-mercado-date-group">
              <th colSpan={4}>{formatoFechaCorta(fechaGrupo)}</th>
            </tr>,
            ...filas.map((registro) => (
              <tr key={registro.id}>
                <td>{registro.hora}</td>
                <td>{registro.operacion}</td>
                <td>{registro.estado}</td>
                <td className="print-mercado-amount">
                  {registro.monto.toLocaleString('es-AR', {
                    style: 'currency',
                    currency: 'ARS',
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 2,
                  })}
                </td>
              </tr>
            )),
          ])}
        </tbody>
      </table>
    </section>
    </>
  );
}
