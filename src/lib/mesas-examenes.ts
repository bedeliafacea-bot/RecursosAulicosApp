export interface AulaExamen {
  nombre: string;
  capacidad: number | null;
}

export interface MesaExamen {
  rowIndex: number;
  fecha: string;
  hora: string;
  aula: string;
  asignatura: string;
  carrera: string;
  titular: string;
  adjunto: string;
  fingerprint: string;
}

export interface GrupoExamen {
  id: string;
  mesas: MesaExamen[];
  docentes: string[];
  aulaExistente: string;
}

export interface ResultadoGrupo {
  aula: string;
  capacidadRequerida: number | null;
  error: string;
}

export const aulasExamen: AulaExamen[] = [
  { nombre: 'AN 1', capacidad: 45 },
  { nombre: 'AN 2', capacidad: 85 },
  { nombre: 'AN 3', capacidad: 40 },
  { nombre: 'AN 4', capacidad: 40 },
  { nombre: 'AN 5', capacidad: 47 },
  { nombre: 'FCS 8', capacidad: 35 },
  { nombre: 'FCS 17', capacidad: 35 },
  { nombre: 'FCS 18', capacidad: 36 },
  { nombre: 'FCS 20', capacidad: 97 },
  { nombre: 'FCS 21', capacidad: 74 },
  { nombre: 'FCS 22', capacidad: 30 },
  { nombre: 'FCS 23', capacidad: 59 },
  { nombre: 'FCS 24', capacidad: 51 },
  { nombre: 'FCS 25', capacidad: 46 },
  { nombre: 'FCS 26', capacidad: 46 },
  { nombre: 'FCS 27', capacidad: 48 },
  { nombre: 'FCS 28', capacidad: 150 },
  { nombre: 'FCS 29', capacidad: 150 },
  { nombre: 'FCS 30', capacidad: 42 },
  { nombre: 'FCS 31', capacidad: 44 },
  { nombre: 'INIS', capacidad: null },
  { nombre: 'LAB 2', capacidad: 20 },
  { nombre: 'LAB ANATO', capacidad: null },
  { nombre: 'LAB SIS', capacidad: 60 },
  { nombre: 'PEF 1', capacidad: 40 },
  { nombre: 'RADIO', capacidad: null },
  { nombre: 'RIFFEL', capacidad: 35 },
  { nombre: 'SCHUBERT', capacidad: 35 },
  { nombre: 'WESTPHAL', capacidad: 35 },
  { nombre: 'SECU 5', capacidad: 62 },
  { nombre: 'SECU 11', capacidad: 18 },
  { nombre: 'SECU 12', capacidad: 25 },
  { nombre: 'SECU 13', capacidad: 25 },
  { nombre: 'SECU 14', capacidad: 25 },
  { nombre: 'SECU 15', capacidad: 30 },
  { nombre: 'SECU 17', capacidad: 30 },
  { nombre: 'SECU 18', capacidad: 34 },
  { nombre: 'SECU 19', capacidad: 36 },
  { nombre: 'SECU 26', capacidad: 60 },
  { nombre: 'SECU 27', capacidad: 80 },
  { nombre: 'SECU 29', capacidad: 34 },
];

function normalizar(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('es');
}

export function agruparMesasPorDocente(mesas: MesaExamen[]): GrupoExamen[] {
  const padre = mesas.map((_, indice) => indice);
  const encontrar = (indice: number): number => {
    if (padre[indice] !== indice) padre[indice] = encontrar(padre[indice]);
    return padre[indice];
  };
  const unir = (a: number, b: number) => {
    const raizA = encontrar(a);
    const raizB = encontrar(b);
    if (raizA !== raizB) padre[raizB] = raizA;
  };
  const indicePorDocente = new Map<string, number>();

  mesas.forEach((mesa, indice) => {
    [mesa.titular, mesa.adjunto].forEach((nombre) => {
      const clave = normalizar(nombre);
      if (!clave) return;
      const indiceExistente = indicePorDocente.get(clave);
      if (indiceExistente === undefined) indicePorDocente.set(clave, indice);
      else unir(indice, indiceExistente);
    });
  });

  const grupos = new Map<number, MesaExamen[]>();
  mesas.forEach((mesa, indice) => {
    const raiz = encontrar(indice);
    grupos.set(raiz, [...(grupos.get(raiz) ?? []), mesa]);
  });

  return [...grupos.values()].map((grupo) => {
    const docentes = new Map<string, string>();
    grupo.forEach((mesa) => {
      [mesa.titular, mesa.adjunto].forEach((nombre) => {
        const clave = normalizar(nombre);
        if (clave && !docentes.has(clave)) docentes.set(clave, nombre.trim());
      });
    });
    const aulasExistentes = [...new Set(grupo.map((mesa) => mesa.aula.trim()).filter(Boolean))];
    return {
      id: String(Math.min(...grupo.map((mesa) => mesa.rowIndex))),
      mesas: grupo,
      docentes: [...docentes.values()],
      aulaExistente: aulasExistentes.length === 1 ? aulasExistentes[0] : aulasExistentes.join(' / '),
    };
  });
}

function minutosDesdeMedianoche(hora: string): number | null {
  const coincidencia = hora.trim().match(/^(\d{1,2})\s*[:,.]\s*(\d{2})$/);
  if (!coincidencia) return null;
  const horas = Number(coincidencia[1]);
  const minutos = Number(coincidencia[2]);
  if (horas > 23 || minutos > 59) return null;
  return horas * 60 + minutos;
}

