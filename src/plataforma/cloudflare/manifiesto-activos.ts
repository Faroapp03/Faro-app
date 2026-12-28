import type { Datos } from '../../dominio/tipos-paquete.ts';
import { PAQUETE } from './paquete.ts';
import type { PaqueteDeActivos } from './paquete-en-activos.ts';

export const PRINCIPAL: PaqueteDeActivos = { huella: '', bloques: [] };
export const CURSOS: PaqueteDeActivos = PRINCIPAL;

export const PAQUETE_DE_FUENTES: Datos | undefined = PAQUETE;
