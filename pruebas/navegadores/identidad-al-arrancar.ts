import { IDENTIDAD_WEB } from '../../src/comun/identidad-web.ts';

export function identidadAlArrancar(
  motor: string,
  otrosDeChromium: readonly string[] = [],
  agente: string = IDENTIDAD_WEB['User-Agent'],
): { args?: string[]; firefoxUserPrefs?: Record<string, string> } {
  if (motor === 'chromium') {
    return { args: [`--user-agent=${agente}`, ...otrosDeChromium] };
  }
  return motor === 'firefox' ? { firefoxUserPrefs: { 'general.useragent.override': agente } } : {};
}
