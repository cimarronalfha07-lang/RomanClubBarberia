# Roman Club Barbería

Web pública y panel para gestionar servicios, reservas, clientes, inventario e ingresos.

React + TypeScript + Vite + Tailwind en `frontend`; Express + MySQL + JWT en `backend`.

## Ejecutar en Windows

1. Inicia MySQL en XAMPP. Apache no es necesario para esta aplicación.
2. Configura `backend/.env` a partir de `.env.example` con tu conexión MySQL y un `JWT_SECRET` aleatorio. Para entrar al panel también debes configurar Gmail y asociar un correo real; consulta «Acceso protegido y recuperación por Gmail» al final.
3. En una terminal PowerShell:

```powershell
cd backend
npm.cmd install
npm.cmd run dev
```

4. En otra terminal:

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Web: http://localhost:5173 · Reservas: `/reservar` · Panel: `/admin/login`.
API: http://localhost:4000/api. Vite redirige `/api` y `/uploads` al backend.
Deja `VITE_API_URL` vacía para usar ese proxy en desarrollo.

## Base de datos

Para una instalación nueva, importa `database/schema.sql` y después `database/seed.sql` desde Workbench o el cliente MySQL. **El esquema elimina las tablas existentes: no lo uses para actualizar una instalación con datos.** No se distribuyen cuentas predeterminadas. Solo con la tabla usuarios vacía, usa `npm run cuenta:crear-admin` con ADMIN_EMAIL, ADMIN_PASSWORD y ADMIN_NOMBRE en el entorno. El primer acceso exige código de correo. Para trasladar el negocio existente, importa su respaldo en lugar de reinstalar el esquema.

Para actualizar una base existente a los cambios de perfiles y manicurismo, desde `backend`:

```powershell
node ../database/migrate-local.mjs
```

Esta migración guarda un respaldo JSON en `backend/.local-backups`, convierte las categorías a `MANICURISMO` y crea `configuracion_sitio` si falta. Conserva tablas y registros existentes.

## Cuentas y agenda

- **Usuario:** cada titular edita sus datos, foto, contraseña, profesión, servicios y jornada.
- **Empleados:** acceso exclusivo de administradores; permite crear cuentas, consultar perfiles y gestionar roles/estado. Los perfiles existentes solo los edita su titular.
- Cada cuenta, incluida la administrativa, consulta y gestiona sus propias citas e ingresos.
- La agenda ofrece vistas de día, semana, mes y todas las fechas. El backend comprueba horarios, servicios y solapamientos.
- Las reservas públicas eligen profesional según los servicios ofrecidos. No se solicita correo, notas ni comentarios al cliente.
- Los cobros se registran al completar una cita. No hay pasarela de pago integrada.

## WhatsApp por usuario

Cada cuenta tiene **Mi WhatsApp**, con su propio QR. Confirmaciones y recordatorios se envían exclusivamente por la sesión del profesional asignado a la cita. Si esa sesión no está conectada, no se utiliza el número de otra cuenta.

Las credenciales se guardan por usuario en `backend/.baileys_auth/usuario-ID` y se recuperan al reiniciar. `WHATSAPP_AUTH_PATH` permite elegir otra carpeta. En producción debe estar en almacenamiento persistente y el backend debe mantenerse activo para ejecutar los recordatorios. No publiques estos archivos ni los incluyas en Git.

La sesión global anterior no se asigna automáticamente a ninguna persona: cada cuenta se vincula una vez con su QR. Será necesario volver a vincular si se cierra la sesión desde WhatsApp, se revoca el dispositivo o se pierde el almacenamiento. No se puede garantizar una vinculación permanente frente a esos eventos.

## Comprobaciones

```powershell
cd frontend
npm.cmd run build
```

```powershell
cd backend
node --test test/workflows.test.js
```

La prueba usa cuentas y reservas temporales en la base configurada, las elimina al terminar y no envía mensajes de WhatsApp. Comprueba permisos, separación entre cuentas, servicios, horarios, reservas concurrentes y que completar una cita no duplique ingresos.

## Recordatorios de WhatsApp

Los avisos son únicamente de **1 hora y 25 minutos**. Se revisan cada 10 segundos y caducan un minuto después de su hora programada. Si una cita se crea cuando el momento del aviso ya pasó, ese aviso se omite. Al reagendar se recalculan; editar otros datos no repite los ya enviados.

Para actualizar una base existente, desde `backend`: `node ../database/migrate-recordatorios.mjs`. El arranque del backend también prepara las nuevas tablas. Los estados reales se registran en `cita_recordatorios`; las antiguas banderas de 1h/20m se conservan por compatibilidad y ya no se usan. No se recuperan avisos vencidos tras una desconexión.

