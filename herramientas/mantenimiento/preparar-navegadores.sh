#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
: "${RUNNER_TEMP:?Falta el directorio temporal del runner}"
: "${GITHUB_ENV:?Falta el registro del entorno del job}"

reintentos_apt=6
espera_apt_s=4
tope_intento_apt_s=71
intentos_apt=3
gracia_apt_s=5

if (($# == 0)); then
  echo 'Indica los motores que se instalan: chromium, firefox o webkit.' >&2
  exit 2
fi
for motor in "$@"; do
  case "$motor" in
    chromium | firefox | webkit) ;;
    *)
      echo "No se conoce el motor «${motor}»: se admiten chromium, firefox y webkit." >&2
      exit 2
      ;;
  esac
done

privado="$(mktemp -d "$RUNNER_TEMP/navegadores-entorno.XXXXXX")"
mkdir "$privado/home" "$privado/tmp"
cache="$RUNNER_TEMP/navegadores-cache"
nodo="$(command -v node)"
cli="$PWD/node_modules/playwright-core/cli.js"
limpio() {
  env -i PATH="$PATH" HOME="$privado/home" TMPDIR="$privado/tmp" LANG=C.UTF-8 \
    PLAYWRIGHT_BROWSERS_PATH="$cache" "$@"
}

probar_motores() {
  limpio "$nodo" --input-type=module -e '
    import * as playwright from "playwright-core";
    const [modo, ...motores] = process.argv.slice(1);
    for (const nombre of motores) {
      try {
        const navegador = await playwright[nombre].launch({ headless: true });
        await navegador.close();
      } catch (error) {
        if (modo === "estricto") throw error;
        console.error(`${nombre} no arranca sin sus bibliotecas: ${String(error.message).split("\n")[0]}`);
        console.log(nombre);
      }
    }
  ' "$@"
}

instalar_bibliotecas() {
  local red="$privado/apt-red.conf" lista="$privado/fuentes-oficiales.list" piezas="$privado/fuentes.d"
  local arquitectura
  arquitectura="$(dpkg --print-architecture)"
  mkdir "$piezas"
  {
    if [[ -f /etc/apt/apt.conf ]]; then printf '#include "/etc/apt/apt.conf";\n'; fi
    printf 'Acquire::Retries "%d";\n' "$reintentos_apt"
    printf 'Acquire::http::Timeout "%d";\nAcquire::https::Timeout "%d";\n' "$espera_apt_s" "$espera_apt_s"
    limpio "$nodo" herramientas/red/configurar-apt.ts fuentes "$lista" "$piezas" "$arquitectura"
  } > "$red"
  {
    limpio "$nodo" herramientas/red/configurar-apt.ts identidad
    printf 'Dir::Etc::main "%s";\n' "$red"
  } > "$privado/apt.conf"

  local esperado vigente
  esperado="$(printf "reintentos='%d'\nespera_http='%d'\nespera_https='%d'\nfuentes='%s'\npiezas='%s'" \
    "$reintentos_apt" "$espera_apt_s" "$espera_apt_s" "$lista" "$piezas")"
  vigente="$(limpio APT_CONFIG="$privado/apt.conf" apt-config shell \
    reintentos Acquire::Retries espera_http Acquire::http::Timeout espera_https Acquire::https::Timeout \
    fuentes Dir::Etc::sourcelist piezas Dir::Etc::sourceparts)"
  if [[ "$vigente" != "$esperado" ]]; then
    echo 'APT no usa los reintentos, las esperas ni las fuentes de la preparación de los navegadores.' >&2
    exit 1
  fi

  sudo env -i PATH="/usr/sbin:/usr/bin:/sbin:/bin" HOME="$privado/home" TMPDIR="$privado/tmp" LANG=C.UTF-8 \
    APT_CONFIG="$privado/apt.conf" bash "$PWD/herramientas/mantenimiento/apt-con-tope.sh" \
    "$tope_intento_apt_s" "$intentos_apt" "$gracia_apt_s" "$nodo" "$cli" install-deps "$@"
}

primero=1
for motor in "$@"; do
  if ((primero == 0)); then sleep 2; fi
  primero=0
  limpio "$nodo" --require "$PWD/herramientas/red/identidad-http.cjs" "$cli" install "$motor"
done

sin_bibliotecas="$(probar_motores anotar "$@")"
faltan=()
for motor in $sin_bibliotecas; do faltan+=("$motor"); done
if ((${#faltan[@]} > 0)); then
  instalar_bibliotecas "${faltan[@]}"
  probar_motores estricto "$@"
fi
printf 'PLAYWRIGHT_BROWSERS_PATH=%s\n' "$cache" >> "$GITHUB_ENV"
