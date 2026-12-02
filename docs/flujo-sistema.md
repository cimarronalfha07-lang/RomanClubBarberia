# Flujo de Roman Club

## Preparación del negocio

El administrador configura sus datos, profesión, servicios, días de atención y horario en Usuario. Cada profesional vincula su propio WhatsApp. En Empleados se crean las demás cuentas y se configura el porcentaje que recibe el dueño por los servicios de cada empleado. Sin esa comisión el empleado no puede recibir ni cobrar nuevas citas.

En Empleados → Propietarios por área se asigna una cuenta administradora a Barbería y otra a Manicurismo. Cada dueño recibe sus propios servicios, la comisión de los empleados de su área y las ventas de los productos de su área. La segunda cuenta debe crearse con su correo real; el sistema no inventa un propietario si falta la asignación.

Los porcentajes y propietarios se guardan en cada cobro. Una modificación posterior se aplica a movimientos nuevos; no recalcula los anteriores. Las cuentas con asignaciones o historial financiero se inactivan en lugar de borrarlas para conservar los comprobantes y resultados.

## Reserva y atención

El cliente elige servicios, profesional y un horario disponible. Registra documento, teléfono y nombre; el autocompletado público conserva su validación y límites. Se comprueban días de atención, duración, cruces de agenda y comisión configurada antes de reservar.

El empleado consulta sus citas. El administrador ve las suyas por defecto y puede seleccionar otro profesional. Crear, modificar, cancelar y cobrar actualiza los datos del panel en tiempo real. Cada profesional utiliza su WhatsApp para los avisos de sus citas. Los recordatorios de 60 y 25 minutos respetan el horario real: no se envían umbrales que ya habían pasado al reservar o reagendar.

Al cobrar se indica el valor real del servicio y el método de pago. Dentro del cobro se pueden buscar y agregar productos vendidos al cliente. Se completan la cita, los registros de servicios, las ventas y los movimientos de inventario en una transacción. Una cita pendiente o cancelada no se suma como ingreso. Ver cobro permite consultar el comprobante y corregir un error conservando el reparto histórico y ajustando las existencias.

## Inventario y gastos

Productos es exclusivo de administradores. Se trabaja por unidades; una caja de 100 cuchillas se registra como 100 unidades. Cada producto se clasifica como venta, uso o ambos, con área financiera, cantidad, mínimo de alerta, costo y precio de venta cuando corresponda. Recibir compra y Usar actúan sobre el producto elegido. Un producto de venta pertenece a Barbería o Manicurismo; un insumo de uso también puede ser compartido. No se cambia el área con existencias pendientes.

Recibir compra registra unidades, costo y cuánto se pagó; el saldo pendiente admite abonos. Usar descuenta unidades y reconoce su costo. Las ventas pertenecen al propietario del área del producto, aunque las registre un empleado desde un cobro. No generan comisión para el empleado.

Gastos contiene los fijos mensuales y los variables. Al registrar se elige Barbería, Manicurismo o Compartido. Los compartidos se reparten 50/50. Registrar un gasto y pagarlo son hechos distintos: el gasto cuenta en el resultado y el pago en la salida de dinero. Un abono reduce la deuda; no crea otro gasto. El reparto del servicio es automático. El pago efectivo se registra aparte como una entrega de dinero; no genera otro gasto.

## Cómo se leen las finanzas

Dashboard y Reportes comparten el mismo cálculo. Las vistas de día, semana (lunes a domingo) y mes usan la fecha del cobro en horario de Colombia. El empleado consulta exclusivamente sus servicios y lo que le corresponde. Los administradores pueden elegir su resultado, otro propietario, cada área, un profesional o Todo el negocio.

- Servicios cobrados = parte de empleados + parte de propietarios.
- Ingreso de cada propietario = sus servicios propios + comisiones de empleados de su área + ventas de productos de su área.
- Resultado de cada propietario = su ingreso − costo de productos vendidos − costo de insumos usados − pérdidas o ajustes de inventario − gastos variables − gastos fijos del periodo.
- Resultado general = suma de los resultados atribuidos a los propietarios, salvo movimientos antiguos sin asignación que se advierten por separado.

