# Despliegue de Roman Club en Railway

## Arquitectura preparada

Un proyecto con **dos servicios**:

| Servicio | Contenido | Red y persistencia |
| --- | --- | --- |
| Roman Club | React compilado + API Express + recordatorios y WhatsApp | Un dominio HTTPS público; volumen `/data`; una réplica |
| MySQL | Base del negocio | Conexión privada desde Roman Club; volumen propio de MySQL |

Railpack instala las dependencias desde los lockfiles de frontend y backend, compila React y publica el paquete junto al backend. Express sirve la web y `/api` bajo el mismo origen. No se usa el servidor de desarrollo de Vite en producción ni se necesita Vercel. Cada actualización en GitHub reconstruye el bundle y la API juntos. Los datos del negocio no forman parte de la imagen.

Railway usa `railway.json`, `railpack.json` y `package.json` desde la **raíz del repositorio**. No poner `/frontend` ni `/backend` como Root Directory para esta opción. El servidor usa `PORT`, escucha en `0.0.0.0` y expone `/healthz` con comprobación de MySQL. En Linux, `deploy/start-railway.mjs` valida la configuración, prepara las carpetas del volumen y abandona privilegios de root usando UID/GID 1000 antes de iniciar Express. Los archivos importados deben pertenecer a ese UID. La configuración `.dockerignore` la utiliza Railpack para excluir secretos y datos locales; no se necesita un Dockerfile ni instalar Docker.

## Correo: condición necesaria para Hobby

**Gmail por SMTP no funciona en Hobby**: Railway limita SMTP al plan Pro o superior. Para Hobby se agregó `EMAIL_PROVIDER=resend`, que usa HTTPS. Se conservó SMTP para el entorno local y otros entornos compatibles.

Para enviar códigos reales a todos los empleados, crear una cuenta del proveedor, verificar un dominio propio con sus registros DNS y generar una API key restringida a envío. Configurar `EMAIL_FROM` como dirección de ese dominio verificado, por ejemplo `acceso@tu-dominio.com`. No usar un Gmail como remitente de Resend ni el remitente de pruebas para entregar al cliente. Los destinatarios del administrador y empleados sí pueden ser Gmail. Desactivar el seguimiento de aperturas/clics de estos correos de seguridad. No compartir claves por chat ni guardarlas en Git.

El correo pendiente no impide arrancar la web pública ni recibir reservas. El acceso al panel y la recuperación conservan la exigencia de códigos y devuelven un error de servicio no disponible cuando falta el proveedor. El arranque registra una advertencia sin secretos. La presencia de las variables no demuestra que el dominio esté verificado o que un mensaje llegue. La prueba real de acceso y recuperación se hace después de configurar el proveedor, con autorización y destinatario acordado.

## Crear los servicios

1. Crear un proyecto y el servicio MySQL desde Railway. Mantener su volumen de datos. No exponer el puerto de MySQL a Internet de forma permanente.
2. En MySQL, crear una base con `utf8mb4` y `utf8mb4_unicode_ci`, o usar la base asignada por Railway. Crear un usuario exclusivo de la aplicación con contraseña aleatoria. La API rechaza `root` en producción.
3. Conectado como administrador de MySQL, conceder únicamente `SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES` sobre la base del negocio al usuario de la aplicación. No conceder permisos globales ni administración de usuarios. CREATE/ALTER/INDEX/REFERENCES son necesarios para las migraciones aditivas del arranque.
4. Crear el servicio Roman Club desde el repositorio de GitHub. Root Directory `/`. Railway detectará Railpack y `railway.json`. No configurar un comando de inicio de Vite ni otro build command.
5. Adjuntar un volumen a Roman Club en `/data`. Se necesitan **ambos volúmenes**, el de MySQL y el de la aplicación. La aplicación rechaza arrancar en Railway si falta el volumen o las rutas persistentes apuntan fuera de él.
6. Generar un dominio público en Roman Club y configurar las variables siguientes antes de publicar. La primera compilación puede completarse aunque el arranque falle hasta terminar la importación y las variables.
7. Mantener una sola réplica, sin suspensión/serverless ni despliegues de varias regiones. WhatsApp, los temporizadores y el bus de eventos de esta versión necesitan una instancia permanente. El volumen también puede implicar una pausa breve durante redeploys.
8. En GitHub se incluye `.github/workflows/ci.yml`: comprueba dependencias, frontend, backend, pruebas con MySQL 8.4 y ensamblado de frontend y backend. En Railway activar **Wait for CI** para que un fallo impida desplegar ese commit. La primera ejecución en GitHub y el build Linux de Railpack siguen pendientes hasta subir los archivos; no se ha usado una cuenta ni un servidor remoto en esta revisión.

