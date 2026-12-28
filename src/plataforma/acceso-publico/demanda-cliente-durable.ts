import { pedirDemandaDurable } from './trabajos-demanda-sqlite.ts';
import type { AlmacenTrabajosDemanda, PeticionDemanda, ResultadoDemanda } from './trabajos-durable.ts';
import { AlmacenVigilanteDurable } from './vigilante-cliente-durable.ts';

export class AlmacenDemandaDurable extends AlmacenVigilanteDurable implements AlmacenTrabajosDemanda {
  operarDemanda(peticion: PeticionDemanda): Promise<ResultadoDemanda> {
    return pedirDemandaDurable((ruta, cuerpo, leer) => this.enviar(ruta, cuerpo, leer), peticion);
  }
}
