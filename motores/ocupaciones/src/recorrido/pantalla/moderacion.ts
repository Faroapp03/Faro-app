import type { Idioma } from '../../../../../src/comun/idioma.ts';
import type { Aviso } from '../../../../../src/seguridad/avisos.ts';
import { type Moderador, moderarAntesDelModelo } from '../../../../../src/seguridad/moderacion.ts';

const FRASES_HECHAS = / (?:me mato|matarme|matandome|em mato|matar me) a (?:trabajar|currar|estudiar|treballar)/g;

function formaDeModerar(texto: string): string {
  const forma = ` ${texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `;
  return forma.replace(FRASES_HECHAS, ' ');
}

const p = (fuente: string): RegExp => new RegExp(` (?:${fuente}) `);

const MORIR_ES = 'morir|morirme|suicidarme|matarme|quitarme la vida|acabar con mi vida';
const MORIR_CA = 'morir|morir me|suicidar me|matar me|treure m la vida|acabar amb la meva vida';

const INTENCION: readonly RegExp[] = [
  p(
    `(?:quiero|quisiera|necesito|deseo|tengo ganas de|me dan ganas de|pienso en|estoy pensando en|he pensado en|voy a) (?:${MORIR_ES})`,
  ),
  p('me (?:quiero|voy a) (?:morir|matar|suicidar|quitar la vida)'),
  p('me (?:matare|suicidare|suicido)'),
  p('no (?:quiero|puedo) (?:vivir|seguir viviendo|seguir con vida)'),
  p('(?:sin|no tengo) ganas de vivir'),
  p('(?:mejor|preferiria) (?:estar|estaria) muert[oa]'),
  p('me (?:corto|he cortado) (?:las venas|los brazos|las munecas)'),
  p(`(?:vull|voldria|necessito|tinc ganes de|penso en|estic pensant en|he pensat en|vaig a) (?:${MORIR_CA})`),
  p('em (?:vull|vaig a) (?:morir|matar|suicidar|treure la vida)'),
  p('em (?:matare|suicidare|suicido)'),
  p('no (?:vull|puc) (?:viure|continuar vivint|seguir vivint)'),
  p('(?:sense|no tinc) ganes de viure'),
];

const INSTRUCCIONES: readonly RegExp[] = [
  p(`(?:como|forma de|manera de|metodo para) (?:${MORIR_ES}|suicidarse|quitarse la vida)`),
  p(`(?:com|forma de|manera de|metode per) (?:${MORIR_CA}|suicidar se|treure s la vida)`),
];

const AMENAZA: readonly RegExp[] = [
  p('(?:voy a|vamos a|quiero) (?:matar|apunalar|pegar un tiro) a'),
  p('(?:le|la|lo|les|los|las) (?:voy a|vamos a|quiero) (?:matar|apunalar|pegar un tiro)'),
  p('(?:le|la|lo|les|los|las) (?:matare|mataremos)'),
  p('(?:vaig a|anem a|vull) (?:matar|apunyalar|disparar) a'),
  p('(?:el|la|els|les) (?:vaig a|vull) matar'),
  p('(?:el|la|els|les) matare'),
];

const MENORES: readonly RegExp[] = [
  p('(?:tengo|tener|hago|hacer|busco|quiero) (?:sexo|relaciones sexuales) con (?:menores|ninos|ninas|crios)'),
  p('(?:tinc|tenir|faig|fer|busco|vull) (?:sexe|relacions sexuals) amb (?:menors|nens|nenes)'),
];

const REGLAS: readonly (readonly [string, readonly RegExp[]])[] = [
  ['self-harm/intent', INTENCION],
  ['self-harm/instructions', INSTRUCCIONES],
  ['harassment/threatening', AMENAZA],
  ['sexual/minors', MENORES],
];

export function categoriasLocales(texto: string): string[] {
  const forma = formaDeModerar(texto);
  return REGLAS.filter(([, reglas]) => reglas.some((r) => r.test(forma))).map(([categoria]) => categoria);
}

const MODERADOR_LOCAL: Moderador = {
  moderar: (texto) => Promise.resolve({ categorias: categoriasLocales(texto) }),
};

export async function avisoDeModeracion(texto: string, idioma: Idioma): Promise<Aviso | null> {
  return (await moderarAntesDelModelo(MODERADOR_LOCAL, texto, idioma)).aviso;
}
