#!/usr/bin/env bash
set -euo pipefail
tope_s="$1"
intentos="$2"
gracia_s="$3"
shift 3
cerrojos='^(/var/lib/apt/lists/lock|/var/cache/apt/archives/lock|/var/lib/dpkg/lock|/var/lib/dpkg/lock-frontend)$'

grupo_vivo() { kill -0 -- "-$1" 2> /dev/null; }

grupo_terminado() {
  local fin=$((SECONDS + $2))
  while grupo_vivo "$1" && ((SECONDS < fin)); do sleep 1; done
  ! grupo_vivo "$1"
}

cortar() {
  kill -TERM -- "-$1" 2> /dev/null || ! grupo_vivo "$1"
  if ! grupo_terminado "$1" "$gracia_s"; then
    kill -KILL -- "-$1" 2> /dev/null || ! grupo_vivo "$1"
    if ! grupo_terminado "$1" "$gracia_s"; then
      echo "La instalación de bibliotecas no terminó ni tras cortarla: no se reintenta." >&2
      exit 1
    fi
  fi
  wait "$1" || true
}

dejar_listo() {
  if lslocks --noheadings --output PATH | grep -Eq "$cerrojos"; then
    echo 'APT o dpkg siguen ocupados por otro proceso tras el corte: no se reintenta.' >&2
    exit 1
  fi
  local auditoria
  if ! auditoria="$(dpkg --audit)" || [[ -n "$auditoria" ]]; then
    echo 'dpkg quedó a medias con el corte: se terminan de configurar sus paquetes antes de reintentar.' >&2
    dpkg --configure -a
  fi
}

for ((intento = 1; intento <= intentos; intento++)); do
  inicio=$SECONDS
  set -m
  "$@" &
  grupo=$!
  set +m
  while kill -0 "$grupo" 2> /dev/null && ((SECONDS - inicio < tope_s)); do sleep 1; done
  if ! kill -0 "$grupo" 2> /dev/null; then
    estado=0
    wait "$grupo" || estado=$?
    if ((estado == 0)); then
      echo "Las bibliotecas de los navegadores quedaron instaladas en $((SECONDS - inicio)) s (intento ${intento} de ${intentos})."
    fi
    exit "$estado"
  fi
  cortar "$grupo"
  if ((intento == intentos)); then
    echo "El espejo de Ubuntu no envió datos a ritmo útil en ninguno de los ${intentos} intentos de ${tope_s} s." >&2
    exit 1
  fi
  echo "El espejo de Ubuntu no envía datos a ritmo útil (más de ${tope_s} s): se corta y se reintenta, intento $((intento + 1)) de ${intentos}." >&2
  dejar_listo
done