Ejemplo: un dueño cobra $25.000 por su servicio. Un empleado cobra $25.000 y corresponde 40 % al dueño: $10.000 para el dueño y $15.000 para el empleado. Se vende un producto de esa área por $10.000 que costó $4.000. El ingreso del dueño es $45.000; después del costo del producto queda $41.000. Si hay un gasto compartido de $20.000, su mitad es $10.000 y el resultado del dueño queda en $31.000. Los $15.000 del empleado se muestran como su parte, sin restarlos dos veces.

Comprar inventario reduce el dinero disponible, pero no descuenta de nuevo el resultado: el costo se reconoce cuando se vende, consume o ajusta. El valor exacto del inventario y el reparto acumulado de abonos conservan los redondeos; la última unidad o abono completa el valor correspondiente.

Los gastos fijos se distribuyen entre los días del mes para comparar día, semana y mes. Al registrar o pagar la mensualidad no se duplica ese costo. La plantilla conserva la atribución guardada al crearla; un cambio de propietario debe cerrar y reemplazar las plantillas futuras que correspondan. Por pagar muestra deudas exigibles hoy o vencidas, incluso al consultar un periodo histórico; está rotulado como saldo actual.

Cobros y pagos registrados distingue entradas, parte de empleados, compras pagadas y gastos pagados. Su neto es un cálculo de registros, no un saldo bancario ni una confirmación de que una persona entregó dinero a otra. No contempla aportes, retiros o movimientos bancarios que no estén registrados en la aplicación.

El botón Ver detalle carga 20 movimientos por página. También se puede consultar el año completo y su evolución mensual, o la evolución diaria de periodos más cortos. La exportación CSV se abre en Excel y neutraliza fórmulas en textos introducidos por usuarios. Guardar PDF e Imprimir preparan el detalle completo del periodo: servicios, profesional, cliente, reparto, productos, gastos y pagos con sus métodos. Si una categoría supera 5.000 registros se solicita un periodo menor; nunca se entrega un informe recortado sin aviso. Este es un resumen interno del negocio, no una factura electrónica fiscal.

## Rendimiento y permisos

El resumen consulta agregados diarios dentro de los rangos necesarios para día, semana y mes. No descarga todos los servicios históricos. Hay índices por fecha, profesional y propietario. Los documentos detallados se solicitan al exportar y las listas se paginan. Cada lectura financiera usa una transacción consistente para no mezclar partes de operaciones simultáneas.

Los avisos en tiempo real no contienen importes ni datos personales; cada pantalla vuelve a consultar el servidor con sus permisos. La API rechaza que un empleado consulte otro profesional, gastos o productos. La autenticación por correo y las sesiones protegidas se mantienen sin excepciones para entrar al panel.


## Entregas efectivas, anticipos y retiros

En el panel financiero, Pagos, anticipos y retiros muestra saldos acumulados de todos los periodos. Un empleado solo puede consultar su historial. Ambos administradores pueden consultar el equipo; solamente el propietario del área puede registrar o anular sus entregas. Seleccionar al dueño para un retiro o al empleado para un pago/anticipo.

El pago de comisión no puede superar lo ganado pendiente en esa área. Anticipo permite entregar dinero por servicios futuros y solo corresponde al área donde trabaja el empleado. El saldo pendiente es máximo(ganado − entregado, 0); el anticipo por descontar es máximo(entregado − ganado, 0). Se puede liquidar a un empleado inactivo con deuda. Los retiros del propietario se registran por separado, sin tratarlos como gastos del negocio ni descontarlos dos veces de la utilidad. No se impone un máximo de retiro basado en utilidad, porque esta no equivale a efectivo disponible y no hay conciliación bancaria.

Cada entrega conserva destinatario, área, propietario, importe, concepto, método y responsable. No se edita ni borra: se anula con motivo y se registra una nueva si corresponde. Los registros anulados permanecen en el historial. Los comprobantes del periodo incluyen las entregas vigentes. La evolución de ganancias excluye estos traspasos; Entradas menos salidas registradas sí los descuenta de la facturación cobrada junto con compras y gastos pagados. No incluye saldos iniciales, aportes o movimientos externos no registrados.

