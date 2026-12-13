# Fluent Up Academy — Bloques 1 a 11

Incluye: proyecto Vite + React + TS + Tailwind, identidad visual, login y recuperación de contraseña,
roles con custom claims, rutas protegidas, menú lateral por rol, reglas de Firestore/Storage y
Cloud Functions base (`createUser`, `setUserActive`, auditoría).

## Puesta en marcha
1. `npm install` y `npm --prefix functions install`
2. Crea un proyecto en Firebase (plan Blaze para Functions); activa Authentication (correo/contraseña) y Firestore.
3. Copia `.env.example` a `.env` y llena las claves de tu app web.
4. `firebase deploy --only firestore:rules,storage,functions`
5. Primer administrador: `npm i firebase-admin` y ejecuta `scripts/make-admin.mjs` (instrucciones dentro).
6. `npm run dev`

## Probar en local (emulador)
`npm run emulators` en una terminal, `VITE_USE_EMULATORS=true` en `.env`, `npm run dev` en otra.

## Qué NO está verificado
Este bloque se escribió sin acceso a red: no se ha compilado ni probado contra Firebase.
Si `npm run build` o el despliegue muestran errores, pásamelos y los corrijo.

## Siguiente bloque
Pantalla de Usuarios (crear/desactivar con las funciones), configuración institucional (logo, WhatsApp) y dashboards con datos reales.

## Bloque 2
Pantalla Usuarios (admin) y Maestros (admin/directora), Configuración institucional (logo, WhatsApp, datos), selector «Estoy interesado en…» en la página pública leyendo el WhatsApp de Firestore, y dashboard con conteos reales.
Si Firestore pide un índice, el error en consola trae el enlace para crearlo.

## Bloque 3
Programas (precios por semana/clase en centavos), Grupos, Alumnos con expediente (8 pestañas; «Información general» funcional),
historial de cambios de grupo, padres vinculados (varios hijos por padre) y acceso de alumno.
- Despliega de nuevo reglas y funciones: `firebase deploy --only firestore:rules,functions`.
- Orden de prueba: crear programa → crear maestro → grupo → alumno → crear acceso de padre desde el expediente.
- Seguridad: `guardianUids` y `userId` solo los escribe una Cloud Function; el padre solo consulta alumnos donde figura vinculado.
- Si Firestore pide un índice (historial de grupos), el error en consola trae el enlace para crearlo.

## Bloque 4
Plan anual (96 clases por grupo: 4 normales, 2 culturales, 2 de evaluación por mes), calendario editable, asistencia,
evaluaciones mensuales (escrito + oral, 0-10, ponderación 50/50 por defecto o `writtenWeight` en `academySettings/main`),
enlaces de video de Drive protegidos por expediente, y progreso (clases impartidas / planeadas).
- Redespliega reglas: `firebase deploy --only firestore:rules`.
- Orden de prueba: maestro → Calendario (generar plan) → Asistencia → expediente del alumno → pestaña Calificaciones → inicia sesión como padre.
- Asistencia %: (presentes + retardos) / (registros sin faltas justificadas).

## Bloque 5
Reportes mensuales (borrador → revisión → aprobado/devuelto), PDF con logo (jsPDF) y comunicados internos con estado de lectura.
- `npm install` (nueva dependencia `jspdf`) y `firebase deploy --only firestore:rules,firestore:indexes,functions`.
- Los índices se crean en unos minutos; hasta entonces «Comunicados» y «Reportes por revisar» pueden mostrar error.
- **Logo en el PDF:** el bucket de Storage necesita CORS. Crea `cors.json` con `[{"origin":["*"],"method":["GET"],"maxAgeSeconds":3600}]` y ejecuta `gsutil cors set cors.json gs://TU_BUCKET`. Sin CORS el PDF sale sin logo. Solo PNG o JPG.
- El alumno ahora tiene el menú «Reportes» (no estaba en la lista original) para consultar los aprobados.
- Orden de prueba: maestro (registrar evaluación del mes) → Reportes → enviar a revisión → directora aprueba → padre descarga el PDF.

## Bloque 6 (finanzas I)
Pagos de alumnos (folio REC-000001, anti-duplicado, recibo PDF), gastos por alumno (con comprobante opcional) y cancelaciones auditadas.
- Despliega: `firebase deploy --only firestore:rules,firestore:indexes,storage,functions`.
- **Diseño:** pagos y gastos viven en `students/{id}/payments` y `students/{id}/expenses` (no en colecciones raíz), para que las reglas de seguridad de padres y maestros se basen en la ruta. El contador y la directora los consultan con consultas de grupo de colecciones (índices incluidos).
- **Anti-duplicado:** cada envío lleva un identificador único (reintentar no duplica); además el servidor avisa si hay un pago igual (alumno, fecha, monto, método, periodo, concepto) o una referencia de transferencia repetida, y pide confirmar.
- **Montos:** centavos enteros. Un pago no se edita ni se borra: se cancela con motivo (solo si no está en una entrega al contador) y queda en `auditLogs` con importe anterior y nuevo.
- El padre ve el historial de pagos de sus hijos; el alumno no ve pagos ni gastos.

