#!/usr/bin/env bash
# Despliega las Cloud Functions de una en una, con una pausa entre cada una.
# Sirve cuando Google responde «Quota exceeded for total allowable CPU per project per region» al desplegar todas juntas.
# Es seguro repetirlo: las funciones que no cambiaron se omiten solas.
# Uso:  bash scripts/deploy-functions.sh                      (todas)
#       bash scripts/deploy-functions.sh recordPayment createTeacherPayment   (solo esas)
cd "$(dirname "$0")/.."
if [ "$#" -gt 0 ]; then names=("$@"); else names=($(grep -o "^export const [A-Za-z]*" functions/src/index.ts | awk '{print $3}')); fi
failed=()
for f in "${names[@]}"; do
  echo "=== $f ==="
  if ! firebase deploy --only "functions:$f"; then failed+=("$f"); fi
  sleep 25
done
echo; if [ "${#failed[@]}" -gt 0 ]; then echo "Fallaron: ${failed[*]}"; echo "Espera unos minutos y repite: bash scripts/deploy-functions.sh ${failed[*]}"; else echo "Todas las funciones quedaron desplegadas."; fi