## Variables del servicio Roman Club

| Variable | Valor |
| --- | --- |
| `NODE_ENV` | `production` (valor predeterminado del arranque) |
| `TZ` | `America/Bogota` (valor predeterminado del arranque) |
| `DB_HOST` | Dominio privado del servicio MySQL, usando referencia de Railway |
| `DB_PORT` | Puerto interno MySQL, habitualmente `3306` |
| `DB_NAME` | Base de destino importada |
| `DB_USER` | Usuario exclusivo creado para Roman Club |
| `DB_PASSWORD` | Contraseña privada de ese usuario |
| `JWT_SECRET` | Secreto NUEVO y aleatorio de al menos 32 caracteres; preferir 64 caracteres hexadecimales |
| `FRONTEND_URL` | Origen exacto, por ejemplo `https://tu-servicio.up.railway.app`, sin rutas. Al añadir dominio propio, registrar cada origen permitido explícitamente |
| `TRUST_PROXY_HOPS` | `1` para el acceso directo por el proxy de Railway. Revisar si se añade otro proxy |
| `EMAIL_PROVIDER` | `resend` para Hobby |
| `RESEND_API_KEY` | Clave privada de envío del proveedor |
| `EMAIL_FROM` | Dirección del dominio verificado |
| `COOKIE_SAME_SITE` | `lax` (predeterminado): la web y la API comparten origen |
| `UPLOADS_PATH` | `/data/uploads` (predeterminado) |
| `WHATSAPP_AUTH_PATH` | `/data/whatsapp` (predeterminado) |
| `BACKUP_DIR` | `/data/backups` (predeterminado) |
| `BACKUP_KEY_FILE` | `/data/private/backup-recovery.key` (predeterminado) |
| `FRONTEND_DIST_PATH` | `/app/frontend/dist` (predeterminado) |

Railway inyecta `PORT` y `RAILWAY_VOLUME_MOUNT_PATH`; no inventar una ruta de volumen mediante una variable sin adjuntar el volumen real. No configurar `VITE_API_URL`: el bundle de este despliegue usa `/api` en el mismo dominio. Ningún secreto debe tener prefijo `VITE_`, porque esas variables serían públicas.

Se pueden usar referencias como `${{MySQL.RAILWAY_PRIVATE_DOMAIN}}`, ajustando `MySQL` al nombre real del servicio. No reutilizar directamente `MYSQLUSER=root` para la API. Si el proveedor de base exige TLS fuera de la red privada, preparar una configuración TLS con verificación del certificado antes de usar esa conexión; esta configuración está preparada para la red privada de Railway.

## Trasladar la base y las imágenes existentes

**No ejecutar `database/schema.sql`, `seed.sql` ni migraciones locales para trasladar datos reales.** El esquema de reinstalación contiene DROP TABLE. La base actual debe viajar completa: usuarios y hashes, servicios, citas, cobros, productos, gastos y sus relaciones.