## Bloque 7 (finanzas II)
Reglas de distribución (hoja del contador), graduación $5 por clase, entregas de dinero al contador y libreta por alumno.
- Despliega: `firebase deploy --only firestore:rules,firestore:indexes,functions`.
- **Reglas de distribución:** vienen cargadas por defecto desde `functions/src/rules.ts` (S = entre semana $150, F = fin de semana $125; en la hoja impresa las letras estaban intercambiadas). Solo el administrador las cambia (Finanzas → Reglas de distribución); cada cambio crea una versión nueva (`financialRules/v0001…`) y el reparto de cada modalidad debe sumar exactamente el precio de la clase. Directora y contador solo las ven.
- **Graduación:** cada pago guarda `classesCovered` y `graduationCents` (clases × tarifa vigente de la regla «Graduación»). Los pagos del Bloque 6 no tienen esos campos y cuentan como 0.
- **Entregas:** el maestro elige pagos pendientes y entrega (ENT-000001). El servidor garantiza que un pago no esté en dos entregas activas. El contador confirma lo recibido (efectivo y transferencia por separado): si coincide, «Confirmado»; si no, «Con diferencia» con nota obligatoria (se puede volver a confirmar). Solo se cancela una entrega no confirmada.
- **Flujo de dinero:** Cobranza, En manos de maestros, Por confirmar, Confirmado y Con diferencia se calculan desde los pagos, nunca sumando entregas.
- **Libreta por alumno:** pestaña «Resumen» del expediente (pagado, gastos y graduación por mes o semana, con total anual).
- Pendiente para el Bloque 9: usar estas reglas para calcular y registrar cada distribución (asignado vs. pagado). Las reglas por porcentaje o monto fijo existen en el modelo (`kind`) pero el editor solo maneja «por clase».

## Bloque 8 (finanzas III)
Pago a maestros y gastos operativos.
- Despliega: `firebase deploy --only firestore:rules,firestore:indexes,storage,functions` (hay un índice nuevo; tarda unos minutos).
- **Pago al maestro = $25 por alumno en cada clase** (línea «Maestros» de las reglas de distribución; los $15/$10 de la hoja antigua ya no se usan y se quitó esa tarifa aparte). Cada pago de alumno guarda `teacherShareCents` (clases × tarifa vigente). Los pagos registrados antes del Bloque 7 no lo traen y se calculan con la tarifa actual.
- **Base de cálculo:** solo pagos cuyo dinero ya confirmó el contador (entrega «Confirmado»). Cada pago incluido queda marcado (`teacherPaymentId`) y no puede liquidarse dos veces.
- **Flujo:** el contador calcula y registra (con ajustes y motivo) → la directora autoriza → el contador registra el pago (método, fecha, referencia y acuse de quien recibe). Se cancela mientras no esté pagado; los pagos cancelados liberan sus clases.
- **Mismo periodo:** si ya existe una liquidación activa del mismo maestro y periodo, el servidor exige un motivo de autorización explícita (queda en auditoría).
- **Gastos operativos** (contador): categoría, beneficiario, método, comprobante y vínculo opcional con un gasto de alumno (reembolso). Un gasto de alumno solo puede vincularse una vez; el total institucional no lo cuenta dos veces. Las categorías están fijas en el código por ahora (`OperatingExpensesPage.tsx`).
- Administrador y directora ven todo en Finanzas (pestañas «Pago a maestros» y «Gastos operativos»).

## Bloque 9 (finanzas IV)
Distribución financiera y cortes de caja.
- Despliega: `firebase deploy --only firestore:rules,firestore:indexes,functions` (índices nuevos: tardan unos minutos).
- **Distribución:** reparte, con las reglas vigentes, los pagos de alumnos cuyo dinero ya confirmó el contador. Cada pago queda marcado (`distributionId`) y no se reparte dos veces; cada distribución guarda las versiones de reglas usadas. Muestra por concepto lo **asignado** y lo **entregado** (con quién recibe/firma, parcial o total). Lo no asignado (abonos parciales) aparece como «por asignar». Se cancela mientras no tenga entregas.
- **Línea «Maestros»:** se entrega por «Pago a maestros»; no se entrega desde la distribución para no contarla dos veces.
- **Cortes de caja** (diario, semanal, mensual, anual): cifras de efectivo y banco por separado, saldo inicial (sugerido del último corte cerrado), movimientos extraordinarios y ajustes. Estados: Abierto → En revisión (contador) → Cerrado (directora/administrador). Solo el administrador reabre un corte cerrado, con motivo.
- **Cierre:** un periodo cerrado rechaza pagos, cancelaciones, gastos operativos, pagos a maestros, entregas de distribución y movimientos con fecha dentro del periodo. Se corrige con un ajuste en la fecha actual (auditable).
- **Exportación:** PDF (con logo) y CSV de cada corte; CSV de cada distribución.
- Base de tiempo: pagos por fecha de pago; el dinero «confirmado» por fecha de confirmación del contador (hora de México).