Se conserva temporalmente el contenido de los mensajes de la aplicación en `whatsapp_mensajes`, por usuario, para responder a solicitudes de reintento de descifrado. El contenido no se sirve por la API y se conserva siete días para reintentos de descifrado. Esta conservación es independiente del plazo para enviar una alerta nueva: una alerta vencida sigue sin salir de la cola. Cada envío consulta nuevamente los dispositivos del destinatario y los propios, incluyendo los mensajes al mismo número vinculado. La aceptación de un envío por WhatsApp no garantiza que el destinatario ya lo haya recibido o leído.

## Servicios y cambios de citas

Los servicios no tienen un control de activo/inactivo. El catálogo administrativo incluye todos; la reserva pública solo incluye los que un profesional activo haya seleccionado y que correspondan a su profesión.

Al editar una cita se notifica la actualización por el WhatsApp del profesional. Si cambian fecha u hora, el mensaje muestra el horario anterior y el nuevo y se recalculan los avisos de 1 hora y 25 minutos. Los avisos anteriores aún pendientes se reemplazan. Al cancelar se anulan los recordatorios y se encola un mensaje de cancelación.

Los mensajes de cambios quedan registrados en `cita_notificaciones` y se reintentan cuando la sesión vuelve a estar disponible: hasta el inicio de la cita para una actualización, y durante 24 horas para una cancelación. Los estados diferencian pendientes, enviados y omitidos. La aceptación de un envío no garantiza la entrega al teléfono.

Para una instalación existente, desde `backend` ejecuta `node ../database/migrate-cambios-citas.mjs`. Guarda una copia del catálogo antes de normalizar los servicios existentes y prepara la tabla de avisos. Las pruebas completas se ejecutan con `node --test test/*.test.js`; usan datos temporales y transportes simulados, sin enviar mensajes a clientes.

## Productos, caja y gastos

Se conserva el diseño oscuro y dorado. El menú concentra el trabajo en **Citas**, **Productos** y **Gastos**; el resultado del negocio está integrado en el **Dashboard** del administrador. No hay secciones independientes de Caja ni Resumen. El administrador ve los totales del negocio; cada profesional registra sus ventas y consumos y ve sus propios cobros. Su agenda sigue siendo privada.

1. En **Productos**, indica nombre, categoría y uso: **Se vende y se usa**, **Solo se usa** o **Solo se vende**. Todo se controla por unidades. Configura cuándo avisar, el costo por unidad y, si se vende, su precio. No se solicitan descripción, proveedor ni presentaciones.
2. Al crear un producto, ingresa la **cantidad de compra**: una caja de 100 cuchillas son 100 unidades. La compra se guarda junto con el producto y registra su pago completo, parcial o pendiente. Si todavía no se ha comprado, deja 0. Para compras posteriores usa **Recibir compra**, siempre con cantidad y costo por unidad; se actualiza el costo promedio ponderado.
3. **Vender** registra cobro y salida juntos. **Usar en el local** descuenta el producto y reconoce su costo sin repetir un pago. Las acciones se realizan desde cada tarjeta: los administradores pueden editar y recibir compras; los empleados solo pueden registrar el uso. Crear y archivar productos también es exclusivo del administrador.
4. En **Citas**, abre una cita pendiente y pulsa **Cobrar**. El cobro permite agregar productos al servicio. Una vez completada la cita, **Ver cobro** abre directamente su comprobante con servicios, productos, total y método de pago. El servicio y sus productos se guardan en una sola transacción. Solo puedes cobrar servicios de tu perfil.
5. En **Gastos → Fijos**, configura pagos mensuales como arriendo o sueldos. En **Variables**, registra reparaciones, publicidad y otros gastos puntuales. Estos generan pendientes, no pagos automáticos. Las compras y gastos aceptan abonos; pagar una cuenta no vuelve a crear su gasto. El gasto mensual se reconoce en su periodo aunque se pague después. Dejar de repetirlo conserva los meses anteriores y el actual.
6. En **Gastos → Configurar comisiones**, configura la comisión de cada usuario para los cobros nuevos. `0` significa sin comisión; vacío significa sin configurar. Cada servicio conserva su comisión original. En Gastos, selecciona **Pagar comisión ya generada** para liquidarla: el pago reduce dinero disponible, pero no descuenta otra vez la comisión del resultado. Los sueldos se registran como gastos normales o fijos.

**Dinero y resultado son distintos:** el movimiento neto por método muestra cobros menos pagos del mes, no saldos bancarios. El resultado estimado resta costos de productos vendidos y consumidos, diferencias de inventario, gastos registrados, gastos fijos del periodo aún por registrar y comisiones. Depende de registrar todos los costos y gastos; las comisiones antiguas sin configurar no se inventan ni se recalculan retroactivamente. Los costos de compras y ventas nuevas quedan guardados en sus comprobantes.