1. Antes del corte, crear y verificar un respaldo con los comandos existentes `npm run backup` y `npm run backup:verificar -- RUTA_DEL_RESPALDO`. Guardar su clave de recuperación por separado. No subir `.env`, `.local-backups` ni copias a GitHub.
2. Detener temporalmente las escrituras y WhatsApp en el servidor de origen para el corte definitivo. Exportar con `mariadb-dump`/`mysqldump` en una transacción (`--single-transaction --skip-lock-tables --skip-add-locks --skip-add-drop-table --no-tablespaces --complete-insert --hex-blob --default-character-set=utf8mb4`). Exportar la base seleccionada, **sin `--databases`**: así no se insertan CREATE DATABASE ni USE con el nombre local. Usar archivo de opciones privado para las credenciales, no contraseña en argumentos.
3. Revisar compatibilidad de la exportación MariaDB local con la versión MySQL de destino. Retirar únicamente encabezados específicos del cliente MariaDB que el cliente MySQL no reconozca; nunca eliminar restricciones o datos para forzar una importación. Conservar collations compatibles y comprobar campos JSON, fechas y valores monetarios. La validación completa en MySQL de Railway sigue siendo necesaria.
4. Importar en una base de destino vacía. No sobrescribir otra base ni importar de nuevo sobre un entorno que ya reciba reservas. Si se habilita un TCP proxy para importar desde el equipo local, usarlo solo durante la migración y cerrarlo después. Como alternativa, transferir el archivo por un canal privado y ejecutar el cliente dentro de Railway.
5. Copiar el contenido de `backend/src/uploads/` a `/data/uploads/`. No copiar `node_modules`, `dist` local ni archivos `.env`. La URL `/uploads/...` se conserva.
6. WhatsApp: elegir entre copiar sus carpetas `usuario-ID` a `/data/whatsapp/` con el origen detenido, o escanear de nuevo desde cada cuenta. No mantener la misma sesión activa en local y Railway. Las claves no son públicas y nunca van dentro de `/data/uploads`.
7. Si una transferencia se hizo como root, corregir el propietario de los archivos transferidos a UID/GID `1000:1000` antes del arranque. El arranque prepara las carpetas de `/data`, pero no recorre ni cambia arbitrariamente los archivos de un volumen existente.
8. Arrancar Roman Club: las migraciones del arranque solo agregan/actualizan estructuras previstas. Usar un nuevo JWT_SECRET invalida las sesiones trasladadas y obliga a verificar de nuevo el correo.
9. Comparar conteos por tabla y totales de servicios/productos/gastos del mismo periodo entre origen y destino. Verificar un cobro detallado, un gasto parcialmente pagado, comisiones y stock. Abrir las imágenes trasladadas.

Para una instalación completamente nueva, preparar primero un esquema vacío en la base de destino (sin instrucciones CREATE DATABASE/USE/DROP). `seed.sql` no crea cuentas. `npm run cuenta:crear-admin` permite crear el primer administrador **solo si no hay usuarios**, leyendo ADMIN_NOMBRE, ADMIN_EMAIL y ADMIN_PASSWORD del entorno temporal del proceso. No dejar esas variables en Railway después del bootstrap. El comando no omite la verificación de correo.

## Copias y recuperación

Los snapshots del panel requieren Railway Pro según el plan actual. En Hobby usar las copias cifradas externas descritas abajo; no basta con respaldar MySQL si se perderían fotos y claves de WhatsApp. La copia del volumen de la aplicación no reemplaza el respaldo de la base.

La configuración de Railpack incluye clientes MariaDB, tar y gzip para los comandos `npm run backup` y `npm run backup:verificar`. El respaldo propio cifra SQL, imágenes y claves de WhatsApp con AES-256-GCM. En Railway las variables de entorno se gestionan en el panel, no en `.env`: conservar un inventario de configuración y recuperar los secretos por separado. **La clave de recuperación debe estar fuera de la misma cuenta/volumen que la única copia.** Descargar periódicamente una copia cifrada a almacenamiento externo. Guardar solo copias dentro de `/data` no cubre la pérdida de ese volumen.

`backup:verificar` necesita una cuenta administrativa temporal capaz de crear una base aislada; no dar ese permiso al usuario de la API. Realizar una restauración de ensayo antes de entregar. Los snapshots de aplicación y MySQL son independientes: para una recuperación exacta, crear una copia coordinada durante mantenimiento y documentar su hora.