## Bloque 10 (sitio público, dashboards y cierre)
- Despliega: `firebase deploy --only firestore:rules,functions` y `npm run build`.
- **Sitio público:** inicio, nosotros, cursos de inglés y computación, beneficios, modalidades y costos, preguntas frecuentes y contacto, con selector de WhatsApp. Los **precios** salen de los programas marcados «Publicar en el sitio» (Académico → Programas), así que nunca difieren de los reales. El texto inicial solo usa datos ya definidos por la academia.
- **Editor «Página Pública»** (directora y administrador; se agregó al menú de ambos): contenido, listas de cursos, beneficios y preguntas frecuentes sin tocar código.
- **Auditoría de configuración:** ya no se escribe `academySettings` desde el navegador. La función `saveAcademySettings` valida cada campo, rechaza campos desconocidos y guarda en `auditLogs` el antes y después. Solo el administrador cambia datos institucionales y WhatsApp.
- **Dashboards con gráficas** para administrador/directora, maestro, contador, padre y alumno (gráficas en SVG propio, sin dependencias). Algunos indicadores leen colecciones completas (límite de 2000 registros) y, para el maestro, hasta 40 alumnos; si crece mucho, conviene pasar a contadores agregados.
- **Expediente → pestaña «Reportes»:** reportes mensuales del alumno (familia solo los aprobados, con PDF).
- **Contador → «Reportes»:** cobranza, entregas, gastos operativos y graduación con exportación a CSV.

## Bloque 11 (calidad y entrega)
- **Pruebas:** `npm test` (20 pruebas de cálculos, ejecutadas) y `npm run test:rules` (pruebas de seguridad con emulador; requieren Java y `npm install`).
- **Cálculos separados:** la lógica financiera y del calendario vive en módulos puros (`functions/src/finance.ts`, `src/lib/calc.ts`) que usan las funciones y las pruebas.
- **Seguridad:** ver `docs/SEGURIDAD.md` (correcciones y limitaciones conocidas). Se agregó Auditoría (Configuración) y cambio de rol (Usuarios).
- **Calendario visual** de clases (vista mensual) en el expediente del alumno.
- **Despliegue y pruebas de aceptación:** `docs/DESPLIEGUE.md`, `docs/PRUEBAS.md`. **Datos de demostración:** `scripts/seed-demo.mjs` (se niega a correr en un proyecto que parezca producción).

## Alumnos individuales (clases mixtas)
- **Registro:** en Alumnos → «Alumno individual (horario propio)»: programa, maestro, fecha de la primera clase y de 1 a 4 clases por semana, cada una con su día, hora y tipo (fin de semana / entre semana). Muestra el costo semanal (cada clase cuesta según su tipo).
- **Calendario:** se genera el plan anual (12 meses) con el tipo de cada clase. Con 2 clases por semana: 4 normales, 2 culturales y 2 de evaluación al mes (igual que un grupo). Con 1 clase por semana la evaluación del mes es una sola clase (escrito y oral). Internamente cada alumno individual tiene un grupo propio (`ind_<id>`), así que asistencia, calificaciones, reportes y progreso funcionan igual.
- **Pagos por tipo de clase:** el formulario pide clases entre semana y clases de fin de semana (se sugieren solas cuando el monto solo se puede descomponer de una manera). Graduación ($5), parte del maestro ($25), distribución, entregas y pago a maestros se calculan por cada clase según su tipo.
- **Despliegue:** `firebase deploy --only functions:recordPayment,functions:createHandoff,hosting` (cambiaron esas dos funciones y el sitio). Los pagos anteriores siguen funcionando.

