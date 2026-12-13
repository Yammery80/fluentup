# Guía de despliegue — Fluent Up Academy

## 1. Requisitos
- Node.js 20 o superior y `npm`.
- Firebase CLI: `npm i -g firebase-tools` y `firebase login`.
- Un proyecto de Firebase **con plan Blaze** (las Cloud Functions lo requieren; tiene cuota gratuita).
- Para las pruebas de reglas: Java 11+ (lo pide el emulador de Firestore).

## 2. Proyectos separados (producción y demostración)
Crea **dos proyectos**: `fluentup-prod` y `fluentup-demo`. Los datos de demostración solo se cargan en el segundo o en el emulador; el script `scripts/seed-demo.mjs` se niega a correr si el id del proyecto no contiene `demo`, `dev`, `test` o `staging`.
```
cp .firebaserc.example .firebaserc      # edita los ids
firebase use fluentup-demo              # o fluentup-prod
```

## 3. Configurar el proyecto (una vez por proyecto)
1. Authentication → activar **Correo y contraseña**.
2. Firestore → crear base de datos (modo producción) en una región cercana (por ejemplo `us-central1` o `northamerica-south1`).
3. Storage → activar. **CORS** (necesario para que el logo salga en los PDF): crea `cors.json` con `[{"origin":["*"],"method":["GET"],"maxAgeSeconds":3600}]` y ejecuta `gsutil cors set cors.json gs://TU_BUCKET`.
4. Project settings → Web app: copia las claves a `.env` (basado en `.env.example`).
5. Recomendado: activar **App Check** (reCAPTCHA Enterprise) para Firestore, Storage y Functions, y fijar alertas de presupuesto en Google Cloud.

## 4. Instalar y probar
```
npm install && npm --prefix functions install
npm test                  # pruebas de cálculos (no necesitan Firebase)
npm run test:rules        # pruebas de seguridad con el emulador
npm run build             # compila el sitio
```

## 5. Desplegar
```
firebase deploy --only firestore:rules,firestore:indexes,storage,functions
firebase deploy --only hosting      # si usas Firebase Hosting (configura "hosting" en firebase.json: public=dist, rewrite ** → /index.html)
```
Los índices tardan unos minutos en crearse; hasta entonces algunas pantallas pueden mostrar error en consola con un enlace para crearlos.

### Si Google dice «Quota exceeded for total allowable CPU per project per region»
Un proyecto nuevo tiene poca cuota y no admite actualizar todas las funciones a la vez. Despliégalas de una en una (es seguro repetirlo; las que no cambiaron se omiten):
```
bash scripts/deploy-functions.sh
```
o solo algunas: `bash scripts/deploy-functions.sh recordPayment createTeacherPayment`. Después de crear una función por primera vez hay que darle el permiso público de Cloud Run (ver el mensaje de despliegue). Si el problema persiste, pide un aumento en Google Cloud → Cuotas → «Cloud Run Admin API: Total CPU allocation, per region».

## 6. Primer administrador (producción)
```
npm i firebase-admin
GOOGLE_APPLICATION_CREDENTIALS=cuenta-servicio.json node scripts/make-admin.mjs correo@x.com "Nombre Completo" ContraseñaTemporal
```
Cámbiala al entrar. Después el administrador crea al resto desde **Usuarios** (se entrega un enlace para que cada persona cree su contraseña).

## 7. Datos de demostración (solo emulador o proyecto demo)
```
npm run emulators      # terminal 1  (con VITE_USE_EMULATORS=true en .env)
FIRESTORE_EMULATOR_HOST=localhost:8080 FIREBASE_AUTH_EMULATOR_HOST=localhost:9099 GCLOUD_PROJECT=demo-fluentup node scripts/seed-demo.mjs --yes
npm run dev            # terminal 2
```
Usuarios: `demo-{admin,directora,maestro,contador,padre,alumno}@fluentup.test`, contraseña `Demo-12345`.

## 8. Respaldos y operación
- Activa la **recuperación a un punto en el tiempo** de Firestore (7 días) y programa exportaciones periódicas: `gcloud firestore export gs://TU_BUCKET_RESPALDOS`.
- Revisa mensualmente: Auditoría (Configuración → Auditoría), cortes cerrados y usuarios desactivados.
- Al desactivar a alguien, su sesión actual puede seguir vigente hasta 1 hora (limitación de Firebase Auth); no puede iniciar sesión de nuevo.

## 9. Lista antes de abrir al público
- [ ] `npm test` y `npm run test:rules` en verde.
- [ ] Las 10 pruebas de `docs/PRUEBAS.md` completadas en el proyecto demo.
- [ ] CORS del bucket configurado y logo visible en un PDF.
- [ ] App Check y alertas de presupuesto activos.
- [ ] Reglas de distribución revisadas por el contador (Finanzas → Distribución → Reglas).
- [ ] Programas publicados con los precios correctos y WhatsApp verificado.