Los registros tienen referencias para evitar duplicados y bloqueos transaccionales para impedir existencias negativas. Los productos se archivan únicamente con existencias en cero y conservan su historial. Anular un comprobante exige motivo y restaura existencias solo si sus productos no han tenido movimientos posteriores. Es una corrección del registro, no un reintegro bancario. Las ventas vinculadas a citas conservan su comprobante y no admiten esta anulación independiente.

El backend prepara las tablas y columnas nuevas al arrancar, sin borrar datos. Para guardar además un respaldo explícito de productos, movimientos y servicios antes de actualizar, desde `backend` ejecuta:

```powershell
node ../database/migrate-finanzas.mjs
```

No importes `schema.sql` sobre la base existente: es el esquema de reinstalación limpia. Los movimientos viejos se conservan, pero no se transforman en ingresos o gastos porque carecen de precios y pagos históricos fiables.

Validación: `npm.cmd test` desde `backend` y `npm.cmd run build` desde `frontend`. La prueba de finanzas verifica costos históricos, cantidades por unidad, operaciones concurrentes, pagos parciales, permisos, cobros únicos, transacciones de cita con productos, comisiones y gastos fijos con datos temporales que elimina al terminar.


## Diagnóstico de autoenvíos de WhatsApp

La integración usa `@whiskeysockets/baileys` **7.0.0-rc14**, fijada en las dependencias. Es una release candidate y cambia las sesiones Signal a identificadores LID. El almacén multifichero admite las claves nuevas; se conserva el directorio de cada usuario y se prepara el mensaje completo de la versión actual, con su contexto, antes de guardarlo para reintentos. Los autoenvíos prefieren el LID de la cuenta vinculada.

En **Mi WhatsApp** puedes vincular tu número y consultar el estado de la conexión.


### Flujo simplificado de trabajo

- **Citas:** cobrar servicio + productos en una sola operación. La tarjeta tiene **Cobrar**; dentro del cobro puedes pulsar **+ Producto**; añadir un producto no registra un pago hasta confirmar **Cobrar y completar**. **Ver cobro** abre únicamente el comprobante de la cita seleccionada, con servicios, productos, total y método de pago. Cada profesional consulta solo sus propios cobros, incluido el administrador.
- **Productos:** catálogo, recepción de compras, consumo en el local y conteos. **Ver compras y consumos** conserva comprobantes, abonos de compras y movimientos anteriores. No hay botones para vender en esta sección.
- **Gastos:** dos apartados explícitos, **Fijos** y **Variables**. Los fijos conservan el pago y saldo del mes correspondiente aunque se registren después. Las compras pendientes se pagan desde Productos.
- **Dashboard del administrador:** ingresos del negocio, costos, resultado estimado y obligaciones pendientes, con detalles, comisiones y revisión del efectivo desplegables. La agenda y actividad personal permanecen separadas dentro del Dashboard.

Las rutas antiguas `/admin/caja` y `/admin/negocio` redirigen a Citas/Cobros y al Dashboard, respectivamente. La reorganización conserva los datos financieros existentes.


### Buscador de productos y cuentas de pago

En **Cobrar cita → + Producto**, escribe el nombre del producto y pulsa su resultado para añadirlo. El buscador admite nombres parciales y búsquedas sin tildes, muestra precio y existencias e impide agregar productos agotados o repetidos. También se utiliza al registrar compras y consumos.

En **Citas → Métodos de pago**, el administrador crea y edita **entidad**, **titular** y **número de cuenta**. Los profesionales consultan las cuentas y pueden copiar el número. **Efectivo** es el único método predeterminado, permanece disponible y no se puede editar ni archivar. Los métodos añadidos se utilizan en citas, ventas sin cita, compras, gastos y abonos. Las cuentas se pueden archivar y reactivar sin eliminar sus cobros.

Cada cobro guarda una copia de los datos del método usado. Editar después el titular o número no cambia los comprobantes anteriores. Los registros antiguos conservan su método original, pero los tipos fijos anteriores (Nequi, transferencia, etc.) ya no son opciones para nuevos pagos hasta configurar una cuenta. La preparación del backend amplía las columnas de métodos sin borrar los registros existentes.

El Dashboard muestra cuatro cifras del mes (ingresos, costos y gastos, resultado estimado y por pagar), seguidas de la actividad personal, próximas citas, servicios más vendidos y alertas de inventario. El filtro de mes y año utiliza los selectores del sistema. La configuración de comisiones está dentro del perfil de cada empleado en Empleados.

En **Mis citas → Ver cobro → Editar cobro**, cada profesional puede corregir los valores de sus servicios, productos y método de pago, indicando el motivo. La cita sigue completada. La corrección conserva la fecha original de los ingresos y pagos, registra el historial anterior y posterior y ajusta el inventario por diferencias, conservando compras posteriores. Al quitar unidades se devuelven a inventario al costo histórico; al agregar unidades se utiliza el costo actual. Las comisiones usan el porcentaje guardado al cobrar (para registros anteriores se deriva de su importe cuando es posible); una corrección que dejaría comisiones ya liquidadas sin respaldo se rechaza. No se envían avisos de reserva ni se transfieren o devuelven fondos desde esta corrección.