## Horario del maestro y cancelación de clases
- **Mi Horario** (maestro): vista semanal de todas sus clases (de grupo e individuales) con hora, grupo o alumno, tipo y tema; navegación por semana. Administrador y directora ven el de cualquier maestro en **Horarios**.
- **Solicitar cancelación** (padre o alumno): en el calendario del alumno, vista Lista, solo para clases próximas. Va con motivo al maestro.
- **El maestro acepta o rechaza** (con motivo) desde Mi Horario. Al aceptar: en un alumno individual la clase queda *cancelada* (no cuenta en su progreso ni en el horario); en un alumno de grupo su asistencia queda como *falta justificada* (no baja su porcentaje) y la clase del grupo sigue. Todo queda en auditoría.
- **Reponer o cancelar:** al solicitar, la familia elige. Si repone, propone una fecha futura (máx. 90 días) en un día del **mismo tipo** que la clase: entre semana = lunes a jueves; fin de semana = viernes, sábado o domingo (constante `TYPE_DAYS`). Al aceptar, se crea la clase de reposición (solo de ese alumno).
- **Dinero:** si la clase ya estaba pagada por adelantado (clases pagadas > clases impartidas), al aceptar se genera un **ajuste de −1 clase** (un «pago» de $0 con clases negativas) y esa clase deja de contarse en TODOS los rubros: distribución (renta, contador, graduación, maestros…), pago a maestros, graduación y resumen del alumno. El dinero queda visible como «por asignar». Al impartirse la reposición (botón «Marcar impartida» en Mi Horario, o al guardar su asistencia) se genera un ajuste de **+1** y vuelve a contarse. Si la clase no estaba pagada aún, no hay ajuste de dinero.
- **Cancelar sin reposición:** el ajuste de −1 queda permanente; el sistema no devuelve dinero por sí solo (queda «por asignar» para que el contador decida devolución o abono).
- **Despliegue:** `firebase deploy --only firestore:rules,firestore:indexes,functions:requestClassCancellation,functions:decideClassRequest,functions:completeMakeup,functions:cancelRecord,functions:saveAcademySettings,hosting`. Hay índices nuevos (tardan unos minutos). Después da el permiso público de Cloud Run a las dos funciones nuevas (igual que a las anteriores).
- **Limitación:** el horario usa el maestro con el que se generó cada clase; si cambias el maestro de un grupo, las clases ya generadas siguen apareciendo con el maestro anterior.

## Libros
- **Admin → Libros:** título, autor, descripción, precio y disponibilidad. Los disponibles aparecen en la sección «Libros» de la página pública, con botón de WhatsApp («Lo quiero»).
- **Formas de pago:** en Configuración se capturan el banco (BBVA), el titular, la CLABE (18 dígitos) o tarjeta (16) y el enlace de PayPal (`https://paypal.me/…`). Si hay datos, se muestran bajo los libros.
- **Compra con saldo de impresiones** (padre o alumno, menú «Libros»): **saldo = clases pagadas × $10 (línea «Impresiones», con la regla de la fecha de cada pago) − gastos de impresión registrados − saldo ya usado en libros**. Las cancelaciones restan y las reposiciones suman, igual que en los demás rubros. El saldo cubre hasta el precio del libro y el resto se paga por transferencia BBVA o PayPal.
- **Pedido:** al pedir se reserva el saldo (no se puede gastar dos veces) y se genera folio LIB-…; si el saldo alcanza, queda pagado. El administrador (Libros → Pedidos) **confirma el pago** con la referencia, y eso registra un **ingreso en banco** en el corte de caja; luego marca la **entrega**. Un pedido pendiente de pago se cancela (libera el saldo).
- **Distribución:** la parte pagada con saldo pasa de «Impresiones» a una línea «Venta de libros (con saldo de impresiones)»; el total asignado no cambia. Si se cancela la distribución, el saldo vuelve a quedar sin aplicar.
- **No hay inventario:** el catálogo marca disponible/oculto, no lleva existencias.
- **Despliegue:** `firebase deploy --only firestore:rules,functions:getBookBalance,functions:requestBookOrder,functions:confirmBookPayment,functions:deliverBookOrder` y después `functions:cancelBookOrder,functions:buildDistribution,functions:cancelDistribution,hosting` (en dos tandas por la cuota). Da el permiso público de Cloud Run a las funciones nuevas.

## Clases de computación
- **Programa:** se crea en Académico → Programas con los mismos precios ($300 entre semana, $250 fin de semana) y se elige la **estructura del mes**: *inglés* (2 semanas de clase, 1 cultural, 1 de evaluación escrito + oral) o *computación* (todas las clases normales y **una evaluación práctica al final de cada mes**, sin semana cultural). Los programas existentes siguen con la estructura de inglés.
- **Calendario:** cada grupo o alumno individual genera su plan con la estructura de su programa. Con 2 clases por semana: 7 normales + 1 evaluación al mes (96 al año). Con 1 clase por semana: 3 normales + 1 evaluación (48). La evaluación es siempre la última clase del mes.
- **Calificaciones y reportes:** en computación se registra **una sola calificación** de evaluación (0–10); el reporte mensual y su PDF muestran «Evaluación» en lugar de escrito y oral.
- **Dinero:** pagos, graduación, pago a maestros, distribución y cortes dependen del tipo de clase (entre semana / fin de semana), no del programa; computación usa las mismas reglas de reparto.
- **Un niño con inglés y computación:** se registra un expediente por programa, vinculados al mismo padre.
