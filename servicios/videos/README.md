# Vídeos de presentación HD

La copia local usa los dos MP4 incluidos en el ZIP. La construcción oficial de Cloudflare sustituye sus
rutas por las del servicio HD antes de firmar la web. Al abrir el diálogo, el reproductor solicita el vídeo
y los subtítulos VTT del idioma elegido. El enlace directo ofrece el mismo MP4 con imagen H.264 y audio AAC.

Los archivos HD se sirven en el mismo origen por
`/videos/hd/<sha256>.mp4`, a través de este Worker y su almacén R2 exclusivo. Las páginas firmadas de versiones
anteriores conservan sus rutas a los dos FLAC históricos y a los MP4 pequeños de `web/videos/`. El service worker
excluye `videos/` de la copia en el dispositivo y deja estas peticiones al navegador.

La firma del manifiesto protege los archivos que enumera, con sus huellas; `videos/` figura en `sin_copia`, por lo que
«Faro verificable» no los vuelve a pedir ni cotejar en el navegador. Los HD no están en el árbol web ni en ese
manifiesto: su ruta contiene una huella declarada por código de la web, pero el reproductor no comprueba el SHA-256
al reproducirlos. Antes de activar la ruta, se comprueba por lectura íntegra que cada objeto R2 coincide con el
catálogo. El Worker comprueba la existencia y el tamaño y atiende peticiones por rangos. La integridad de cada
reproducción depende del servicio y del almacén; el nombre de la URL no es una verificación criptográfica del flujo.

Los MP4 HD de `medios.json` no se versionan en Git. La entrega debe incluirlos por separado y comprobar tamaño y
SHA-256 contra el catálogo. La carga debe utilizar el cliente S3 del proyecto y el perfil genérico de `~/.curlrc`. Requiere un bucket exclusivo
sin escritores concurrentes y debe detenerse ante un objeto existente divergente. Una respuesta incierta exige conciliar
el estado antes de reintentar. La carga no publica por sí misma el Worker.

Los cambios de código requieren una nueva construcción y una firma válida de la instalación antes de desplegar.
Para el relevo hay que inventariar el Worker, su bucket y las dos rutas previas. Antes de activar la nueva versión, se
comprueban los dos AAC nuevos en R2. La configuración resultante incluye cuatro rutas exactas, con las dos históricas
para conservar las versiones anteriores. Se guardan los identificadores y asociaciones previas para una posible vuelta.
La plantilla incluye valores de ejemplo. Los datos de la instalación se guardan fuera del repositorio. La configuración de
logs y privacidad de la cuenta debe verificarse por separado. Ensayar audio y controles en iOS/Safari y Android.