En **Gastos**, las dos opciones principales son **Gastos fijos** (pagos que se repiten cada mes) y **Gastos variables** (gastos ocasionales). Las compras se registran desde la tarjeta del producto, con **Recibir compra**. No hay revisión diaria de efectivo en la interfaz.

**Imprimir resumen**, disponible en Dashboard y Gastos para el administrador, permite elegir **Día**, **Semana** (lunes a domingo) o **Mes**, incluidos periodos anteriores. La vista de impresión incluye ingresos por servicios y productos, costos, gastos fijos y variables, compras, pagos y saldos registrados pendientes al consultar. Permite imprimir o guardar PDF. Los gastos fijos se distribuyen por los días del periodo para los reportes diarios y semanales; el mes completo conserva su importe mensual. Los abonos se muestran en la fecha pagada sin volver a descontar el gasto. El resultado es estimado y el listado de cuentas pendientes muestra los saldos actuales, no un cierre histórico. Solo el administrador puede consultar el resumen del negocio.

### Rendimiento de la página pública

Las páginas administrativas y la reserva se cargan por ruta; la portada no descarga todo el panel. Las fuentes Poppins y Playfair Display se sirven localmente, con las fuentes principales precargadas. Las imágenes estáticas tienen versiones WebP; para regenerarlas desde sus originales ejecuta `npm.cmd run images:optimize` en `frontend`. Las imágenes subidas conservan su original; la portada solicita versiones WebP de 320, 480, 768 o 1280 píxeles con `?w=...`, generadas y almacenadas en `backend/src/uploads/.optimized/`. El servidor invalida esa caché al cambiar el archivo original. La carpeta de uploads debe ser escribible; si una conversión falla se entrega el original.

Para medir, utiliza la compilación de producción: `npm.cmd run build` y después `npm.cmd run preview -- --host 127.0.0.1 --port 4173`. Autoriza los orígenes locales `http://localhost:4173` y `http://127.0.0.1:4173` en `FRONTEND_URL` del backend para probar también reservas y acceso. Con el backend disponible, abre `http://127.0.0.1:4173/` en una ventana sin extensiones y ejecuta Lighthouse en modo móvil. El servidor de desarrollo de `5173` incluye herramientas de desarrollo y no es una medición equivalente a producción. Vite preview sirve para validar localmente; no sustituye al hosting de producción.

Medición local del 26 de noviembre de 2026, Lighthouse 13.6.0, perfil móvil simulado y Chrome sin extensiones, misma URL de producción antes y después: rendimiento **73 → 98**, accesibilidad **94 → 100**, buenas prácticas **100 → 100**, SEO **92 → 100**. LCP **9,0 → 2,3 s**, FCP **2,2 → 1,4 s**, CLS final **0**. Son resultados de laboratorio que dependen del equipo, red y datos; no representan una garantía de la puntuación en otro entorno. Los informes localmente generados están en `backend/.local-backups/lighthouse-before.json` y `lighthouse-final.html`.


### Acceso protegido y recuperación por Gmail

El panel requiere contraseña y código de correo al iniciar una sesión nueva. Una sesión verificada se recuerda en ese navegador hasta 30 días, con un máximo de 7 días sin renovación de actividad. No hay registro público de administradores o empleados: el administrador crea las cuentas. Recibir y confirmar el código demuestra acceso al correo; validar solo el formato del correo no prueba que exista.

- Contraseña nueva: entre 8 y 64 caracteres, mayúscula, minúscula, número y símbolo; sin espacios. Límite adicional de 72 bytes UTF-8 para bcrypt. Se almacena con bcrypt, coste 12. Una contraseña antigua que no cumpla la regla debe reemplazarse al confirmar el primer acceso.
- Código de seis dígitos, criptográficamente aleatorio: 10 minutos, un único uso y máximo cinco errores. Reenvío después de 60 segundos; el nuevo código invalida el anterior. Los códigos de acceso y recuperación son independientes. La base guarda HMAC del código, no el código legible.
- Recuperación: «He olvidado mi contraseña» → correo → código → contraseña nueva. Verificar el código genera una autorización opaca de cinco minutos, de un solo uso, exclusiva para restablecer esa cuenta. No inicia sesión automáticamente.
- Límites persistentes en MySQL por cuenta e IP, además del límite global del acceso. Reiniciar Node no borra los contadores persistentes. Recuperación responde igual para cuentas existentes e inexistentes y no espera la entrega SMTP para responder.
- Acceso corto de 15 minutos en cookie HttpOnly, renovado automáticamente mediante una credencial opaca persistente y revocable. El token no se entrega a JavaScript ni se guarda en localStorage. Cambiar contraseña, correo, desactivar la cuenta o cerrar sesión invalida las sesiones anteriores. Cerrar sesión afecta también otros dispositivos de esa cuenta.
- CORS admite exclusivamente los orígenes declarados en FRONTEND_URL; ya no acepta cualquier dominio vercel.app. Las escrituras autenticadas por cookie exigen Origin autorizado para prevenir CSRF. Las pruebas y clientes internos que usan Bearer también verifican versión de sesión, firma, emisor, destinatario y caducidad.
- Cambiar correo en Usuario exige contraseña actual y vuelve a solicitar acceso y código al nuevo correo. Las nuevas cuentas se verifican al entrar. Si alguien configura un correo equivocado, no obtiene acceso al panel sin recibir el código.
- Migración aditiva al arrancar: usuarios.auth_version, usuarios.email_verified_at, auth_codigos, auth_limites y auth_sesiones. No se recrea ni vacía la base de datos. Se eliminan códigos vencidos de más de un día y contadores antiguos al arrancar.
- Helmet protege las respuestas del backend, se limitan los cuerpos JSON y subidas, y Vercel añade cabeceras contra inclusión en marcos, interpretación de tipos incorrectos y objetos incrustados. La política CSP no restringe scripts todavía porque la impresión financiera utiliza contenido en iframe con scripts propios.

