'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  CircleAlert,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  LogOut,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  agruparMesasPorDocente,
  aulasExamen,
  sugerirAulas,
  validarAulaGrupo,
  type MesaExamen,
} from '@/lib/mesas-examenes';
import {
  cargarMesasExamenesAction,
  desconectarMicrosoftMesasAction,
  estadoMicrosoftMesasAction,
  guardarAulasExamenesAction,
} from '@/app/actions/mesas-examenes';

const STORAGE_KEY = 'bedelia-mesas-sharepoint-link';

export default function MesasExamenes() {
  const [link, setLink] = useState('');
  const [nombreArchivo, setNombreArchivo] = useState('');
  const [mesas, setMesas] = useState<MesaExamen[]>([]);
  const [fecha, setFecha] = useState('');
  const [alumnos, setAlumnos] = useState<Record<number, string>>({});
  const [aulasElegidas, setAulasElegidas] = useState<Record<string, string>>({});
  const [conectado, setConectado] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    setLink(window.localStorage.getItem(STORAGE_KEY) ?? '');
    void estadoMicrosoftMesasAction().then((estado) => {
      setConectado(estado.conectado);
      if (estado.error) setError(estado.error);
    });
    const query = new URLSearchParams(window.location.search);
    if (query.get('microsoft_connected')) setAviso('Cuenta Microsoft conectada. Ya podés cargar el Excel.');
    if (query.get('microsoft_error')) {
      const errores: Record<string, string> = {
        config: 'Falta configurar la aplicación Microsoft en el servidor.',
        consent: 'Microsoft no autorizó el acceso. Revisá los permisos de la aplicación.',
        state: 'La solicitud de autorización venció. Volvé a conectar Microsoft.',
        token: 'No se pudo completar la autorización de Microsoft.',
      };
      setError(errores[query.get('microsoft_error') ?? ''] ?? 'Error de autorización de Microsoft.');
    }
    if (query.has('microsoft_connected') || query.has('microsoft_error')) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  const fechas = useMemo(
    () => [...new Set(mesas.map((mesa) => mesa.fecha).filter(Boolean))],
    [mesas],
  );
  const mesasDelDia = useMemo(
    () => mesas.filter((mesa) => mesa.fecha === fecha),
    [mesas, fecha],
  );
  const grupos = useMemo(() => agruparMesasPorDocente(mesasDelDia), [mesasDelDia]);
  const sugerencias = useMemo(() => sugerirAulas(grupos, alumnos), [grupos, alumnos]);
  const resultadosSeleccionados = useMemo(
    () =>
      grupos.reduce(
        (actual, grupo) =>
          aulasElegidas[grupo.id]
            ? {
                ...actual,
                [grupo.id]: { ...sugerencias[grupo.id], aula: aulasElegidas[grupo.id] },
              }
            : actual,
        sugerencias,
      ),
    [aulasElegidas, grupos, sugerencias],
  );
  const aulaPorGrupo = (id: string) => aulasElegidas[id] ?? sugerencias[id]?.aula ?? '';

  const cargarLibro = async (event?: FormEvent<HTMLFormElement>, mensajeExito?: string) => {
    event?.preventDefault();
    setError('');
    setAviso('');
    if (!conectado) {
      setError('Conectá primero una cuenta Microsoft autorizada.');
      return;
    }
    setCargando(true);
    try {
      const resultado = await cargarMesasExamenesAction(link);
      if (!resultado.ok || !resultado.mesas) {
        setError(resultado.error ?? 'No se pudo leer el Excel.');
        return;
      }
      const filasValidas = resultado.mesas.filter((mesa) => mesa.fecha && mesa.asignatura);
      setMesas(filasValidas);
      setNombreArchivo(resultado.nombre ?? '');
      setFecha(filasValidas[0]?.fecha ?? '');
      setAlumnos({});
      setAulasElegidas({});
      window.localStorage.setItem(STORAGE_KEY, link.trim());
      setAviso(
        mensajeExito ?? `Se cargó ${resultado.nombre}. Se encontraron ${filasValidas.length} mesas.`,
      );
    } finally {
      setCargando(false);
    }
  };

  const cambiarAlumnos = (rowIndex: number, valor: string) => {
    setAlumnos((actual) => ({ ...actual, [rowIndex]: valor }));
    setAulasElegidas({});
  };

  const cambiarAula = (grupoId: string, aula: string) => {
    setAulasElegidas((actual) => ({ ...actual, [grupoId]: aula }));
  };

  const validarSelecciones = () => {
    const nuevos: Record<string, string> = {};
    for (const grupo of grupos) {
      const aula = aulaPorGrupo(grupo.id);
      nuevos[grupo.id] = aula;
    }
    const seleccionados = grupos.reduce(
      (actual, grupo) => ({
        ...actual,
        [grupo.id]: { ...sugerencias[grupo.id], aula: nuevos[grupo.id] },
      }),
      sugerencias,
    );
    for (const grupo of grupos) {
      const errorValidacion = validarAulaGrupo(
        grupo,
        nuevos[grupo.id],
        grupos,
        seleccionados,
        alumnos,
      );
      if (errorValidacion) {
        setError(`Docente(s) ${grupo.docentes.join(', ') || 'sin docente'}: ${errorValidacion}`);
        return false;
      }
    }
    setError('');
    setAulasElegidas(nuevos);
    return true;
  };

  const guardarDia = async () => {
    if (!validarSelecciones()) return;
    const cambios = grupos.flatMap((grupo) => {
      const aula = aulaPorGrupo(grupo.id);
      return grupo.mesas
        .filter((mesa) => !mesa.aula.trim())
        .map((mesa) => ({ rowIndex: mesa.rowIndex, aula, fingerprint: mesa.fingerprint }));
    });
    if (!cambios.length) {
      setError('Las mesas de esta fecha ya tienen aula asignada.');
      return;
    }

    setGuardando(true);
    setError('');
    setAviso('');
    try {
      const resultado = await guardarAulasExamenesAction({ link, cambios });
      if (!resultado.ok) {
        setError(resultado.error ?? 'No se pudieron guardar las aulas.');
        return;
      }
      await cargarLibro(
        undefined,
        `Se guardaron ${resultado.cantidad} aulas en ${resultado.archivo}.`,
      );
    } finally {
      setGuardando(false);
    }
  };

  const desconectar = async () => {
    const resultado = await desconectarMicrosoftMesasAction();
    if (!resultado.ok) {
      setError(resultado.error ?? 'No se pudo desconectar Microsoft.');
      return;
    }
    setConectado(false);
    setAviso('Se desconectó la cuenta Microsoft de esta sesión.');
  };

  const aulasParaGrupo = (grupoId: string) => {
    const resultadoActual = {
      ...resultadosSeleccionados,
      [grupoId]: { ...sugerencias[grupoId], aula: aulaPorGrupo(grupoId) },
    };
    return aulasExamen.map((aula) => {
      const errorAula = validarAulaGrupo(grupos.find((grupo) => grupo.id === grupoId)!, aula.nombre, grupos, resultadoActual, alumnos);
      return { ...aula, valida: !errorAula, motivo: errorAula };
    });
  };

  return (
    <div className="-m-4 min-h-[calc(100vh-4rem)] bg-uap-fondo px-4 py-6 sm:-m-6 sm:px-6 sm:py-8 lg:-m-8 lg:px-8 lg:py-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <Link
          href="/bedelia-virtual"
          className="inline-flex items-center gap-2 text-sm font-bold text-uap-azul hover:text-uap-azul-medio"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Volver a Bedelia Virtual
        </Link>

        <header className="rounded-3xl bg-gradient-to-br from-uap-azul via-uap-azul-oscuro to-uap-azul-profundo p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-100">
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                Excel de SharePoint
              </span>
              <h1 className="mt-3 text-3xl font-black tracking-tight">Mesas de examen</h1>
              <p className="mt-2 max-w-2xl text-sm text-blue-100">
                Agrupá por docente y fecha, revisá las aulas sugeridas y completá solo la columna AULA del archivo original.
              </p>
            </div>
            {conectado ? (
              <button
                type="button"
                onClick={desconectar}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/20 px-3 text-sm font-bold hover:bg-white/10"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Desconectar Microsoft
              </button>
            ) : null}
          </div>
        </header>

        {!conectado && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
            <h2 className="font-black">Conectá Microsoft para trabajar con el Excel</h2>
            <p className="mt-1 text-sm">
              Se requiere autorización institucional para leer la planilla y escribir las aulas en SharePoint.
            </p>
            <a
              href="/api/microsoft/authorize"
              className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-uap-azul px-4 text-sm font-bold text-white hover:bg-uap-azul-oscuro"
            >
              Conectar cuenta Microsoft
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </section>
        )}

        <form onSubmit={cargarLibro} className="rounded-3xl border border-uap-borde bg-white p-5 shadow-uap sm:p-6">
          <label htmlFor="enlace-mesa" className="block text-sm font-black text-uap-azul">
            Enlace del Excel de esta mesa
          </label>
          <p className="mt-1 text-xs text-uap-gris">
            Pegá el vínculo de SharePoint del libro nuevo (por ejemplo, febrero o julio). El enlace se recuerda en este navegador.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              id="enlace-mesa"
              type="url"
              required
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder="https://...sharepoint.com/..."
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-uap-borde px-3 text-sm outline-none focus:border-uap-azul focus:ring-2 focus:ring-blue-100"
            />
            <button
              type="submit"
              disabled={!conectado || cargando}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-uap-azul px-5 text-sm font-bold text-white hover:bg-uap-azul-oscuro disabled:cursor-not-allowed disabled:opacity-50"
            >
              {cargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Cargar Excel
            </button>
          </div>
          {nombreArchivo && <p className="mt-3 text-sm font-bold text-emerald-800">Archivo cargado: {nombreArchivo}</p>}
        </form>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
        {aviso && (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{aviso}</span>
          </div>
        )}

        {mesas.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-col gap-3 rounded-2xl border border-uap-borde bg-white p-4 shadow-sm sm:flex-row sm:items-end sm:justify-between">
              <label className="min-w-52">
                <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-uap-gris">Día de examen</span>
                <select
                  value={fecha}
                  onChange={(event) => {
                    setFecha(event.target.value);
                    setError('');
                  }}
                  className="min-h-10 w-full rounded-lg border border-uap-borde px-3 text-sm font-bold text-uap-texto"
                >
                  {fechas.map((dia) => <option key={dia} value={dia}>{dia}</option>)}
                </select>
              </label>
              <p className="text-sm text-uap-gris">
                {mesasDelDia.length} mesas · {grupos.length} grupo(s) de aula · Se libera cada aula a las 2 horas
              </p>
              <button
                type="button"
                onClick={guardarDia}
                disabled={guardando || !conectado}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Guardar aulas de este día
              </button>
            </div>

            {grupos.map((grupo) => {
              const sugerencia = sugerencias[grupo.id];
              const aulaElegida = aulaPorGrupo(grupo.id);
              const erroresAulas = aulasParaGrupo(grupo.id);
              const tieneFilaVacia = grupo.mesas.some((mesa) => !mesa.aula.trim());
              return (
                <article key={grupo.id} className="overflow-hidden rounded-2xl border border-uap-borde bg-white shadow-sm">
                  <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-uap-azul">
                        <Users className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <h2 className="font-black text-uap-azul">
                          {grupo.docentes.length ? grupo.docentes.join(' · ') : 'Sin docente titular/adjunto'}
                        </h2>
                        <p className="mt-0.5 text-xs text-uap-gris">
                          {grupo.mesas.length} mesa(s) agrupadas aunque cambie la hora o el rol del docente
                          {sugerencia.capacidadRequerida ? ` · ${sugerencia.capacidadRequerida} lugares simultáneos` : ''}
                        </p>
                      </div>
                    </div>
                    <label className="min-w-56">
                      <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-uap-gris">Aula del grupo</span>
                      <select
                        value={aulaElegida}
                        onChange={(event) => cambiarAula(grupo.id, event.target.value)}
                        disabled={Boolean(grupo.aulaExistente)}
                        className="min-h-10 w-full rounded-lg border border-uap-borde px-3 text-sm font-bold text-uap-texto disabled:bg-slate-100"
                        aria-label={`Aula para ${grupo.docentes.join(', ') || 'el grupo sin docente'}`}
                      >
                        <option value="">Seleccionar aula</option>
                        {aulasExamen.map((aula, indice) => (
                          <option
                            key={aula.nombre}
                            value={aula.nombre}
                            disabled={aula.capacidad === null || !erroresAulas[indice].valida}
                          >
                            {aula.nombre} · {aula.capacidad === null ? 'capacidad pendiente' : `${aula.capacidad} personas`}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {sugerencia.error && (
                    <p className="border-b border-amber-100 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900">
                      {sugerencia.error}
                    </p>
                  )}
                  {aulaElegida && validarAulaGrupo(grupo, aulaElegida, grupos, resultadosSeleccionados, alumnos) && (
                    <p className="border-b border-red-100 bg-red-50 px-4 py-2 text-xs font-semibold text-red-800">
                      {validarAulaGrupo(grupo, aulaElegida, grupos, resultadosSeleccionados, alumnos)}
                    </p>
                  )}

                  <div className="divide-y divide-slate-100">
                    {grupo.mesas.map((mesa) => (
                      <div key={mesa.rowIndex} className="grid gap-3 p-4 sm:grid-cols-[1fr_150px] sm:items-center">
                        <div>
                          <p className="text-sm font-bold text-uap-texto">{mesa.hora} · {mesa.asignatura}</p>
                          <p className="mt-0.5 text-xs text-uap-gris">
                            {mesa.carrera || 'Carrera sin indicar'} · Titular: {mesa.titular || '—'} · Adjunto: {mesa.adjunto || '—'}
                          </p>
                          {mesa.aula && <p className="mt-1 text-xs font-bold text-emerald-800">Aula ya cargada: {mesa.aula}</p>}
                        </div>
                        <label>
                          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-uap-gris">Alumnos inscriptos</span>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={alumnos[mesa.rowIndex] ?? ''}
                            onChange={(event) => cambiarAlumnos(mesa.rowIndex, event.target.value)}
                            className="min-h-10 w-full rounded-lg border border-uap-borde px-3 text-sm"
                            placeholder="Cantidad"
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                  {!tieneFilaVacia && (
                    <p className="bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800">
                      Todas las aulas de este grupo ya estaban cargadas en el Excel.
                    </p>
                  )}
                </article>
              );
            })}
          </section>
        )}

        <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs leading-relaxed text-uap-gris">
          La aplicación solo actualiza celdas vacías de la columna AULA. La duración estimada es de dos horas desde la hora de inicio; las aulas sin capacidad informada no se sugieren.
        </p>
      </div>
    </div>
  );
}
