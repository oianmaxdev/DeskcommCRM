#!/usr/bin/env bash
# Pré-voo HTTP local. Não substitui ensaio na interface nem valida credenciais de IA.
set -euo pipefail
base="${1:-http://localhost:3111}"
case "$base" in
  http://localhost:[0-9]*|http://127.0.0.1:[0-9]*) ;;
  *) echo 'Informe apenas a origem HTTP local da demo (ex.: http://localhost:3111).' >&2; exit 2 ;;
esac
if [[ ! "$base" =~ ^http://(localhost|127\.0\.0\.1):[0-9]+$ ]]; then
  echo 'A origem não pode conter caminho, query ou credenciais.' >&2; exit 2
fi
command -v curl >/dev/null || { echo 'curl não está instalado.' >&2; exit 2; }
falhas=0
checar() {
  local caminho="$1" esperados="$2" codigo
  if ! codigo="$(curl --silent --show-error --connect-timeout 3 --max-time 10 --output /dev/null --write-out '%{http_code}' "$base$caminho")"; then
    echo "FALHOU: $caminho não respondeu."; falhas=$((falhas + 1)); return
  fi
  case " $esperados " in
    *" $codigo "*) echo "OK: $caminho ($codigo)" ;;
    *) echo "FALHOU: $caminho retornou $codigo; esperado: $esperados."; falhas=$((falhas + 1)) ;;
  esac
}
checar / '200'
checar /login '200'
checar /app '307 302 303'
if ((falhas)); then echo "Pré-voo reprovado: $falhas falha(s)." >&2; exit 1; fi
echo 'HTTP local respondeu. Ainda é necessário conferir credencial de IA, receptor Meta e cenário pela interface.'