**Configurar Gmail localmente**

1. En la cuenta de Google que enviará los códigos, activa la verificación en dos pasos y genera una contraseña de aplicación: https://myaccount.google.com/apppasswords. No uses la contraseña habitual del Gmail.
2. En una terminal abierta en backend, ejecuta `npm.cmd run correo:configurar`. Solicita el Gmail remitente y la contraseña de aplicación con entrada oculta, respalda .env en .local-backups, guarda SMTP_HOST/PORT/SECURE/USER/PASSWORD/FROM en .env y verifica conexión/autenticación SMTP **sin enviar mensajes**. Los archivos privados están excluidos de Git. El asistente toca server.js para recargar nodemon; con npm start hay que reiniciar el backend.
3. Para la cuenta administrativa inicial que usaba un correo de prueba, ejecuta `npm.cmd run cuenta:correo`: introduce el correo administrativo anterior y el nuevo correo real. Es una herramienta local con acceso a la base, sin endpoint público de configuración. Conserva la contraseña, revoca sesiones y exige verificar el nuevo correo al entrar.
4. Abre /admin/login y prueba «He olvidado mi contraseña». Solo esta acción envía el correo. Comprueba también spam. Después de guardar la contraseña nueva, vuelve a iniciar sesión; se enviará el código de acceso.
5. `npm.cmd run correo:verificar` permite revisar SMTP sin enviar mensajes. No compartas contraseñas de aplicación en el chat ni las incluyas en capturas, logs, repositorios o frontend.

**Configuración al publicar**

Usa HTTPS en frontend y API, NODE_ENV=production (activa cookie Secure), JWT_SECRET aleatorio de al menos 32 caracteres y FRONTEND_URL con los dominios exactos. El servidor rechaza secretos de ejemplo. Preferir frontend y API bajo el mismo sitio; si van en sitios distintos, configurar COOKIE_SAME_SITE=none y considerar que algunos navegadores bloquean cookies de terceros. TRUST_PROXY_HOPS se configura solo con la cantidad real de proxies conocidos; no se confía indiscriminadamente en X-Forwarded-For. Vercel aplica las cabeceras de frontend/vercel.json; en otros hosts deben reproducirse. La base, sus credenciales y las copias de seguridad deben mantenerse fuera del acceso público y usar un usuario MySQL exclusivo con permisos limitados; el root vacío de XAMPP sirve solo en este entorno local. Restringe SMTP y acceso de administración de la infraestructura. No es una certificación ni una auditoría de penetración del despliegue final; revisar estas condiciones con los dominios y hosting reales antes de entregar.

Pruebas: `npm.cmd test` en backend incluye códigos vencidos/reutilizados, intentos incorrectos, actualización obligatoria de contraseña antigua, recuperación y revocación de sesión, cierre de sesión, CSRF, exclusión de orígenes no autorizados y limitación persistente. Utiliza cuentas temporales y transporte de correo inyectado: no envía mensajes reales. `npm.cmd run build` en frontend valida TypeScript y producción. Dependencias actualizadas para resolver los avisos del registro al implementar este flujo (incluidos bcrypt 6, multer 2, Vite 7 y React Router 7); nodemon usa una versión corregida de minimatch mediante override.


### Sesión recordada en el mismo navegador

Después de confirmar contraseña y código, el panel vuelve a abrir sin pedirlos mientras la sesión del navegador siga vigente. También convierte automáticamente las sesiones verificadas que estaban abiertas antes de este cambio. Visitar /admin/login con una sesión válida lleva al panel. Cerrar una pestaña o reiniciar el navegador no cierra la sesión; borrar sus cookies, usar incógnito, cambiar de navegador o dispositivo requiere un ingreso nuevo con código.

