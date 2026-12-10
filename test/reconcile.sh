#!/usr/bin/env bash
set -euo pipefail
# Ejecutar únicamente contra la instalación de pruebas y sus datos ficticios.
if [[ "${COMPOSE_STANDALONE:-0}" == 1 ]]; then
  compose=(docker-compose)
else
  compose=(docker compose)
fi
compose+=(--env-file .env.example)
booking="$(node --input-type=module -e 'import {readFileSync} from "node:fs"; console.log(JSON.parse(readFileSync(process.env.TEST_STATE ?? "/tmp/nao-e2e-state.json","utf8")).first.id)')"
[[ "$booking" =~ ^[a-f0-9-]{36}$ ]]
sql() {
  "${compose[@]}" exec -T postgres sh -c 'psql -XAt --set=ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"' sh "$1"
}
[[ "$(sql "SELECT result FROM anticipos.events WHERE booking='$booking' AND action='aprobado'")" == aplicado ]]
if sql 'SET ROLE reservas; SELECT booking FROM anticipos.payments LIMIT 1' >/dev/null 2>&1; then
  echo 'La credencial de reservas puede leer anticipos' >&2
  exit 1
fi
if sql 'SET ROLE anticipos; SELECT id FROM reservas.bookings LIMIT 1' >/dev/null 2>&1; then
  echo 'La credencial de anticipos puede leer reservas' >&2
  exit 1
fi
"${compose[@]}" stop reservas >/dev/null
trap '"${compose[@]}" start reservas >/dev/null' EXIT
# Simula que reservas hizo commit, pero anticipos perdió el acuse de recibo.
sql "UPDATE anticipos.events SET result=NULL WHERE booking='$booking' AND action='aprobado'" >/dev/null
sleep 7
[[ "$(sql "SELECT count(*) FROM anticipos.events WHERE booking='$booking' AND action='aprobado' AND result IS NULL")" == 1 ]]
"${compose[@]}" start reservas >/dev/null
trap - EXIT
for ((attempt=0;attempt<15;attempt++)); do
  if [[ "$(sql "SELECT result FROM anticipos.events WHERE booking='$booking' AND action='aprobado'")" == aplicado ]]; then
    [[ "$(sql "SELECT count(*) FROM reservas.history WHERE booking='$booking' AND action='confirmada'")" == 1 ]]
    echo 'Reconciliación y aislamiento de esquemas verificados después de interrumpir reservas.'
    exit 0
  fi
  sleep 1
done
echo 'La confirmación quedó sin reconciliar' >&2
exit 1
