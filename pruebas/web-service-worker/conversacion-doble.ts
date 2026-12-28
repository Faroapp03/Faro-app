export const dicho: string[] = [];
const clave = (parte: unknown) => (parte as { clave?: string } | undefined)?.clave ?? String(parte);
export function mostrarEspera(aviso: unknown): void {
  dicho.push(`espera ${clave(aviso)}`);
}
export function actualizarEspera(aviso: unknown): void {
  dicho.push(`espera ${clave(aviso)}`);
}
export function quitarEspera(): void {
  dicho.push('sin espera');
}
export function ofrecerSugerencias(opciones: { texto: unknown }[]): undefined {
  dicho.push(`sugerencias ${opciones.map(({ texto }) => clave(texto)).join(', ')}`);
  return undefined;
}
export function mostrarError(explicacion: unknown): void {
  dicho.push(`fallo ${clave(explicacion)}`);
}
export function avisarDelFallo(error: { explicacion?: unknown }, avisar = mostrarError): void {
  avisar(error.explicacion);
}
export function enfocar(): void {}