El acceso JWT dura 15 minutos y se almacena en cookie HttpOnly. Una segunda cookie HttpOnly, limitada a /api/auth, guarda una credencial opaca de renovación. MySQL solo guarda sus hashes HMAC; nunca guarda el secreto legible. La sesión tiene un límite absoluto de 30 días y expira si pasan 7 días sin renovar actividad. La cookie de renovación caduca al vencer el menor de esos dos límites; cada renovación amplía el límite de inactividad sin mover la fecha absoluta. Axios renueva al recibir un 401 y reintenta la petición una sola vez; las peticiones concurrentes comparten la renovación dentro de la pestaña. No se usan tareas de fondo para prolongar sesiones cuando la aplicación está cerrada.

POST /auth/refresh rota la credencial de renovación; hay una tolerancia de 10 segundos para solicitudes simultáneas de varias pestañas, que reciben el mismo sucesor. Fuera de esa ventana, reutilizar una credencial retirada revoca la sesión de ese dispositivo, incluidos sus JWT aún vigentes. El sucesor se deriva con HMAC y clave del servidor, evitando guardar secretos recuperables. Se consultan estado, permisos y versión actual del usuario y la sesión en el servidor. Cookie Secure se activa con NODE_ENV=production; SameSite y verificación estricta de Origin también protegen la renovación, incluso cuando la cookie de acceso ya venció.

Cambiar contraseña/correo o desactivar la cuenta invalida accesos y renovaciones por la versión de seguridad de la cuenta. Cerrar sesión revoca las sesiones de todos los dispositivos y borra ambas cookies del navegador. Si falla la red, no se borran las credenciales recordadas. Las filas de sesión vencidas se limpian al arrancar, después de un día de retención. La persistencia no representa una garantía contra todo ataque: el despliegue final sigue necesitando HTTPS, configuración correcta del proxy, protección de secretos y equipos confiables.

Pruebas de sesiones: recuperación usando únicamente la cookie persistente, expiración de la ventana de inactividad y duración absoluta, rotación, varias solicitudes concurrentes, reutilización de credenciales retiradas, revocación inmediata, aislamiento de otros dispositivos, migración de una sesión ya verificada y bloqueo CSRF de renovación sin Origin autorizado. Estas pruebas usan cuentas temporales y no envían correos reales.


### Refuerzo de privacidad, archivos y configuración de producción

La reserva pública autocompleta el nombre al introducir documento y teléfono registrado. Se retiró la antigua consulta GET /api/clientes/public/:documento; POST /api/clientes/public/autocompletar exige ambos datos y devuelve únicamente el nombre cuando coinciden. No devuelve el teléfono, identificadores internos ni historial. Un documento solo no permite consultar datos personales. Registrar una reserva pública conserva la ficha existente del cliente; los datos aportados quedan en la cita y los cambios de ficha se realizan desde el panel autorizado. Los clientes siguen reservando sin crear cuenta ni introducir correo electrónico.

Las reservas tienen límite de 20 intentos por IP cada 15 minutos. La API aplica un límite general de 300 solicitudes por minuto; los límites de autenticación siguen siendo adicionales y persistentes. Los datos de nombre/documento/teléfono se validan antes de crear reservas; las consultas públicas de disponibilidad aceptan identificadores y fechas válidos, con rangos de hasta 93 días. Una reserva admite hasta 20 servicios. Estos límites reducen abuso y no sustituyen protección de infraestructura o verificación de identidad del cliente.

Las imágenes subidas se reciben en memoria con un límite de 5 MB, se decodifican realmente con Sharp y se comprueba el formato, número de cuadros y máximo de 20 millones de píxeles. Se reescriben como WebP, se eliminan metadatos y se limita la dimensión a 2400 px, antes de publicarlas. El nombre es un UUID generado por el servidor: se ignora el nombre original. Se rechazan HTML/SVG disfrazados, contenido corrupto y formatos que no coincidan con el MIME declarado. Las subidas requieren los permisos de la ruta y están limitadas a 40 intentos por cuenta cada 15 minutos. Los formularios rechazados eliminan su imagen recién procesada. Los archivos antiguos no se modifican.

Los errores de la API incluyen un identificador X-Request-ID. Los fallos internos se registran con ese identificador, tipo y código de error, evitando volcar consultas SQL, parámetros o credenciales. JSON inválido recibe 400 y un cuerpo demasiado grande 413. La protección de Origin se aplica a escrituras con cookies incluso si se añade una cabecera Authorization.

El entorno local de esta instalación se cambió a una cuenta MySQL propia con contraseña aleatoria, restringida a la base de Roman Club. Tiene SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX y REFERENCES; no puede consultar las cuentas internas de MySQL, administrar usuarios ni acceder a otras bases. Los permisos de esquema permiten las migraciones aditivas del arranque. La configuración anterior se respaldó en backend/.local-backups; .env y las copias no se incluyen en Git. Al crear otro entorno, provisionar una cuenta equivalente o separar las migraciones de la cuenta de ejecución según el hosting.