## Aceptación en el entorno real

- `/healthz` devuelve 200 y Railway registra el despliegue saludable; no revela versiones ni secretos.
- Inicio, reserva y `/admin/citas` cargan al entrar directamente y al recargar. Recursos `/assets` se sirven como JS/CSS; archivos inexistentes y privados responden 404.
- Dominio HTTPS, cookies Secure/HttpOnly/SameSite, orígenes exactos y proxy comprobados. No publicar con la configuración local de desarrollo.
- Acceso con código y recuperación por correo reales. Sin excepciones para entrar sin código. Verificar cierre, renovación y revocación de sesión.
- Administrador y empleado mantienen sus permisos. Probar reservas concurrentes del mismo horario y un cobro para evitar duplicados.
- Revisar financiera por el mismo periodo en origen y destino, incluyendo comisiones, abonos y cancelaciones.
- Vincular WhatsApp y comprobar confirmación, modificación/cancelación y recordatorios de 60/25 minutos con destinatarios autorizados. Reiniciar y verificar que las sesiones sobrevivan.
- Crear una imagen de prueba, hacer redeploy y comprobar que siga disponible. No debe haber dos servidores enviando avisos de la misma cuenta.
- Comprobar eventos en tiempo real detrás del proxy, notificaciones y reconexión después de reiniciar.
- Ensayar restauración y descargar un respaldo cifrado junto con su clave por canales separados.

No hay una garantía de invulnerabilidad. El autocompletado público por documento devuelve nombre y teléfono por requisito del producto; tiene límites y no entrega historial ni acceso al panel, pero quien conozca un documento puede consultar esos datos. Cambiarlo a verificación del teléfono sería una decisión funcional adicional. La integración de WhatsApp usa Baileys y depende de cambios de WhatsApp; requiere seguimiento de actualizaciones y no sustituye un proveedor oficial con garantías de servicio.

## Resultado de la revisión local (30 de noviembre de 2026)

- 48 pruebas del backend aprobadas en una base temporal creada desde el esquema de referencia y migraciones, sin datos del negocio. Incluyen autenticación por código, recuperación, CSRF, rotación/revocación de sesión, permisos, concurrencia, finanzas, inventario, notificaciones, correo HTTPS simulado y entrega del bundle.
- Compilación del frontend y comprobaciones de TypeScript, reglas de hooks y ESLint aprobadas. ESLint del backend aprobado.
- `npm audit` sin vulnerabilidades conocidas en ambos paquetes al revisar sus lockfiles. Esto no equivale a una auditoría de penetración ni cubre vulnerabilidades aún no publicadas.
- Configuración `railway.json` validada contra el esquema oficial de Railway. YAML de GitHub Actions válido; acciones oficiales fijadas a commits verificados. La ejecución remota del workflow está pendiente.
- Rutas HTTP, tipo MIME de JavaScript, cabeceras de producción, aislamiento de archivos, respuestas 401/403 y healthcheck comprobados. El backend local y Vite permanecen disponibles.
- La revisión visual del bundle en el navegador integrado no se pudo cerrar: no ejecutó los recursos. La alternativa en Chrome fue detenida por la herramienta al no poder identificar la URL con seguridad. La aceptación visual final queda pendiente, junto con las pruebas de HTTPS en Railway.
- La construcción y ejecución Linux de Railpack todavía deben comprobarse en Railway. El workflow preparado valida el ensamblado y prueba con MySQL 8.4; todavía debe ejecutarse en GitHub. Las pruebas locales usaron MariaDB de XAMPP.
- Se retiró la cuenta predeterminada del seed, sin cambiar los usuarios actuales. No se enviaron correos ni WhatsApp de prueba durante esta revisión.

## Fuentes de operación

