export const BANDERA_DE_FIRMA_MCP = 'webcrypto_modern_algorithms';
export const BANDERAS_DE_CURSOS: readonly string[] = ['global_fetch_strictly_public'];
export const BANDERAS_DEL_PRINCIPAL: readonly string[] = [...BANDERAS_DE_CURSOS, BANDERA_DE_FIRMA_MCP];

export function usaFetchPublico(flags: unknown): flags is string[] {
  return (
    Array.isArray(flags) &&
    flags.every((flag) => typeof flag === 'string' && /^[a-z][a-z0-9_]*$/.test(flag)) &&
    new Set(flags).size === flags.length &&
    flags.includes('global_fetch_strictly_public') &&
    !flags.includes('global_fetch_private_origin')
  );
}

export function banderasDelPrincipal(flags: unknown): flags is string[] {
  return usaFetchPublico(flags) && flags.includes(BANDERA_DE_FIRMA_MCP);
}

export function banderasDeCursos(flags: unknown): flags is string[] {
  return usaFetchPublico(flags) && !flags.includes(BANDERA_DE_FIRMA_MCP);
}

export function banderasCompartidasConCursos(delPrincipal: readonly string[]): string[] {
  return delPrincipal.filter((flag) => flag !== BANDERA_DE_FIRMA_MCP);
}