El servidor con NODE_ENV=production rechaza DB_USER=root, contraseña MySQL vacía, correo incompleto, rutas de almacenamiento inseguras y FRONTEND_URL sin orígenes HTTPS exactos. TRUST_PROXY_HOPS debe corresponder a una cantidad real de proxies conocidos entre 1 y 5. Esta validación no verifica por sí sola certificados, firewall, copias externas o reglas del hosting; la revisión del despliegue final sigue pendiente hasta definir esa infraestructura.

`test/refuerzo-seguridad.test.js` verifica privacidad de clientes, preservación de fichas en reservas públicas, permisos del panel, rechazo de imágenes falsas, eliminación de metadatos, limpieza de archivos rechazados, límites de reserva/tamaño y configuración de producción. Las cuentas y reservas son temporales, no hay cuentas reales de WhatsApp vinculadas a los profesionales de prueba y no se envían correos reales.


El autocompletado acepta el teléfono colombiano local de 10 dígitos o el mismo número con +57, ignora espacios y separadores de teléfono y limita consultas por IP y documento de forma persistente (30 por IP y 10 por documento cada 15 minutos). Una combinación incorrecta y un documento inexistente producen la misma respuesta. Los dos datos se envían por POST para que no aparezcan en la URL. No equivale a verificar la identidad del cliente y no concede acceso a historial ni permite modificar la ficha. El formulario solicita documento y teléfono antes del nombre, consulta al salir de esos campos, descarta respuestas de consultas anteriores si cambian los datos y conserva la posibilidad de escribir el nombre manualmente cuando no coinciden o falla la conexión. No se requiere correo ni código adicional para reservar.


### Comprobaciones de limpieza del código

`npm.cmd run check` en frontend ejecuta TypeScript con noUnusedLocals y noUnusedParameters activados. La compilación de producción también exige estas comprobaciones. En backend, `npm.cmd run check` ejecuta ESLint para detectar variables/importaciones sin uso, referencias indefinidas y errores de sintaxis en código, scripts y pruebas. Los parámetros de callbacks necesarios por posición o por Express se conservan con prefijo _ cuando no se utilizan.

El análisis de archivos, exportaciones y dependencias se puede repetir con `npm.cmd exec --yes --package=knip@5 -- knip --no-progress` dentro de cada carpeta. backend/knip.json reconoce powershell como comando del sistema utilizado por el asistente local de correo. No se ignoran archivos de la aplicación para ocultar hallazgos.

Los horarios del formulario público y del selector del panel comparten frontend/src/utils/horario.ts. El origen del backend se define una vez en services/api.ts. PanelFinanciero.tsx utiliza el motor financiero por propietarios compartido por dashboard y reportes. FinancePage.tsx concentra el registro de gastos e inventario. Se eliminaron el formulario DirectoModal no utilizado y clientes HTTP sin llamadas desde el frontend; se conservan las rutas de API, migraciones y almacenamiento histórico que siguen teniendo función o pruebas de compatibilidad.

Las imágenes originales se conservan una sola vez en frontend/assets/originals. `npm.cmd run images:optimize` genera los WebP en frontend/public/img; los PNG originales ya no se copian al sitio compilado. resolveImg mantiene la traducción de las rutas PNG antiguas a sus WebP para los datos existentes. La configuración fuente de Vite es frontend/vite.config.ts: sus scripts la seleccionan expresamente y TypeScript deja sus declaraciones generadas en node_modules/.cache, no junto al código fuente.


### Actualizaciones en tiempo real

El frontend mantiene un canal SSE por pestaña visible. `/api/eventos` exige la autenticación habitual; `/api/eventos/public` solo avisa de cambios de agenda y contenido público. Los mensajes contienen temas de actualización, nunca nombres, documentos, teléfonos, importes ni credenciales. Las pantallas vuelven a consultar sus APIs con los mismos permisos y filtros. Los avisos solo se emiten tras respuestas exitosas de las operaciones; no se emiten para consultas ni para autocompletar clientes.

Los avisos se agrupan durante 350 ms y actualizan listas y resúmenes en segundo plano. Los formularios permanecen montados y conservan sus borradores. Las consultas obsoletas se descartan al cambiar filtros; los cambios recibidos durante una consulta se agrupan para una lectura posterior. Los informes financieros y el dashboard usan transacciones de lectura para no combinar totales de momentos diferentes. La disponibilidad vuelve a comprobarse y no borra los datos escritos si el horario deja de estar disponible; el servidor conserva la validación final de horarios, existencias y comisiones.