function requiereAula(grupo: GrupoExamen, alumnos: Record<number, string>): number | null {
  const intervalos = grupo.mesas.map((mesa) => {
    const horaInicio = minutosDesdeMedianoche(mesa.hora);
    const cantidad = Number(alumnos[mesa.rowIndex]);
    if (horaInicio === null || !Number.isInteger(cantidad) || cantidad < 1) return null;
    return { inicio: horaInicio, fin: horaInicio + 120, cantidad };
  });
  if (intervalos.some((intervalo) => intervalo === null)) return null;

  let maximo = 0;
  intervalos.forEach((intervalo) => {
    if (!intervalo) return;
    const concurrentes = intervalos.reduce(
      (suma, otro) =>
        otro && otro.inicio < intervalo.fin && intervalo.inicio < otro.fin
          ? suma + otro.cantidad
          : suma,
      0,
    );
    maximo = Math.max(maximo, concurrentes);
  });
  return maximo;
}

function horariosSeSuperponen(primero: GrupoExamen, segundo: GrupoExamen): boolean {
  return primero.mesas.some((mesaA) => {
    const inicioA = minutosDesdeMedianoche(mesaA.hora);
    if (inicioA === null) return true;
    return segundo.mesas.some((mesaB) => {
      const inicioB = minutosDesdeMedianoche(mesaB.hora);
      return (
        inicioB === null ||
        (inicioA < inicioB + 120 && inicioB < inicioA + 120)
      );
    });
  });
}

export function sugerirAulas(
  grupos: GrupoExamen[],
  alumnos: Record<number, string>,
): Record<string, ResultadoGrupo> {
  const resultados: Record<string, ResultadoGrupo> = {};
  const asignados: GrupoExamen[] = [];
  const capacidadPorAula = new Map(
    aulasExamen.map((aula) => [normalizar(aula.nombre), aula.capacidad]),
  );

  grupos.forEach((grupo) => {
    if (grupo.aulaExistente) {
      resultados[grupo.id] = {
        aula: grupo.aulaExistente,
        capacidadRequerida: requiereAula(grupo, alumnos),
        error: grupo.aulaExistente.includes(' / ')
          ? 'El docente ya tiene más de un aula asignada en esta fecha.'
          : '',
      };
      asignados.push(grupo);
    }
  });

  const porAsignar = grupos
    .filter((grupo) => !grupo.aulaExistente)
    .map((grupo) => ({ grupo, requerida: requiereAula(grupo, alumnos) }))
    .sort((a, b) => (b.requerida ?? Number.POSITIVE_INFINITY) - (a.requerida ?? Number.POSITIVE_INFINITY));

  porAsignar.forEach(({ grupo, requerida }) => {
    if (requerida === null) {
      resultados[grupo.id] = {
        aula: '',
        capacidadRequerida: null,
        error: 'Ingresá alumnos y verificá la hora de cada mesa.',
      };
      return;
    }

    const candidatas = aulasExamen
      .filter((aula) => aula.capacidad !== null && aula.capacidad >= requerida)
      .sort((a, b) => (a.capacidad ?? 0) - (b.capacidad ?? 0));
    const estaDisponible = (candidata: AulaExamen) => {
      const yaAsignados = asignados.filter(
        (otro) => normalizar(resultados[otro.id]?.aula ?? '') === normalizar(candidata.nombre),
      );
      return yaAsignados.every((otro) => !horariosSeSuperponen(grupo, otro));
    };
    const aulaReutilizable = aulasExamen.find(
      (candidata) =>
        candidata.capacidad !== null &&
        candidata.capacidad >= requerida &&
        asignados.some(
          (otro) => normalizar(resultados[otro.id]?.aula ?? '') === normalizar(candidata.nombre),
        ) &&
        estaDisponible(candidata),
    );
    const aula = aulaReutilizable ?? candidatas.find(estaDisponible);

    resultados[grupo.id] = {
      aula: aula?.nombre ?? '',
      capacidadRequerida: requerida,
      error: aula
        ? ''
        : candidatas.length
          ? 'No hay un aula libre durante las dos horas del examen.'
          : 'No hay un aula con capacidad conocida suficiente.',
    };
    if (aula) asignados.push(grupo);
  });

  return resultados;
}

export function validarAulaGrupo(
  grupo: GrupoExamen,
  aula: string,
  grupos: GrupoExamen[],
  resultados: Record<string, ResultadoGrupo>,
  alumnos: Record<number, string>,
) {
  const aulaInfo = aulasExamen.find((item) => normalizar(item.nombre) === normalizar(aula));
  const requerida = requiereAula(grupo, alumnos);
  if (!aulaInfo || aulaInfo.capacidad === null) return 'El aula no tiene una capacidad registrada.';
  if (requerida === null) return 'Ingresá alumnos y verificá la hora de cada mesa.';
  if (aulaInfo.capacidad < requerida) {
    return `El aula admite ${aulaInfo.capacidad} y se necesitan ${requerida} lugares.`;
  }
  const conflicto = grupos.find(
    (otro) =>
      otro.id !== grupo.id &&
      normalizar(resultados[otro.id]?.aula ?? '') === normalizar(aula) &&
      horariosSeSuperponen(grupo, otro),
  );
  return conflicto ? 'Ese aula ya está asignada a otro examen que se superpone.' : '';
}