En Empleados → Comisión se configura un único porcentaje por empleado que aplica a todos sus servicios. Los servicios no tienen porcentajes propios. La comisión del empleado sigue siendo necesaria para habilitar sus citas. Cada cobro conserva el porcentaje aplicado, también al corregirlo. Asignaciones de propietarios, comisiones por empleado y entregas guardan responsable, fecha y valores anteriores/posteriores en el historial financiero. Las operaciones y correcciones de cobros conservan sus comprobantes y trazabilidad específicos.

Se mantiene fuera de la interfaz el cierre manual de efectivo que se había descartado. Los administradores conservan gestión compartida de inventario y gastos; la restricción por propietario se aplica a las entregas y retiros. Los comprobantes se generan desde los registros; no se añadió carga de archivos de facturas externas.


## Marca, clientes y vinculación desde celular

En Usuario, los administradores pueden subir el logo del negocio. El servidor valida y convierte la imagen a WebP, guarda el archivo en el volumen de imágenes y su ruta en `configuracion_sitio.logo_url`. El logo se comparte entre inicio, navegación, reserva, login y panel; el cambio no modifica las fotos personales. Los empleados no pueden cambiar la marca.

La lista pública de precios se divide en Barbería y Manicurismo, con ocho servicios por página, botones de navegación y deslizamiento lateral en celular. Ubicación y horarios muestra los días, horario y teléfono configurados por cada profesional en su perfil. Si falta la dirección del negocio, se indica consultar con el profesional y no se carga un mapa de ejemplo.

Administradores y empleados pueden crear, editar y eliminar fichas del directorio compartido de clientes. El historial de citas mostrado sigue limitado al profesional autenticado. La confirmación de eliminación avisa que las citas quedarán sin vincular; los registros de las citas conservan sus datos y las finanzas no se recalculan.

En WhatsApp la vinculación visible es únicamente por número y código, sin mostrar QR. Se escribe el número con código de país, se pulsa Obtener código de vinculación y se introduce el código mostrado en la página en WhatsApp → Dispositivos vinculados → Vincular dispositivo → Vincular con número de teléfono. Los nombres y la disponibilidad de esa opción dependen de la versión de WhatsApp. El código no llega por SMS ni correo. Se solicita después de que la conexión esté lista, se limita por usuario y no se registra ni almacena en la BD. La sesión vinculada sigue siendo individual y se conserva en el volumen; abrir la página no la reinicia. Vincular otro número requiere confirmación y afecta solo a la sesión propia. El servicio interno de WhatsApp y las credenciales existentes no se modificaron al retirar el QR visible. La vinculación real requiere que el titular la complete en su teléfono; no se prueba enviando mensajes automáticos a terceros.


## Sesión recordada y búsqueda de Google

El acceso correcto con correo crea automáticamente una sesión persistente protegida mediante cookies Secure/HttpOnly. Al volver desde el mismo navegador y dominio, el token corto se renueva sin solicitar otro código. Hay un límite de 30 días y de 7 días sin actividad; recuperación de contraseña, desactivación o revocación también exigen verificar de nuevo. Cerrar sesión en un dispositivo revoca ese dispositivo y conserva las otras sesiones verificadas. Los cambios de contraseña siguen revocando todas. Los fallos temporales de red al comprobar una sesión muestran una opción de reintento antes de pedir otra autenticación. El modo privado, borrar datos, cambiar de navegador y los navegadores internos de otras aplicaciones no comparten necesariamente la sesión.

El dominio principal es el primer origen de FRONTEND_URL. Las páginas abiertas por otros dominios del mismo despliegue redirigen a ese origen en producción para mantener una sola dirección de acceso; la API y los archivos no redirigen. Las respuestas de autenticación y las rutas protegidas no se pueden almacenar en cachés compartidas.

