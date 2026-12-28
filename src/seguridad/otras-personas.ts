import { type SinMayusculas, sinDistinguirMayusculas } from '../comun/sin-distinguir-mayusculas.ts';

export interface ContextoDelRol {
  readonly cualquierOrigen: boolean;
  readonly minusculas: boolean;
  readonly llamado: boolean;
}

export interface Papel {
  readonly desde: number;
  readonly contexto: ContextoDelRol;
}

const ROLES = [
  'jef[ea]s? encargad[oa]s? supervisor(?:a|as|es|s)? coordinador(?:a|as|es|s)? gerentes? director(?:a|as|es|s)?',
  'responsables? compañer[oa]s? compis? colegas? soci[oa]s? client[ea]s? pacientes? usuari[oa]s? residentes?',
  'alumn(?:o|a|os|as|e|es) estudiantes? niñ[oa]s? beb[eé]s? abuel[oa]s? señor(?:a|as|es)? marido mujer espos[oa]',
  'pareja novi[oa] hij[oa]s? padres? madres? herman[oa]s? t[ií][oa]s? prim[oa]s? sobrin[oa]s? vecin[oa]s? amig[oa]s?',
  'dueñ[oa]s? propietari[oa]s? emplead[oa]s? trabajador(?:a|as|es)? proveedor(?:a|as|es)? profesor(?:a|as|es|s)?',
  'maestr[oa]s? tutor(?:a|as|es|s)? m[eé]dic[oa]s? doctor(?:a|as|es|s)? enfermer[oa]s? cuidador(?:a|as|es|s)?',
  'becari[oa]s? ayudantes? aprendiz',
  'caps? encarrega(?:t|da|ts|des) gerents? compan(?:y|ya|ys|yes) clien(?:t|ta|ts|tes) pacients? usuaris?',
  'usuàri(?:a|es) residents? estudiants? nen(?:a|s|es)? avis? àvi(?:a|es) senyor(?:a|s|es)? marit dona parella',
  'fill(?:a|s|es)? pares? mares? germ(?:à|ana|ans|anes) tiet(?:a|s|es)? cos(?:í|ina|ins|ines) nebo(?:t|da|ts|des)',
  've(?:í|ïna|ïns|ïnes) amics? amig(?:a|ues) amo mestressa propietaris? propietàri(?:a|es) treballador(?:a|s|es)?',
  'proveïdor(?:a|s|es)? mestr(?:e|a|es) metges? metgess(?:a|es) infermer(?:a|s|es)? becaris? becàri(?:a|es)',
  'ajudants? aprenent(?:a|s|es)?',
]
  .flatMap((linea) => linea.split(' '))
  .join('|');
const DETERMINANTES = [
  'mis? tus? sus? nuestr[oa]s? vuestr[oa]s? el la los las al del un una unos unas est[ea]s? estos es[ea]s? esos',
  'otr[oa]s? els les als dels uns unes aquest(?:a|s|es)? aquell(?:a|s|es)?',
  '(?:el|la|els|les)\\s+(?:meu|meva|meus|meves|teu|teva|teus|teves|seu|seva|seus|seves|nostre|nostra|nostres|vostre|vostra)',
]
  .flatMap((linea) => linea.split(' '))
  .join('|');
function complemento(sinMayusculas: SinMayusculas): string {
  return `\\s+${sinMayusculas('de|del')}(?:\\s+${sinMayusculas('la|el|los|las|les|els')})?\\s+\\p{Ll}+`;
}
function llamado(sinMayusculas: SinMayusculas): string {
  return `\\s*,?\\s+${sinMayusculas('(?:que\\s+)?(?:se\\s+llama|es\\s+diu)')}`;
}
function es(sinMayusculas: SinMayusculas): string {
  return `\\s+${sinMayusculas('es|és')}`;
}
const ARTICULO_DEL_NOMBRE = "(?:la|el|en|na)\\s+|[ln]['’]";
function expresionDelPapel(sinMayusculas: SinMayusculas): RegExp {
  const tras =
    `(?<complemento>${complemento(sinMayusculas)})?` +
    `(?:(?<llamado>${llamado(sinMayusculas)})|${es(sinMayusculas)})?`;
  return new RegExp(
    `(?<!\\p{L})(?:${sinMayusculas(`(?:${DETERMINANTES})\\s+|l['’]`)}(?<rol>${sinMayusculas(ROLES)})${tras}` +
      `|${sinMayusculas('don|doña')})(?!\\p{L})(?<coma>\\s*,)?\\s+(?<articulo>${sinMayusculas(ARTICULO_DEL_NOMBRE)})?`,
    'gu',
  );
}
const PAPEL = expresionDelPapel(sinDistinguirMayusculas);
const SOLO_EN_CATALAN = /^(?:pares|mares)$/i;
const DETERMINANTE_CATALAN = /^(?:els|les|als|dels|uns|unes|aquest(?:s|es)|aquell(?:s|es))\s/i;

export const PRONOMBRES_TRAS_EL_NOMBRE: ReadonlySet<string> = new Set(
  ['me te se le nos os', 'em et es li ens us ho hi'].flatMap((linea) => linea.split(' ')),
);

function contextoDelRol(grupos: Record<string, string | undefined>): ContextoDelRol {
  const plural = /s$/i.test(grupos.rol ?? '');
  const llamado = grupos.llamado !== undefined;
  const complementoSinComa = grupos.complemento !== undefined && grupos.coma === undefined && !llamado;
  const minusculas = !plural && !complementoSinComa;
  return { cualquierOrigen: minusculas && grupos.articulo === undefined, minusculas, llamado };
}

function enSuLengua(encontrado: RegExpMatchArray): boolean {
  return !SOLO_EN_CATALAN.test(encontrado.groups?.rol ?? '') || DETERMINANTE_CATALAN.test(encontrado[0]);
}

export function papelesDeOtrasPersonas(texto: string): Papel[] {
  return [...texto.matchAll(PAPEL)].filter(enSuLengua).map((encontrado) => ({
    desde: encontrado.index + encontrado[0].length,
    contexto: contextoDelRol(encontrado.groups ?? {}),
  }));
}
