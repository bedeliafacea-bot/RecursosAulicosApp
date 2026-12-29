# Recursos Áulicos | Bedelía - Universidad Adventista del Plata (UAP)

Sistema integral de control de becarios (Plan Becuap), cronogramas áulicos, plano secundario en tiempo real, reserva de recursos especiales, gestión de oficina y balance de caja.

Migrado desde Google Apps Script a **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS** y **Supabase** (PostgreSQL + Auth + Realtime).

---

## 🚀 Tecnologías

- **Framework**: [Next.js 15](https://nextjs.org/) con React 19 y App Router
- **Base de Datos & Auth**: [Supabase](https://supabase.com/) (PostgreSQL con RLS y Realtime WebSockets)
- **Estilos**: Tailwind CSS con paleta institucional UAP (`#003C71`)
- **Iconografía**: [Lucide React](https://lucide.dev/)

---

## 📁 Estructura del Proyecto

```text
├── src/
│   ├── app/
│   │   ├── (auth)/login/       # Pantalla de acceso institucional
│   │   ├── (dashboard)/        # Vistas principales del sistema
│   │   │   ├── alumnos/        # 7 sub-vistas Becuap + Planillas A4
│   │   │   ├── cumpleanos/     # Agenda de cumpleaños con contacto
│   │   │   ├── facturacion/    # Cierre de caja y recibos
│   │   │   ├── oficina/        # Fotocopias por departamento
│   │   │   ├── planosecu/      # Mapa interactivo de aulas en vivo
│   │   │   ├── reservas/       # Matriz IAP/UAP + Equipos especiales
│   │   │   └── usuarios/       # Panel de control de usuarios y roles
│   │   └── actions/            # Server Actions para mutaciones seguras
│   ├── components/             # Componentes modulares y reutilizables
│   ├── context/                # Contextos globales (Auth, Alertas en vivo)
│   └── lib/                    # Clientes de Supabase y tipos TypeScript
├── supabase/
│   ├── schema.sql              # Esquema DDL con 14 tablas, triggers y RLS
│   └── migrations/             # Cambios incrementales de base de datos
├── scripts/
│   ├── migrate-from-csv.ts     # Ingesta masiva desde archivos CSV
│   └── set-user-password.ts    # Utilidad para cambiar claves de usuarios
├── datos_csv/                  # Archivos CSV exportados desde Google Sheets
└── proyectoviejo/              # Código legacy (11 archivos .html + Codigo.gs)
```

---

## 🛠️ Instalación y Uso

1. Clonar el repositorio e instalar dependencias:
   ```bash
   npm install
   ```

2. Configurar variables de entorno en `.env.local`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=tu-clave-anon
   SUPABASE_SERVICE_ROLE_KEY=tu-clave-service-role
   ```

### Respaldo mensual en ZIP

El módulo **Respaldo mensual** está disponible solo para administradores y no requiere
integrar Google Drive. Permite elegir un mes y las tablas operativas que se incluirán.
Genera un ZIP local con `manifest.json` y un archivo JSON por tabla; puedes guardarlo en
tu equipo y subirlo manualmente a Drive.

Las tablas mensuales disponibles son `jornadas_becuap`, `horarios_pactados`, `fotocopias`,
`pagos_efectivo`, `reservas_especiales` y `cierres_caja`. Los alumnos, evaluaciones,
catálogos y reservas semanales (`reservas_matriz`, que no tiene fecha mensual) no se
incluyen.

La pantalla permite cargar un ZIP anterior para consultar sus datos sin modificarlos. Si
quieres limpiar Supabase después de haber guardado el ZIP en Drive, cárgalo en la aplicación,
marca la confirmación y usa el botón de limpieza separado. El servidor solo borra filas
incluidas en el ZIP que coincidan exactamente con los registros actuales; si fueron
modificadas o ya no existen, detiene la limpieza.

Para habilitar la limpieza, aplicar una sola vez
`supabase/migrations/20261021_monthly_backup_cleanup.sql` en Supabase. Generar y consultar
ZIPs no requieren esa migración.

### Planificación mensual de horas pactadas

La pestaña **Pactar Horarios** permite cargar los horarios previstos de un alumno en
Supabase, verlos en un almanaque y sumar las horas planificadas según su meta mensual.
El saldo se calcula únicamente a partir de horarios pactados en meses consecutivos:
los excesos reducen la meta del mes siguiente y las horas faltantes se agregan como
pendientes de planificación. No modifica ni consulta las jornadas realmente trabajadas.

Al guardar, se reemplaza el cronograma completo de ese alumno para el mes seleccionado.
Para habilitar el guardado atómico, aplicar una sola vez
`supabase/migrations/20261021_replace_monthly_pact_schedule.sql` en Supabase. La pantalla
de lectura de los horarios existentes no requiere esta migración.

### Retiros de efectivo de Oficina

En **Gestión de Oficina → Pago Efectivo**, los administradores y secretarios pueden
registrar retiros de caja indicando fecha, motivo e importe. El resumen separa los
ingresos por cobros, los retiros y el neto del mes. Para habilitarlo, aplicar una vez
`supabase/migrations/20261022_cash_withdrawals.sql` en Supabase. Los retiros también
se pueden seleccionar en los respaldos mensuales.

### Catálogos académicos para la distribución de aulas

La distribución académica utiliza catálogos separados de los datos operativos:
`profesores_universitarios`, `materias`, `carreras` y `carrera_anios`. La tabla
`materias_carreras_anios` permite asociar una misma materia con varios años o carreras,
incluidos distintos planes de estudio. El padrón `profesores` existente se conserva
para las reservas de recursos y no se mezcla con los docentes universitarios.

Aplicar una sola vez `supabase/migrations/20261103_academic_catalogs.sql` en el SQL Editor
de Supabase. Los usuarios autenticados pueden consultar los catálogos; solo administración
y secretaría pueden gestionarlos. La migración crea las tablas vacías: el prototipo de
distribución todavía no carga ni guarda datos en estos catálogos.

### Registro compartido de Mercado Manual

El registro de Mercado Manual se comparte entre las cuentas de administración y secretaría;
los alumnos conservan sus datos locales. Aplicar una sola vez
`supabase/migrations/20261202_mercado_manual_shared.sql` en el SQL Editor de Supabase.
Al abrir el módulo, cada cuenta de administración o secretaría migra automáticamente sus
registros locales existentes a Supabase. Para que las cargas anteriores del administrador
queden visibles para secretaría, iniciar sesión como administrador en el navegador donde
están esos datos y abrir Mercado Manual una vez; luego secretaría podrá verlos desde su cuenta.

3. Levantar el servidor de desarrollo:
   ```bash
   npm run dev
   ```
   Abrir en el navegador en [http://localhost:3000](http://localhost:3000).

4. Comandos útiles:
   - `npm run migrate:csv`: Migra los datos desde la carpeta `datos_csv/` a Supabase.
   - `npm run migrate:fotocopias`: Sincroniza únicamente fotocopias; se puede volver a ejecutar sin duplicar registros y requiere `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` en `.env.local`.
   - `npm run migrate:fotocopias -- --dry-run`: Valida las fotocopias localmente sin conectarse ni escribir en Supabase.
   - `npx tsx scripts/set-user-password.ts <usuario> <clave>`: Cambia la clave de un usuario.

### Pantalla estática para televisores

Abrir `{origen-de-la-app}/pantalla-bedelia` en el navegador del televisor para mostrar
el logo institucional a pantalla completa, sin iniciar sesión ni controles de navegación.
La imagen se carga desde Cloudinary y necesita conexión a internet.

### Fotos de alumnos

Aplica una vez `supabase/migrations/20261026_student_photos.sql` en el SQL Editor de Supabase.
Luego, en **Alumnos > Mi Ficha / Progreso**, buscá el legajo y seleccioná **Cargar foto**.
Se aceptan imágenes JPG, PNG o WebP de hasta 5 MB. Las fotos se guardan en un bucket
privado; solo administradores y secretarios pueden cargarlas o reemplazarlas.

### Alertas de reservas especiales

Para habilitar las alertas en tiempo real de nuevas reservas especiales, aplica
`supabase/migrations/20261026_special_reservation_alerts.sql` en el SQL Editor de Supabase.
La aplicación también revisa las reservas especiales pendientes de entrega cada 30 segundos
y avisa 15, 10 y 5 minutos antes del primer horario indicado.

Los usuarios con rol alumno también pueden crear reservas en la matriz semanal y reservas
especiales. Solo administración y secretaría pueden modificar reservas existentes, cambiar
estados o registrar entregas/devoluciones. Para habilitar estos permisos, aplica
`supabase/migrations/20261026_student_reservation_permissions.sql` en el SQL Editor de Supabase.

### Aulas para mesas de examen

En **Bedelia Virtual → Asignar aulas · Mesas de examen**, administración y secretaría pueden
conectar una cuenta institucional de Microsoft, pegar el enlace del Excel del período y
revisar las asignaciones por día. Las mesas del mismo día que comparten docente titular o
adjunto se agrupan en una sola aula. La cantidad de alumnos se ingresa manualmente; se
consideran dos horas desde cada inicio para validar capacidad y disponibilidad. Solo se
escriben las celdas vacías de la columna `AULA`; los datos de alumnos no se guardan en el
archivo ni en Supabase. Los espacios sin capacidad informada no se sugieren.

Para habilitar la integración, registrar una aplicación confidencial en Microsoft Entra ID,
agregar las URI de redirección `{origen-de-la-app}/api/microsoft/callback` para desarrollo y
producción, y configurar permisos delegados de Microsoft Graph `Files.ReadWrite.All` y
`User.Read` (con consentimiento administrativo si lo requiere la organización). Guardar
estos valores únicamente en `.env.local`/el almacén de secretos del despliegue:

```env
MICROSOFT_TENANT_ID=organizations
MICROSOFT_CLIENT_ID=
MICROSOFT_CLIENT_SECRET=
MICROSOFT_REDIRECT_URI=http://localhost:3000/api/microsoft/callback
MICROSOFT_TOKEN_ENCRYPTION_KEY=
```

`MICROSOFT_TOKEN_ENCRYPTION_KEY` debe contener una clave Base64 de 32 bytes; se puede generar
localmente con `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
No subir credenciales ni claves al repositorio. La cuenta conectada debe tener permiso de
edición sobre el libro compartido. La aplicación vuelve a comprobar que las filas sigan
iguales y que las celdas `AULA` continúen vacías antes de escribir.
