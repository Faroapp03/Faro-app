export const IDIOMAS = ['es', 'ca'] as const;

export type Idioma = (typeof IDIOMAS)[number];
