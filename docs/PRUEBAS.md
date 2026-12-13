# Pruebas de aceptación (proyecto demo o emulador)

Prepara: `docs/DESPLIEGUE.md` §7. Crea antes un programa (Académico → Programas, «Publicar en el sitio»).

| # | Caso | Pasos | Resultado esperado |
|---|------|-------|--------------------|
| 1 | Admin crea maestro; el maestro crea grupo | Admin → Usuarios → crear maestro → abrir el enlace y crear contraseña → entrar como maestro → Mis Grupos → crear | El grupo aparece en su lista |
| 2 | Maestro registra alumno y vincula padre; el padre consulta | Mis Alumnos → registrar → abrir expediente → «Crear acceso de padre» → entrar como padre | El padre ve a su hijo en Mis Hijos |
| 3 | Clase, asistencia y calificación; el alumno lo ve | Calendario → generar plan → Asistencia → guardar → expediente → Calificaciones → guardar → entrar como alumno | Ve el calendario, la calificación y el progreso |
| 4 | Reporte mensual → aprobación → PDF | Reportes (maestro) → enviar a revisión → directora aprueba → padre descarga | PDF con logo, asistencia y calificaciones |
| 5 | Pago $125 → entrega → confirmación | Pagos ($125, 1 clase) → Entrega de Dinero → contador: Recepción de Dinero → confirmar | Cobranza $125, entregado $125, pendiente $0; graduación $5 |
| 6 | Pago a maestro | Contador → Pago a Maestros → calcular → registrar → directora autoriza (Finanzas) → contador registra el pago | 1 clase-alumno × $25 = $25; no se puede repetir el mismo periodo sin motivo |
| 7 | Directora ve ingresos, gastos y saldos sin duplicados | Dashboard y Finanzas | Cifras iguales en Cobranza, Dashboard y Corte |
| 8 | Admin cambia el WhatsApp | Configuración → guardar | La página pública usa el número nuevo; aparece en Auditoría |
| 9 | Alumno intenta ver a otro por URL | Pegar `/app/mis-alumnos/ID_DE_OTRO` | Rechazo (mensaje de acceso) |
| 11 | Alumno individual con clases mixtas | Mis Alumnos → «Alumno individual» → programa de inglés → 1 clase sábado (fin de semana) + 1 miércoles (entre semana) | Costo semanal $275; se crea su calendario de 96 clases con el tipo de cada una; un pago de $275 se registra como 1 clase de cada tipo ($10 de graduación, $50 al maestro) |
| 12 | Horario del maestro y cancelación de clase | Padre → Mis Hijos → Calendario (vista Lista) → «Solicitar cancelación» con motivo → maestro: Mi Horario → Aceptar | La familia ve «Cancelada»; en alumno individual la clase queda cancelada y no cuenta en su progreso ni en el horario; en alumno de grupo su asistencia queda como falta justificada |
| 13 | Cancelar una clase pagada con reposición | Alumno con clases pagadas por adelantado → padre: Calendario (Lista) → «Solicitar cancelación», «Quiero reponer», fecha de un día del mismo tipo → maestro: Mi Horario → Aceptar | Aparece un ajuste de −1 clase en Pagos; Distribución y Pago a maestros ya no cuentan esa clase (el dinero queda «por asignar»); se crea la clase de reposición; al marcarla «impartida» se suma +1 y todo vuelve a contarse |
| 14 | Libros | Admin → Libros → agregar; Configuración → datos de BBVA y PayPal → abrir la página pública sin iniciar sesión | La sección Libros muestra los disponibles con su precio, botón de WhatsApp y formas de pago |
| 15 | Comprar un libro con saldo de impresiones | Admin: catálogo con un libro de $150, datos de BBVA/PayPal en Configuración → padre: Libros → «Pedir» | Muestra el saldo (clases pagadas × $10 − gastos de impresión), cuánto cubre y cuánto falta; al confirmar da folio LIB-… y las instrucciones de pago |
| 16 | Confirmar el pago y entregar | Admin → Libros → Pedidos → «Confirmar pago» (con referencia) → «Marcar entregado» | Entra un ingreso en banco al corte de caja; en la siguiente distribución, «Impresiones» baja y aparece «Venta de libros» por la parte pagada con saldo |
| 17 | Clases de computación | Académico → Programas → crear «Computación», estructura «todas normales + 1 evaluación al mes», $300 / $250 → registrar un alumno individual de ese programa con 1 clase de fin de semana y 1 entre semana | Calendario de 96 clases (7 normales y 1 evaluación práctica por mes, sin cultural); en Calificaciones aparece una sola evaluación; el reporte y su PDF muestran «Evaluación» |
| 10 | Corte mensual → PDF | Cortes → generar mensual → enviar a revisión → directora cierra → PDF | PDF del corte; con el periodo cerrado, registrar un pago de esas fechas se rechaza |

## Pruebas automáticas
- `npm test` — 20 pruebas de cálculos (plan de 96 clases, graduación $5, pago a maestro $25, distribución con versiones, entregas, cortes).
- `npm run test:rules` — ~22 pruebas de seguridad de Firestore (cada rol solo ve lo suyo; el dinero nunca se escribe desde el navegador).

## Matriz de acceso resumida
| Dato | Visitante | Alumno | Padre | Maestro | Contador | Directora | Admin |
|---|---|---|---|---|---|---|---|
| Sitio público y precios publicados | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Expediente | ✗ | el suyo | sus hijos | sus alumnos | ✗ | todos | todos |
| Pagos del alumno | ✗ | ✗ | sus hijos | sus alumnos | todos | todos | todos |
| Gastos por alumno | ✗ | ✗ | ✗ | sus alumnos | todos | todos | todos |
| Videos (Drive) | ✗ | el suyo | sus hijos | sus alumnos | ✗ | todos | todos |
| Reportes | ✗ | aprobados | aprobados | los suyos | ✗ | todos | todos |
| Cobranza, cortes, distribución | ✗ | ✗ | ✗ | ✗ | ✔ | lectura | ✔ |
| Auditoría | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✔ |
