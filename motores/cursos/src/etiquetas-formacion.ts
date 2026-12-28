type EtiquetaFormacion =
  | 'prevencion'
  | 'habilitacion'
  | 'idioma'
  | 'ia'
  | 'digital'
  | 'iniciacion'
  | 'colectivo'
  | 'otro-territorio'
  | 'desfasada';

function entera(fuente: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${fuente})(?![\\p{L}\\p{N}])`, 'iu');
}

const REGLAS: readonly (readonly [EtiquetaFormacion, RegExp])[] = [
  [
    'prevencion',
    entera(
      'prevenci[oó]n? de r(?:iesgos|iscos)|riesgos laborales|riscos laborals|prl|renovaci[oó]n?(?! energ)|actualizaci[oó]n de carn[eé]t?',
    ),
  ],
  ['prevencion', /^[\s:]*c\.\s?\d/iu],
  [
    'prevencion',
    /^(?!.*(?:residu|envas|env[aà]s|pl[aà]stic|vidr|papel|paper|cart[oó]n|materia))(?=.*(?<![\p{L}\p{N}])(?:formaci[oó]n de reciclaje|reciclaje en|reciclatge (?:de|en))(?![\p{L}\p{N}]))/iu,
  ],
  ['prevencion', /^(?!.*(?:residu|envas|env[aà]s|pl[aà]stic|vidr|papel|paper|cart[oó]n|materia)).*reciclaje\.?$/iu],
  [
    'habilitacion',
    entera(
      'adr|cap|carn[eé]t?|permiso de conducir|tac[oó]grafo|carretill(?:a|as|es)|carretons? elevadors?|plataformas? elevadoras?|gr[uú]as?|pont grua|manipulador(?:es|a)? de alimentos|fitosanitari(?:o|os|s)|legionel·?la|mercanc[ií]as peligrosas|mercaderies perilloses',
    ),
  ],
  [
    'idioma',
    entera(
      'ingl[eé]s|franc[eé]s|alem[aá]n|italiano|portugu[eé]s|ruso|chino|japon[eé]s|[aá]rabe|catal[aá]n|angl[eè]s|franc[eè]s|alemany|itali[aà]|portugu[eè]s|rus|xin[eè]s|japon[eè]s|[aà]rab|catal[aà]|lenguas? extranjeras?|lleng(?:ua|ües) estrangeres?|lengua de signos|llengua de signes',
    ),
  ],
  [
    'ia',
    entera(
      'inteligencia artificial|intel·lig[eè]ncia artificial|ia generativa|chatgpt|copilot|machine[ -]learning|deep learning|aprendizaje autom[aá]tico|aprenentatge autom[aà]tic',
    ),
  ],
  ['ia', /(?<![\p{L}\p{N}])(?<!industr )ia(?![\p{L}\p{N}])/iu],
  [
    'digital',
    entera(
      'digital(?:es|s)?|ofim[aá]tica|ofim[aà]tica|excel|word|powerpoint|actic|ciberseguridad|ciberseguretat|internet|inform[aá]tica|inform[aà]tica',
    ),
  ],
  [
    'iniciacion',
    entera(
      'b[aá]sic[oa]s?|b[aà]sica?|b[aà]siques|iniciaci[oó]n?|introducci[oó]n?|elemental|nivel inicial|primeros pasos|operaciones auxiliares|actividades auxiliares|tareas auxiliares|operacions auxiliars|activitats auxiliars',
    ),
  ],
  ['iniciacion', /^[\s:]*auxiliar/iu],
  [
    'colectivo',
    entera(
      'para (?:personas|persones) (?:con|amb) discapacidad|per a persones amb discapacitat|para (?:j[oó]venes|mujeres|inmigrantes|personas desempleadas|desempleados)|lectura (?:f[aá]cil|accesible)|inserci[oó]n (?:socio)?laboral|orientaci[oó]n sociolaboral',
    ),
  ],
  ['otro-territorio', entera('euskera|gallego|galego|escanciad(?:o|or|ora)|sidra')],
  [
    'otro-territorio',
    /(?<!(?:cocina|cuina|gastronom[ií]a|reposter[ií]a|productos?|productes|vinos?|vins?)\s)(?<![\p{L}\p{N}])(?:andaluz|andaluza|aragon[eé]s|aragonesa|asturian[oa]|gallega)(?![\p{L}\p{N}])/iu,
  ],
  ['desfasada', entera('covid(?:-?19)?|coronavirus|sars-cov-2|post-?covid(?:-?19)?|crisis sanitaria')],
];

export function etiquetasDe(nombre: string): Set<EtiquetaFormacion> {
  const etiquetas = new Set<EtiquetaFormacion>();
  for (const [etiqueta, regla] of REGLAS) {
    if (regla.test(nombre)) {
      etiquetas.add(etiqueta);
    }
  }
  return etiquetas;
}
