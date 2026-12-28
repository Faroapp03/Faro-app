import qrcode from '../terceros/qrcode-generator/qrcode.js';

const MARGEN = 4;

/**
 * @param {string} enlace
 * @returns {{lado:number,trazado:string}}
 */
export function dibujoDelQr(enlace) {
  const qr = qrcode(0, 'M');
  qr.addData(enlace, 'Byte');
  qr.make();
  const modulos = qr.getModuleCount();
  let trazado = '';
  for (let fila = 0; fila < modulos; fila++) {
    for (let columna = 0; columna < modulos; columna++) {
      if (qr.isDark(fila, columna)) {
        trazado += `M${columna + MARGEN} ${fila + MARGEN}h1v1h-1z`;
      }
    }
  }
  return { lado: modulos + MARGEN * 2, trazado };
}