Se publican sitemap.xml y robots.txt con el dominio romanclubbarberia.com, metadatos, URL canónica y datos Organization sin inventar dirección o coordenadas. El panel recibe noindex. Esto prepara el rastreo, pero no garantiza indexación ni una posición. Para solicitarla, el propietario debe añadir romanclubbarberia.com como propiedad de dominio en Google Search Console, verificar su registro TXT en Cloudflare, enviar https://romanclubbarberia.com/sitemap.xml y solicitar indexación de https://romanclubbarberia.com/ con Inspección de URLs. La ficha y dirección de Google Maps quedan pendientes de la ubicación que confirme el cliente; no se modifican por suposición.


La marca pública sirve iconos PNG de URL estable: /favicon.png (96×96), /apple-touch-icon.png (180×180) y /logo-publico.png (512×512). Usan el logo elegido por un administrador; se regeneran al cambiarlo, sin exponer rutas ni leer direcciones externas. Los datos estructurados enlazan el logo y el nombre del negocio. Google decide cuándo vuelve a rastrear y si muestra el icono; solicitar indexación de la portada después del despliegue no garantiza fecha ni posición.

El dueño ya creó una ficha de Google Business Profile; falta confirmar su verificación y visibilidad pública y completar dirección exacta, teléfono, horarios, web y fotos reales. No se publica una dirección inventada ni valoraciones ficticias en datos estructurados. El posicionamiento local depende también de la ficha, distancia y popularidad; el SEO de la web no garantiza el bloque de Maps ni primeros puestos.

La portada declara `max-image-preview:none` para que Google no extraiga automáticamente la foto de fondo como miniatura del resultado web. El favicon mantiene su URL PNG estable y el logo se conserva como identidad en los datos estructurados y Open Graph. La actualización de resultados requiere un nuevo rastreo de Google y no cambia las fotos ni la visibilidad de la ficha de Maps. El dueño ya creó una ficha; queda confirmar su estado de verificación y acceso público mediante su enlace compartido.


El 2 de diciembre de 2026 se confirmó el acceso público a la ficha de Roman Club Barberia mediante el enlace compartido por el dueño: https://maps.app.goo.gl/duUQBULeSY29G26A6. La ubicación pública de referencia es Carrera 42a #10C-38, Segunda Etapa La Esperanza, Villavicencio, Meta (4.128097, -73.633295). Se usa en Ubicación, pie de página y datos estructurados HairSalon, con enlace Cómo llegar y teléfono público de la ficha. Si se configura otra dirección en el panel, Ubicación y pie de página la respetan; los datos estructurados estáticos deberán revisarse al cambiar de sede. Los horarios y teléfonos profesionales se mantienen independientes. El acceso público directo a la ficha fue comprobado; esto no garantiza posición en búsquedas por nombre o categoría.


El footer muestra los contactos y jornadas de los administradores de Barbería y Manicurismo según sus perfiles públicos, con enlaces de llamada y WhatsApp por área. El equipo público se consulta una vez desde PublicLayout y se comparte con la portada y el footer; las actualizaciones de perfiles se reciben mediante el tema público servicios. Si falta un contacto u horario, se indica consultar disponibilidad sin inventar datos. Instagram oficial: https://www.instagram.com/romanclubbarberia/, enlazado en el footer y sameAs del negocio. La sección de precios tiene un H2 visible sobre barbería y manicurismo en Villavicencio y las preguntas frecuentes describen la ubicación y la reserva. No se emplea texto oculto ni repetición artificial de palabras clave para manipular resultados.


En el panel del profesional, el apartado se presenta como Mis pagos: comisiones propias acumuladas, total ya pagado, pendiente por pagarle y anticipos pendientes de descontar si existen, además de su historial. No muestra selectores de otras personas, retiros de propietarios ni tarjetas que aparenten ser totales de otras áreas. El administrador conserva Pagos, anticipos y retiros y puede seleccionar cada integrante del equipo para consultar sus saldos y registrar entregas según los permisos del área. La API mantiene el aislamiento por usuario: un profesional solo consulta sus propios pagos y recibe 403 al intentar consultar los de otro; registrar o anular sigue reservado a administradores. La prueba financiera verifica tanto el aislamiento como la lectura del mismo saldo por el administrador.