- [Railpack en Railway](https://docs.railway.com/builds/railpack)
- [Volúmenes y permisos](https://docs.railway.com/volumes)
- [SMTP y correo HTTPS](https://docs.railway.com/networking/outbound-networking)
- [Backups de volúmenes](https://docs.railway.com/volumes/backups)
- [Healthchecks](https://docs.railway.com/deployments/healthchecks)
- [API de correo Resend](https://resend.com/docs/api-reference/emails/send-email)


## Preparación para entrega (1 de diciembre de 2026)

Se retiró el Dockerfile para utilizar GitHub y Railpack. Los comandos de construcción usan los lockfiles de cada paquete, fijan Node 22 y dejan la API en el mismo origen que React. El build release elimina las herramientas del frontend después de compilar; el build local normal las conserva. El backend local se limpió mediante una transacción después de verificar un respaldo cifrado de las 28 tablas. Solo se conservó la cuenta administradora `cimarronalfha07@gmail.com`, con la contraseña existente y las sesiones anteriores revocadas. La contraseña y las credenciales SMTP no se guardan en este documento ni en Git. Los registros eliminados de la BD quedaron respaldados en una copia cifrada privada.


Validación de esta preparación: **49 pruebas aprobadas**, compilación completa desde el comando raíz y verificaciones de TypeScript/hooks/ESLint correctas. La prueba de privacidad se ajustó para elegir un día de atención válido: al cambiar la fecha al 1 de diciembre, su fecha relativa caía en domingo; las reglas de agenda del producto se conservaron. Ambas auditorías npm quedaron en cero vulnerabilidades conocidas después de actualizar la dependencia de herramientas cross-spawn a 7.1.2 ([aviso oficial](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)). Los dos archivos de configuración se validaron con sus esquemas oficiales.

La exportación actualizada lista para importar en una base nueva está en `backend/.local-backups/entrega-railway/roman-club-limpio-2026-12-01T20-13-00-308Z.sql`: contiene las 31 tablas y un único usuario; no contiene DROP TABLE, CREATE DATABASE ni USE. Se restauró en una base temporal y se comprobaron los conteos. Es un archivo privado que contiene el hash de acceso; está excluido de Git y no se debe publicar. La copia anterior a la limpieza es `backend/.local-backups/backups/roman-club-2026-12-01T18-58-01-281Z.rcbackup`, cuya restauración también se verificó. La clave de recuperación permanece en la ruta privada habitual y debe guardarse por separado.

Para esta entrega vacía, importar la exportación limpia; no trasladar fotos, datos o sesiones QR de las pruebas anteriores. Las fotos públicas predeterminadas viajan en el bundle. El dueño deberá configurar su perfil, sus servicios y vincular su WhatsApp desde el panel. El remitente local Gmail se conserva sin publicarlo en Git. En Railway Hobby seguirá siendo necesario configurar Resend por HTTPS; eso no se resuelve únicamente subiendo el repositorio.

Pendientes externos: subir los cambios actuales a GitHub, ejecutar CI con MySQL 8.4, realizar el build Linux de Railpack en Railway, registrar los secretos del entorno, activar backups y comprobar acceso/recuperación de correo, WhatsApp, HTTPS y persistencia en el dominio real. No se ha publicado ni contratado ningún servicio en esta revisión.


## Finanzas por propietarios (1 de diciembre de 2026)

La migración aditiva incorpora `negocio_propietarios`, la atribución histórica de servicios y operaciones, el área de productos/gastos y el valor exacto de las existencias. Antes de registrar dinero, crear la cuenta administradora de la segunda propietaria y asignar ambas áreas en Empleados → Propietarios por área. La entrega limpia conserva exclusivamente el administrador existente; no se creó otra cuenta sin su correo real. La tabla de propietarios está pendiente de configuración, no contiene asignaciones de prueba.

Cada propietario recibe sus servicios, comisiones de empleados de su área y productos de su área. Los gastos compartidos se distribuyen 50/50. Los gastos fijos se prorratean por días para comparar día, semana y mes. Los abonos y las compras pagadas se muestran separados del resultado para evitar duplicar costos. El flujo, las fórmulas, un ejemplo y las limitaciones de la caja registrada están documentados en `docs/flujo-sistema.md`.

La suite completa actual aprueba **53 pruebas** en una base temporal creada desde el esquema y migraciones. Incluye dos propietarios, dos empleados con porcentajes diferentes, productos de ambas áreas, gastos compartidos, abonos de distintos meses, precisión del inventario, conservación de totales, cambios de rol, protección contra borrar cuentas con historial, paginación y privacidad. Con 10.000 servicios históricos adicionales, la prueba local del resumen tardó aproximadamente 13 ms y su respuesta fue de 5,2 KB; no es una garantía de latencia en Railway. Los índices limitan la consulta al periodo y el detalle se solicita en páginas de 20.

Se verificaron los componentes reales con respuestas sintéticas en escritorio y a 280 px, incluido el detalle paginado y la vista de empleado sin controles de finanzas ajenas. Esto no sustituye la aceptación completa del panel autenticado en el dominio final. Los archivos temporales de esa revisión se eliminaron. Se conservaron el flujo MFA y las sesiones sin excepciones.


## Entregas y seguimiento financiero

La entrega del 1 de diciembre añade `negocio_entregas` y `negocio_auditoria` mediante migración aditiva. La exportación limpia actualizada contiene 31 tablas y un único administrador; su restauración temporal fue verificada. No contiene movimientos de prueba ni asignaciones de propietarios inventadas.

Se añadieron pagos efectivos, anticipos, pendientes acumulados por empleado/área, retiros del propietario y anulaciones con motivo. Solo el titular del área registra sus entregas; ambos administradores pueden consultarlas y el empleado solo ve las suyas. Se conservan el dinero generado y la utilidad sin duplicar gastos. El panel distingue facturación bruta, ingreso de propietarios, neto del resultado y entradas menos salidas registradas. Esta última cifra no es un saldo bancario conciliado.

También hay un único porcentaje por empleado aplicado a todos sus servicios, resumen anual, evolución diaria/mensual, CSV compatible con Excel y detalle de entregas en PDF/impresión. El historial de asignaciones, porcentajes y entregas guarda responsable y valores anteriores/posteriores; las operaciones y correcciones conservan su propia trazabilidad. No se añadió carga de archivos de facturas externas ni se reactivó el cierre manual de efectivo descartado. La gestión de inventario y gastos sigue compartida entre administradores; el permiso por titular se exige para entregas/retiros.

Las 53 pruebas de la suite incorporan los escenarios nuevos, sin datos reales ni envíos externos. Con 10.000 servicios antiguos, el resumen local con evolución respondió en aproximadamente 11 ms y 17 KB. Compilación, TypeScript y ESLint aprobados. El formulario de entregas se revisó a 280 px con datos sintéticos y sin desbordamiento horizontal. Mantener la aceptación final del entorno Railway y MySQL 8.4 como paso previo a la entrega.

Se retiraron las excepciones de comisión por servicio. Solo existe el porcentaje acordado entre el dueño del área y cada empleado, aplicado a los servicios realizados por ese empleado. Los porcentajes guardados en cobros previos se conservan como historial del reparto.


## Respaldos R2 en Railway Hobby

Bucket privado Standard: `romanclub-respaldos`. Credenciales S3 con Object Read & Write restringidas a ese bucket; sin acceso público ni CORS público.

En el servicio de la aplicación (no MySQL), configurar `BACKUP_R2_ENABLED=true`, `BACKUP_R2_ENDPOINT` (endpoint HTTPS S3 de la cuenta), `BACKUP_R2_BUCKET`, `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY` y `BACKUP_ENCRYPTION_KEY` (32 bytes aleatorios codificados en 64 caracteres hexadecimales). No usar un correo, contraseña personal ni la clave API como clave de cifrado.

**Guardar BACKUP_ENCRYPTION_KEY en un gestor privado fuera de Railway antes de activar. Sin esa clave las copias no se pueden recuperar.** Mantener las claves antiguas mientras existan copias cifradas con ellas. El respaldo no incluye esta variable ni otras variables de Railway; preservar un inventario privado de configuración por separado.

Primera revisión 30 segundos después del arranque; copia cada 24 horas desde el snapshot confirmado y revisión/reintento cada hora. El servidor debe estar activo (no habilitar Serverless/suspensión). `npm run backup:r2` permite ejecutar una copia manual desde el directorio backend con el mismo entorno. Un bloqueo MySQL evita dos copias simultáneas durante despliegues. La compresión y cifrado corren en un proceso auxiliar: consumen recursos y tráfico de Railway durante el respaldo, sin bloquear el bucle de solicitudes de la API.

Se reutiliza el formato AES-256-GCM existente: SQL transaccional InnoDB, imágenes originales y credenciales de WhatsApp. Antes de borrar la copia local, se vuelve a descargar el archivo desde R2 y se compara su SHA-256. Una copia pendiente se reintenta antes de generar otra, para evitar llenar el volumen por una caída de R2. Solo se borra el archivo local propio después de confirmar la copia remota. Los éxitos quedan en `/data/backups/r2-status.json`; los errores se registran sin secretos. Revisar logs si no se confirma una copia en 24–26 horas: no existe todavía aviso externo de fallos de backup.

Configurar manualmente en R2 una regla Lifecycle para el prefijo `daily/`, eliminando objetos después de 30 días y cargas multipart incompletas después de 1 día. Las copias son completas: su suma cuenta para almacenamiento R2. La aplicación nunca borra copias remotas; la retención corresponde a esa regla del bucket.

Restauración de ensayo: descargar un .rcbackup del bucket privado; colocar su clave original en BACKUP_ENCRYPTION_KEY en un entorno administrativo aislado y ejecutar `npm run backup:verificar -- RUTA`. El comando descifra, verifica archivos, importa SQL en una BD temporal y compara conteos; no reemplaza la BD del negocio. Restaurar producción requiere mantenimiento y un procedimiento específico con una copia previa, no ejecutar automáticamente el SQL sobre datos reales. El SQL y los archivos de WhatsApp se capturan durante actividad, sin snapshot atómico entre ambos; para una copia coordinada exacta usar mantenimiento.

Pendiente de puesta en marcha: variables reales, lifecycle, primera subida a R2 y restauración de ensayo de esa copia de producción. Las pruebas locales del código no confirman la conexión real con R2.


### Exportación MariaDB hacia MySQL privado de Railway

El cliente MariaDB reciente puede dar MYSQL_2026 al comprobar el certificado autogenerado de MySQL. Solo cuando existen RAILWAY_PROJECT_ID y RAILWAY_ENVIRONMENT_ID, DB_HOST coincide exactamente con un servicio *.railway.internal y el ejecutable es mariadb o mariadb-dump, el exportador/verificador añade --skip-ssl: el transporte cifrado lo proporciona la red privada WireGuard de Railway, igual que en el pool mysql2 de la aplicación. No se modifica la validación TLS de R2 ni del navegador; tampoco se aplica a proxies públicos, hosts externos, ejecución local ni otros clientes. Las conexiones públicas requieren su propia configuración TLS válida; no usar esta excepción fuera de la red privada.


### Ensayo de restauración de la copia R2

El 2 de diciembre de 2026 se descargó una copia real de R2 y se verificó localmente con la clave externa: 31 tablas, 102 registros y 6.064 archivos íntegros. La importación en una BD temporal local y sus conteos finalizaron correctamente; se eliminó la BD temporal al terminar y no se conectó a producción. El informe privado queda en backend/.local-backups/restore-r2/ultima-verificacion.json.

El verificador omite únicamente la cabecera inicial exacta de modo sandbox que mariadb-dump añade y los clientes MySQL/MariaDB antiguos no interpretan. Esto se hace después de autenticar AES y verificar el manifiesto; el archivo original cifrado permanece intacto y las sentencias y registros SQL no se cambian. Este ensayo valida recuperación de BD y archivos, no el arranque completo ni la reconexión real de WhatsApp en un servidor de sustitución. La regla lifecycle de 30 días sigue pendiente de confirmación en el panel R2.