Hay reconexión con espera progresiva, sincronización al conectar o volver a una pestaña y una comprobación de respaldo cada 60 segundos mientras esté visible. Las pestañas ocultas cierran su canal. Una interrupción de red conserva formularios y datos cargados; el panel indica si no puede actualizarse. El canal privado vuelve a comprobar la sesión cada 25 segundos y se renueva como máximo cada 10 minutos usando las cookies y el flujo de sesión recordada existentes.

El envío inmediato usa un bus en memoria para la instancia actual del backend; no agrega dependencias, tablas ni historial de eventos. Al desplegar varias réplicas habría que compartir el bus (por ejemplo, con un broker); la comprobación de respaldo sigue recuperando cambios aunque un aviso no llegue. El proxy de producción debe permitir `text/event-stream` sin almacenar la respuesta en búfer. HTTP/2 evita el límite de conexiones de múltiples pestañas en HTTP/1.1.

Validación: pruebas SSE de permisos, ausencia de datos privados, fallos sin aviso, reconexión y revocación; suite completa del backend; compilación del frontend; prueba visual con dos pestañas y datos aislados, incluida desconexión con un gasto a medio escribir. No se envían correos ni WhatsApp de prueba.


### Centro de notificaciones del panel

El menú Notificaciones y la campana del encabezado muestran avisos persistentes, contador de pendientes de leer, filtros por categoría, historial paginado de 20 elementos y lectura individual o conjunta. Marcar como leído no paga gastos, no cobra servicios y no modifica las citas. Los empleados consultan únicamente sus avisos; el administrador también recibe los del equipo, inventario y gastos. Los avisos de negocio tienen una marca de permiso: dejan de ser visibles si su destinatario pierde el rol de administrador.

Las citas nuevas, modificadas, reagendadas, canceladas y cobradas guardan el aviso del profesional en la misma transacción que la operación. Si esta falla, no quedan notificaciones falsas. Las copias para los administradores se distribuyen desde esos avisos persistentes después del commit; así no se cruzan bloqueos de las cuentas al reservar simultáneamente. Las revisiones periódicas corren cada 15 segundos y también después de cambios del sistema: cita próxima desde 10 minutos antes, inicio durante sus primeros 10 minutos y cita sin cerrar 15 minutos después de su hora final. No se generan avisos de inicio para horas ya vencidas. Los enlaces abren la fecha y el profesional de la cita.

El administrador recibe stock bajo o agotado según el mínimo de cada producto, próximos vencimientos de gastos fijos a tres días, vencimientos del día, atrasos de meses anteriores y saldos de compras/gastos. Los abonos se descuentan del saldo. Al pagar o reponer existencias se resuelve la alerta. Una mayor urgencia vuelve a marcarla sin leer; no se crea otra copia en cada revisión. La falta de comisión también avisa al dueño y al empleado bloqueado.

Se guarda únicamente el estado de conexión de WhatsApp, sin teléfonos, QR ni credenciales. Los cortes de sesiones ya vinculadas deben durar al menos un minuto para alertar; una sesión nueva aún sin vincular tiene un aviso propio cuando el profesional ya ofrece servicios. Al reconectar se resuelve el aviso. Son notificaciones internas del panel; no añaden envíos a WhatsApp ni correo, sonidos ni permisos de notificaciones del navegador.

El historial leído o resuelto se elimina después de 90 días desde su lectura/resolución; una condición que sigue activa se conserva. La migración aditiva prepara `alertas_panel` y `alertas_whatsapp_estado` al iniciar el backend. No se debe importar `database/schema.sql` sobre una base con datos: ese archivo reinstala el esquema. Las pruebas del centro cubren aislamiento, cambio de rol, lectura, rollback, deduplicación, aumento de urgencia, saldos, resolución y hora colombiana. La validación de esta entrega se ejecutó en una base temporal con el mismo esquema y sin registros del negocio.


### Despliegue completo en Railway

La configuración de producción está en [docs/deploy-railway.md](docs/deploy-railway.md). Se preparó un servicio web con frontend compilado y API bajo el mismo dominio, más MySQL por red privada. Incluye Railpack, healthcheck, volumen para imágenes y WhatsApp y verificaciones en GitHub Actions. No requiere instalar Docker. Hobby requiere correo por HTTPS; el Gmail SMTP local no funciona en ese plan. El build Linux de Railpack y la aceptación en Railway deben validarse antes de entregar.


### Finanzas con dos propietarios

El flujo completo y las fórmulas están en [docs/flujo-sistema.md](docs/flujo-sistema.md). Configurar los propietarios de Barbería y Manicurismo en Empleados antes de registrar movimientos de esas áreas. Los gastos compartidos se atribuyen 50/50, los productos corresponden a su propietario y solo los servicios generan comisión para empleados. Dashboard y Reportes usan `/api/finanzas/panel`, con cortes por día, semana y mes, detalle paginado y exportación del periodo completo. Las migraciones aditivas preparan las columnas de atribución y valoración exacta del inventario; no se debe reinstalar schema.sql sobre una base existente.
