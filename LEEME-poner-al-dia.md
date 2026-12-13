# Poner al día + corte + saldo inicial

Copia estos archivos encima de los de tu proyecto (misma ruta). Archivo nuevo: CatchUpPage.tsx y CutoffPage.tsx; el resto son modificados.

Despliegue:
  firebase deploy --only functions:setOpeningClasses,functions:saveAcademySettings,hosting
Después da el permiso público de Cloud Run a `setOpeningClasses` (igual que a las demás funciones nuevas).
No cambian reglas ni índices.

Orden de uso:
1. Admin → Configuración → «Corte y saldo inicial»: fecha de corte, frecuencia y clases ya pagadas por adelantado.
2. Maestro → Calendario: generar el plan con la fecha REAL de la primera clase del grupo (o del alumno individual).
3. Maestro → «Poner al Día»: por cada clase pasada, «sí hubo / no hubo» y asistencia.
4. Expediente del alumno → Calendario → Lista: columna «Pago» (histórica, sin pagar, pagada, entregada, confirmada).

## Cambio: precio por clase y alumnos sin grupo
Solo frontend (hosting). Las funciones no cambian: el programa sigue guardando `weeklyCents` (= 2 × costo por clase) para pagos y sitio público.
- Académico → Programas: se captura el costo de UNA clase (entre semana y fin de semana).
- Alumnos: todos se registran con su horario propio (1 a 7 clases por semana, cada una con día, tipo y hora; se pueden combinar).
- Se quitó «Grupos» / «Mis Grupos» del menú. Los grupos ya creados siguen existiendo y funcionando (alumnos, asistencia, pagos).
Despliegue: npm run build && firebase deploy --only hosting
