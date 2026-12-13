# Revisión de seguridad

## Cómo está protegido
- **Permisos en el servidor:** Firestore Security Rules + Cloud Functions. El rol y el estado activo viajan en la sesión (custom claims) y solo las funciones los asignan.
- **Dinero:** nada se escribe desde el navegador. Pagos, entregas, pagos a maestros, distribuciones y cortes son transacciones en Cloud Functions, con identificador de solicitud (reintentos no duplican), cancelaciones con motivo y auditoría (importe anterior y nuevo).
- **Menores:** cada alumno solo lo ve él, sus padres vinculados, su maestro y el personal directivo. Los vínculos (`guardianUids`, `userId`) solo los escribe una función.
- **Videos:** enlaces de Drive validados por dominio; el enlace solo lo leen el alumno, sus padres, su maestro y la dirección. La casilla obliga al maestro a confirmar que compartió el video solo con el tutor.
- **Cierre de periodos:** un corte cerrado bloquea cambios con fecha dentro del periodo; solo se corrige con ajustes.
- **Configuración:** el navegador no escribe `academySettings`; una función valida campos y audita cambios.
- **Contraseñas:** nunca se guardan en Firestore; se entregan enlaces para crearlas.

## Revisado y corregido en este bloque
1. El maestro podía mover a un alumno a un grupo de otro maestro → ahora las reglas lo impiden.
2. Exportaciones CSV: textos que empiezan con `= + - @` podían ejecutarse como fórmulas en Excel → se neutralizan.
3. La administración no podía consultar auditorías ni cambiar roles → se agregó la pantalla de Auditoría y el cambio de rol con motivo.
4. Error de compilación en las funciones (declaraciones duplicadas) detectado al reverificar el código.

## Limitaciones conocidas (decisiones a tomar)
- **Sesión tras desactivar a un usuario:** puede seguir vigente hasta 1 hora. Se revocan los tokens de renovación, pero un token ya emitido vive su hora.
- **Directorio de padres:** cualquier maestro puede listar nombre y correo de todos los padres (para vincular a padres con varios hijos). Si no es aceptable, se puede cambiar por una búsqueda por correo en una función.
- **Reportes mensuales:** las cifras de asistencia y calificación del reporte las calcula el navegador del maestro; la directora las revisa, pero una persona técnica podría alterarlas antes de enviarlas. Para endurecerlo, calcularlas en una función.
- **Grupos y clases** son legibles por cualquier usuario con sesión (sin datos personales).
- **Sin App Check ni límites de uso** por defecto: actívalos en el proyecto.
- **Indicadores del dashboard** leen colecciones completas (hasta 2000 registros); con mucho crecimiento conviene contadores agregados.
- **Sucursales:** existe el campo `branchId`, pero no hay administración de sucursales ni filtros por sucursal.
- **Datos de pago públicos:** la CLABE o tarjeta y el enlace de PayPal que captures en Configuración se muestran en la página pública (sección Libros). Es lo habitual para recibir transferencias, pero cualquiera podrá verlos; usa una cuenta destinada a esos cobros.
- **Libros:** el catálogo lo edita el administrador directamente desde el navegador (las reglas de Firestore validan los datos), por lo que sus cambios no quedan en la bitácora de auditoría.
