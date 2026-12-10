import { createHash } from 'crypto';
import type { MesaExamen } from '@/lib/mesas-examenes';
import { obtenerTokenMicrosoft } from '@/lib/microsoft-auth';

const GRAPH = 'https://graph.microsoft.com/v1.0';

interface SharePointWorkbook {
  driveId: string;
  itemId: string;
  name: string;
}

interface TablaExcel {
  name: string;
  address: string;
  values: unknown[][];
  text?: string[][];
}

function normalizarEncabezado(valor: unknown) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleUpperCase('es');
}

function comoTexto(valor: unknown) {
  if (valor === null || valor === undefined) return '';
  return String(valor).trim();
}

function shareId(link: string) {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new Error('Pegá un enlace válido del archivo de SharePoint.');
  }
  if (!['https:'].includes(url.protocol) || !/(^|\.)sharepoint\.com$/i.test(url.hostname)) {
    throw new Error('El enlace debe pertenecer a SharePoint de la organización.');
  }
  return `u!${Buffer.from(link, 'utf8').toString('base64url')}`;
}

async function graph<T>(
  token: string,
  path: string,
  options: RequestInit = {},
  sessionId?: string,
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (sessionId) headers.set('workbook-session-id', sessionId);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${GRAPH}${path}`, { ...options, headers, cache: 'no-store' });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { error?: { message?: string; code?: string } }
      | null;
    const description = payload?.error?.message;
    throw new Error(
      description
        ? `Microsoft Graph: ${description}`
        : `Microsoft Graph respondió con el estado ${response.status}.`,
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function resolverLibro(token: string, link: string): Promise<SharePointWorkbook> {
  const id = shareId(link);
  const item = await graph<{
    id?: string;
    name?: string;
    parentReference?: { driveId?: string };
  }>(token, `/shares/${encodeURIComponent(id)}/driveItem`);
  const driveId = item.parentReference?.driveId;
  if (!item.id || !driveId || !item.name?.toLocaleLowerCase().endsWith('.xlsx')) {
    throw new Error('El enlace no apunta a un archivo Excel .xlsx de SharePoint.');
  }
  return { driveId, itemId: item.id, name: item.name };
}

function indiceColumna(columna: string) {
  return columna.split('').reduce((resultado, letra) => resultado * 26 + letra.charCodeAt(0) - 64, 0);
}

function letraColumna(indice: number) {
  let resultado = '';
  let numero = indice;
  while (numero > 0) {
    const resto = (numero - 1) % 26;
    resultado = String.fromCharCode(65 + resto) + resultado;
    numero = Math.floor((numero - 1) / 26);
  }
  return resultado;
}

function datosDeRango(tabla: TablaExcel) {
  const coincidencia = tabla.address.match(/!\$?([A-Z]+)\$?(\d+):\$?[A-Z]+\$?\d+$/i);
  if (!coincidencia) throw new Error('No se pudo determinar la ubicación de la tabla en la hoja.');
  const inicioColumna = indiceColumna(coincidencia[1].toUpperCase());
  const filaEncabezados = Number(coincidencia[2]);
  const encabezados = tabla.text?.[0] ?? tabla.values[0]?.map(comoTexto) ?? [];
  const indices = new Map(
    encabezados.map((encabezado, indice) => [normalizarEncabezado(encabezado), indice]),
  );
  const requeridos = ['DIA', 'HORA', 'AULA', 'ASIGNATURA', 'DOCENTE TITULAR', 'DOCENTE ADJUNTO'];
  const faltantes = requeridos.filter((encabezado) => !indices.has(encabezado));
  if (faltantes.length) {
    throw new Error(`No encontré estas columnas en la tabla: ${faltantes.join(', ')}.`);
  }

  const obtener = (fila: unknown[], indice: number) => comoTexto(fila[indice]);
  const filas: MesaExamen[] = tabla.values.slice(1).map((fila, rowIndex) => {
    const texto = tabla.text?.[rowIndex + 1] ?? fila.map(comoTexto);
    const leer = (nombre: string) => obtener(texto, indices.get(nombre)!);
    return {
      rowIndex,
      fecha: leer('DIA'),
      hora: leer('HORA'),
      aula: leer('AULA'),
      asignatura: leer('ASIGNATURA'),
      carrera: leer('CARRERA') || '',
      titular: leer('DOCENTE TITULAR'),
      adjunto: leer('DOCENTE ADJUNTO'),
      fingerprint: createHash('sha256').update(JSON.stringify(fila)).digest('hex'),
    };
  });
  return {
    filas,
    indices,
    filaEncabezados,
    columnaInicio: inicioColumna,
    hoja: tabla.address.split('!')[0].replace(/^'/, '').replace(/'$/, '').replace(/''/g, "'"),
  };
}

async function abrirSesion(token: string, libro: SharePointWorkbook) {
  const respuesta = await graph<{ id?: string }>(
    token,
    `/drives/${encodeURIComponent(libro.driveId)}/items/${encodeURIComponent(libro.itemId)}/workbook/createSession`,
    { method: 'POST', body: JSON.stringify({ persistChanges: true }) },
  );
  if (!respuesta.id) throw new Error('Microsoft Graph no devolvió una sesión válida para el libro.');
  return respuesta.id;
}

async function leerTabla(token: string, libro: SharePointWorkbook, sessionId: string) {
  const prefijo = `/drives/${encodeURIComponent(libro.driveId)}/items/${encodeURIComponent(libro.itemId)}/workbook`;
  const tablas = await graph<{ value: Array<{ name: string }> }>(
    token,
    `${prefijo}/tables?$select=name`,
    {},
    sessionId,
  );
  const nombreTabla = tablas.value.find((tabla) => tabla.name === 'Tabla1')?.name;
  if (!nombreTabla) throw new Error('No encontré la tabla `Tabla1` del archivo de referencia.');
  const tabla = await graph<TablaExcel>(
    token,
    `${prefijo}/tables/${encodeURIComponent(nombreTabla)}/range`,
    {},
    sessionId,
  );
  return { ...datosDeRango(tabla), prefijo };
}

export async function cargarMesasDesdeExcel(link: string) {
  const token = await obtenerTokenMicrosoft();
  const libro = await resolverLibro(token, link);
  const sessionId = await abrirSesion(token, libro);
  try {
    const tabla = await leerTabla(token, libro, sessionId);
    return { nombre: libro.name, mesas: tabla.filas };
  } finally {
    await graph(
      token,
      `/drives/${encodeURIComponent(libro.driveId)}/items/${encodeURIComponent(libro.itemId)}/workbook/closeSession`,
      { method: 'POST' },
      sessionId,
    );
  }
}

export async function guardarAulasEnExcel(
  link: string,
  cambios: Array<{ rowIndex: number; aula: string; fingerprint: string }>,
) {
  if (!cambios.length) throw new Error('No hay aulas nuevas para guardar.');
  const token = await obtenerTokenMicrosoft();
  const libro = await resolverLibro(token, link);
  const sessionId = await abrirSesion(token, libro);
  try {
    const tabla = await leerTabla(token, libro, sessionId);
    const filasAula = new Map(
      tabla.filas.map((fila) => [fila.rowIndex, fila] as const),
    );
    const actualizaciones = cambios.map((cambio) => {
      const actual = filasAula.get(cambio.rowIndex);
      if (!actual || actual.fingerprint !== cambio.fingerprint) {
        throw new Error('El Excel cambió después de cargarlo. Volvé a cargar la mesa antes de guardar.');
      }
      if (actual.aula) {
        throw new Error(`La fila ${cambio.rowIndex + 2} ya tiene un aula. Se protegió ese valor.`);
      }
      if (!cambio.aula.trim()) throw new Error('No se puede guardar una asignación sin aula.');
      return cambio;
    });

    const indiceAula = tabla.indices.get('AULA');
    if (indiceAula === undefined) throw new Error('No encontré la columna AULA en la tabla.');
    const columna = letraColumna(tabla.columnaInicio + indiceAula);
    const itemPath = `/drives/${encodeURIComponent(libro.driveId)}/items/${encodeURIComponent(libro.itemId)}`;
    const requests = actualizaciones.map((cambio, indice) => ({
      id: String(indice + 1),
      method: 'PATCH',
      url: `${itemPath}/workbook/worksheets/${encodeURIComponent(tabla.hoja)}/range(address='${columna}${tabla.filaEncabezados + cambio.rowIndex + 1}')`,
      headers: { 'Content-Type': 'application/json', 'workbook-session-id': sessionId },
      body: { values: [[cambio.aula.trim()]] },
    }));

    for (let inicio = 0; inicio < requests.length; inicio += 20) {
      const lote = requests.slice(inicio, inicio + 20);
      const respuesta = await graph<{ responses: Array<{ id: string; status: number }> }>(
        token,
        '/$batch',
        { method: 'POST', body: JSON.stringify({ requests: lote }) },
      );
      const fallas = respuesta.responses.filter((resultado) => resultado.status < 200 || resultado.status >= 300);
      if (fallas.length) {
        const guardadas = inicio + lote.length - fallas.length;
        throw new Error(
          guardadas
            ? `Se guardaron ${guardadas} aulas; Microsoft rechazó parte del resto. Recargá el Excel para verificar lo aplicado.`
            : 'Microsoft no pudo escribir las aulas en el Excel.',
        );
      }
    }

    return { archivo: libro.name, cantidad: actualizaciones.length };
  } finally {
    await graph(
      token,
      `/drives/${encodeURIComponent(libro.driveId)}/items/${encodeURIComponent(libro.itemId)}/workbook/closeSession`,
      { method: 'POST' },
      sessionId,
    );
  }
}
