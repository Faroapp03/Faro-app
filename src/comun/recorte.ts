const SUSTITUTO_ALTO = { desde: 0xd800, hasta: 0xdbff } as const;

export function recortarEnPalabras(texto: string, letras: number): string {
  if (texto.length <= letras) {
    return texto;
  }
  const ultima = texto.charCodeAt(letras - 2);
  const partido = ultima >= SUSTITUTO_ALTO.desde && ultima <= SUSTITUTO_ALTO.hasta;
  const cabe = texto.slice(0, partido ? letras - 2 : letras - 1);
  const espacio = /\s\S*$/.exec(cabe)?.index ?? -1;
  const entero = /\s/.test(texto[letras - 1] as string) || espacio <= 0 ? cabe : cabe.slice(0, espacio);
  return `${entero.replace(/[\s,;:.]+$/, '')}…`;
}
