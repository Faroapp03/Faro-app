/** @type {{ algoritmo: string, id: string, publica: string }[]} */
export const CLAVES_RAIZ = [
  {
    algoritmo: 'ed25519',
    id: 'd7688833220979c390b490a901085667e41ac2f58d1174b777cb4549ab10b97b',
    publica: 'KAxaHdNeBaA6CLLo/5o4k1WhahwPN3uXNIvWCsVCMQI=',
  },
  {
    algoritmo: 'slh-dsa-shake-192s',
    id: '5558413efa7be74c84eb0a1178f71fd0320e919d1f098d54e25c650cf04d36b8',
    publica: 'RVEMi0wCO5bnTRdO53O3ViOb69PToIRqubpw1ul6bRrOQ2KIpEnitt5pnuKj8NUZ',
  },
];
Object.freeze(CLAVES_RAIZ);
for (const clave of CLAVES_RAIZ) {
  Object.freeze(clave);
}

/**
 * @type {readonly string[]}
 */
export const CLAVES_DIARIAS_RETIRADAS = Object.freeze([]);
