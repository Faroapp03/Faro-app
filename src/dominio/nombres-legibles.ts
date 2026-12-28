const MARCAS: ReadonlyMap<string, string> = new Map([
  ['CHATGPT', 'ChatGPT'],
  ['COPILOT', 'Copilot'],
  ['MICROSOFT', 'Microsoft'],
  ['EXCEL', 'Excel'],
  ['WORD', 'Word'],
  ['POWERPOINT', 'PowerPoint'],
  ['ACCESS', 'Access'],
  ['OUTLOOK', 'Outlook'],
  ['OFFICE', 'Office'],
  ['POWER', 'Power'],
  ['POINT', 'Point'],
  ['QUERY', 'Query'],
  ['PIVOT', 'Pivot'],
  ['GOOGLE', 'Google'],
  ['DRIVE', 'Drive'],
  ['LINKEDIN', 'LinkedIn'],
  ['WORDPRESS', 'WordPress'],
  ['PRESTASHOP', 'PrestaShop'],
  ['PHOTOSHOP', 'Photoshop'],
  ['ILLUSTRATOR', 'Illustrator'],
  ['AUTOCAD', 'AutoCAD'],
  ['PYTHON', 'Python'],
  ['JAVASCRIPT', 'JavaScript'],
  ['LINUX', 'Linux'],
  ['WINDOWS', 'Windows'],
  ['ANDROID', 'Android'],
  ['AZURE', 'Azure'],
  ['ORACLE', 'Oracle'],
  ['INSTAGRAM', 'Instagram'],
  ['FACEBOOK', 'Facebook'],
  ['YOUTUBE', 'YouTube'],
  ['TIKTOK', 'TikTok'],
  ['WHATSAPP', 'WhatsApp'],
]);
const SIGLAS: ReadonlySet<string> = new Set([
  'TIC',
  'IA',
  'CNC',
  'SAP',
  'PRL',
  'BIM',
  'CAD',
  'SEO',
  'GPS',
  'ADR',
  'UE',
  'PYME',
  'PYMES',
  'ERP',
  'CRM',
  'IOT',
  'MS',
  'BI',
  'SQL',
  'HTML',
  'CSS',
  'PHP',
  'AWS',
  'PDF',
  'API',
  'RRHH',
  'CMS',
  'PLC',
]);
const PALABRA = /(?<![\p{L}\d])[\p{L}\d]+(?![\p{L}\d])/gu;

function palabraLegible(palabra: string): string {
  const mayusculas = palabra.toUpperCase();
  return MARCAS.get(mayusculas) ?? (SIGLAS.has(mayusculas) ? mayusculas : palabra);
}

export function nombreLegible(nombre: string): string {
  const texto = nombre.toLowerCase().replace(PALABRA, palabraLegible);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
