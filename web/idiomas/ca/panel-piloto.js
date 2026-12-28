/** @type {Readonly<Record<string,string>>} */
export const TEXTOS_PILOTO = {
  'panel.piloto.titulo': 'Enquesta de valoració',
  'panel.piloto.intro':
    'Cada ús de l’enquesta amb un grup és una ronda. A la ronda oberta, crea un lot d’invitacions per a cada entitat col·laboradora i envia-li els seus enllaços: un per a cada persona o un de compartit per a tot el grup, amb un màxim de respostes. Amb el seu enllaç, cada persona fa el recorregut i respon una enquesta anònima en acabar.',
  'panel.piloto.consultar': 'Consultar l’enquesta',
  'panel.piloto.abierta.titulo': 'Enquesta oberta',
  'panel.piloto.abierta.intro':
    'Respostes sense codi. Els resultats es mostren en grups de deu per protegir l’anonimat.',
  'panel.piloto.abierta.interruptor': 'Acceptar respostes de l’enquesta oberta',
  'panel.piloto.abierta.reiniciar': 'Posar els totals a zero',
  'panel.piloto.abierta.confirmar-reinicio':
    'S’esborraran tots els recomptes de l’enquesta oberta, inclosos els que encara no es mostren. Vols posar els totals a zero?',
  'panel.piloto.abierta.sin-estado': 'Consulta l’enquesta oberta per veure’n l’estat o canviar-lo.',
  'panel.piloto.abierta.visible': 'L’enquesta oberta accepta respostes.',
  'panel.piloto.abierta.oculta': 'L’enquesta oberta està en pausa.',
  'panel.piloto.abierta.anterior':
    'Hi ha recomptes d’un qüestionari anterior. L’enquesta oberta està aturada. Exporta el CSV amb la versió anterior abans de posar els totals a zero.',
  'panel.piloto.abierta.conflicto':
    'L’estat ha canviat en una altra sessió. Revisa l’estat actual i torna-ho a provar.',
  'panel.piloto.abierta.reiniciada': 'Els totals de l’enquesta oberta s’han posat a zero.',
  'panel.piloto.abierta.consultar': 'Consultar l’enquesta oberta',
  'panel.piloto.abierta.csv': 'Descarregar l’enquesta oberta (CSV)',
  'panel.piloto.abierta.cargando': 'S’estan consultant els resultats…',
  'panel.piloto.abierta.error': 'No s’han pogut consultar els resultats. Torna-ho a provar.',
  'panel.piloto.abierta.sin-grupo': 'Encara no hi ha un grup de deu respostes.',
  'panel.piloto.abierta.pregunta': 'Pregunta',
  'panel.piloto.abierta.opcion': 'Opció',
  'panel.piloto.abierta.recuento': 'Recompte',
  'panel.piloto.abierta.base': 'Respostes a la pregunta',
  'panel.piloto.abierta.total': 'Respostes de l’enquesta oberta',
  'panel.piloto.consulta-inicial': 'Consulta l’enquesta per veure’n els lots i poder crear invitacions.',
  'panel.piloto.consultando': 'S’està consultant l’enquesta…',
  'panel.piloto.consultada-abierta': 'La ronda {nombre} està oberta. Pots crear lots d’invitacions.',
  'panel.piloto.consultada-cerrada': 'La ronda {nombre} està tancada. Ja pots veure i baixar-ne els resultats.',
  'panel.piloto.nuevo-lote': 'Nou lot d’invitacions',
  'panel.piloto.nombre': 'Nom de l’entitat col·laboradora',
  'panel.piloto.nombre-ayuda':
    'Fes servir un àlies d’1 a 60 caràcters per entitat. Repeteix-lo si amplies el límit. Evita els noms de persones.',
  'panel.piloto.quien': 'Qui respondrà?',
  'panel.piloto.tipo.participante': 'Participants',
  'panel.piloto.tipo.profesional': 'Professionals d’orientació',
  'panel.piloto.modo': 'Com es reparteixen els enllaços?',
  'panel.piloto.modo.persona': 'Un enllaç per persona',
  'panel.piloto.modo.compartido': 'Un enllaç compartit',
  'panel.piloto.modo-ayuda':
    'Amb un enllaç compartit, l’entitat reenvia el mateix enllaç a tota la seva gent i cada resposta en descompta una del màxim. És més còmode, però no impedeix que una mateixa persona respongui més d’una vegada.',
  'panel.piloto.cantidad': 'Quantes invitacions?',
  'panel.piloto.cantidad-compartido': 'Respostes màximes',
  'panel.piloto.cantidad-ayuda-compartido':
    'Entre 3 i 200. Quan s’arriba a aquest nombre de respostes, l’enllaç deixa de valer. Amb menys de 3, l’ús del lot deixaria veure si una persona concreta ha respost.',
  'panel.piloto.cantidad-ayuda':
    'Entre 3 i 200. Amb menys de 3, l’ús del lot deixaria veure si una persona concreta ha respost.',
  'panel.piloto.crear': 'Crear les invitacions',
  'panel.piloto.creando': 'S’estan creant les invitacions…',
  'panel.piloto.creado': 'S’han creat {cantidad} invitacions per a {nombre}. Els enllaços són a sota.',
  'panel.piloto.creado-compartido':
    'S’ha creat un enllaç compartit per a {nombre}, vàlid per a {cantidad} respostes. És a sota.',
  'panel.piloto.error.nombre':
    'Escriu el nom de l’entitat: d’1 a 60 caràcters, en una sola línia i sense tabuladors ni caràcters invisibles.',
  'panel.piloto.error.cantidad': 'Escriu un nombre enter d’invitacions entre {minimo} i {maximo}.',
  'panel.piloto.error.cantidad-compartido': 'Escriu un nombre enter de respostes entre {minimo} i {maximo}.',
  'panel.piloto.error.sin-conexion':
    'No hi ha connexió, així que no s’ha creat res. Comprova la connexió i torna-ho a provar.',
  'panel.piloto.enlaces.titulo': 'Enllaços per a {nombre} ({cantidad})',
  'panel.piloto.enlaces.titulo-compartido': 'Enllaç compartit per a {nombre} (fins a {cantidad} respostes)',
  'panel.piloto.enlaces.aviso':
    'Aquests enllaços només es poden veure ara: Faro no els desa i desapareixen en sortir d’aquest apartat. Copia’ls o baixa’ls abans de continuar. Si es perden, crea un altre lot.',
  'panel.piloto.enlaces.aviso-compartido':
    'Aquest enllaç només es pot veure ara: Faro no el desa i desapareix en sortir d’aquest apartat. Copia’l o baixa’l abans de continuar. Si es perd, crea un altre lot.',
  'panel.piloto.enlaces.encabezado': 'Enllaços per enviar',
  'panel.piloto.enlaces.encabezado-compartido': 'Enllaç per enviar',
  'panel.piloto.enlaces.lista': 'Enllaços, un per línia',
  'panel.piloto.enlaces.lista-compartido': 'Enllaç compartit',
  'panel.piloto.copiar': 'Copiar tots els enllaços',
  'panel.piloto.copiar-compartido': 'Copiar l’enllaç',
  'panel.piloto.descargar': 'Baixar els enllaços en un fitxer de text',
  'panel.piloto.descargar-compartido': 'Baixar l’enllaç en un fitxer de text',
  'panel.piloto.olvidar': 'Amagar i oblidar els enllaços',
  'panel.piloto.olvidar-compartido': 'Amagar i oblidar l’enllaç',
  'panel.piloto.olvidados': 'Els enllaços s’han retirat de la pantalla i no es poden tornar a veure.',
  'panel.piloto.olvidados-compartido': 'L’enllaç s’ha retirat de la pantalla i no es pot tornar a veure.',
  'panel.piloto.copiados': 'Enllaços copiats. Enganxa’ls al correu per a l’entitat.',
  'panel.piloto.copiados-compartido': 'Enllaç copiat. Enganxa’l al correu per a l’entitat.',
  'panel.piloto.correo': 'Text del correu per a l’entitat',
  'panel.piloto.copiar-correo': 'Copiar el text del correu',
  'panel.piloto.correo-copiado': 'Text del correu copiat.',
  'panel.piloto.copia-manual': 'No s’ha pogut copiar automàticament. El text està seleccionat: copia’l amb el teclat.',
  'panel.piloto.correo.saludo': 'Hola, equip de {nombre}:',
  'panel.piloto.correo.participante':
    'Us enviem {cantidad} enllaços d’invitació per a la prova pilot de Faro. Cada enllaç és per a una sola persona: doneu-ne un a cada participant, sense anotar qui rep quin. Amb el seu enllaç, la persona fa el recorregut de Faro i, en acabar, respon unes poques preguntes.',
  'panel.piloto.correo.profesional':
    'Us enviem {cantidad} enllaços d’invitació per a professionals d’orientació de la prova pilot de Faro. Cada enllaç és per a una sola persona: doneu-ne un a cada professional, sense anotar qui rep quin. Amb el seu enllaç, respon unes poques preguntes sobre la sessió.',
  'panel.piloto.correo.participante-compartido':
    'Us enviem un enllaç d’invitació per a la prova pilot de Faro, vàlid per a {cantidad} respostes. Reenvieu-lo a les persones participants: amb ell, cadascuna fa el recorregut de Faro i, en acabar, respon unes poques preguntes. Quan s’hagin rebut {cantidad} respostes, l’enllaç deixarà de valer.',
  'panel.piloto.correo.profesional-compartido':
    'Us enviem un enllaç d’invitació per a professionals d’orientació de la prova pilot de Faro, vàlid per a {cantidad} respostes. Reenvieu-lo a cada professional: amb ell, respon unes poques preguntes sobre la sessió. Quan s’hagin rebut {cantidad} respostes, l’enllaç deixarà de valer.',
  'panel.piloto.correo.anonimo-compartido':
    'L’enquesta és anònima: Faro no guarda qui respon. Demaneu que cada persona respongui una sola vegada.',
  'panel.piloto.correo.enlaces-compartido': 'L’enllaç va a continuació (o al fitxer adjunt):',
  'panel.piloto.correo.anonimo':
    'L’enquesta és anònima: Faro no sap quin enllaç té cada persona ni desa qui respon. Cada enllaç serveix per respondre una sola vegada.',
  'panel.piloto.correo.contrasena':
    'Per entrar a Faro cal, a més, la contrasenya general del lloc, que us enviem per separat.',
  'panel.piloto.correo.enlaces': 'Els enllaços van a continuació, un per línia (o al fitxer adjunt):',
  'panel.piloto.correo.despedida': 'Gràcies per col·laborar.',
  'panel.piloto.lotes': 'Lots d’invitacions',
  'panel.piloto.sin-lotes': 'Encara no hi ha lots d’invitacions.',
  'panel.piloto.sin-nombre': 'Sense nom',
  'panel.piloto.columna.lote': 'Lot',
  'panel.piloto.columna.entidad': 'Entitat',
  'panel.piloto.columna.tipo': 'Per a',
  'panel.piloto.columna.emitidas': 'Emeses',
  'panel.piloto.columna.usadas': 'Utilitzades',
  'panel.piloto.columna.quedan': 'Sense utilitzar',
  'panel.piloto.abierta':
    'Mentre la ronda està oberta no es mostren respostes: comparar dues lectures seguides deixaria veure què ha respost una persona concreta. Els recomptes apareixen quan es tanca.',
  'panel.piloto.cerrar': 'Tancar la ronda',
  'panel.piloto.cerrar-ayuda':
    'Reuneix totes les entitats en aquesta ronda. Per mostrar una pregunta calen almenys 10 respostes de participants o 3 de professionals, segons el qüestionari. La base ha de superar els usos de l’entitat amb més respostes d’aquest tipus. Tancar la ronda és definitiu.',
  'panel.piloto.confirmar-cierre':
    'Vols tancar la ronda {nombre}? És definitiu. Els enllaços deixaran de funcionar. Quedaran ocultes les preguntes amb menys de 10 respostes de participants o 3 de professionals i les que puguin provenir d’una sola entitat.',
  'panel.piloto.cerrando': 'S’està tancant la ronda…',
  'panel.piloto.cerrada-ahora':
    'La ronda s’ha tancat. Els enllaços sense utilitzar ja no valen. Els resultats són a sota.',
  'panel.piloto.reserva':
    'Hi ha preguntes reservades per privacitat. La base és petita o podria correspondre a una sola entitat. Una pregunta omesa no equival a zero respostes.',
  'panel.piloto.cerrada':
    'Ronda tancada. El fitxer només inclou els resultats globals disponibles. Conserva els recomptes per entitat en aquest tauler privat.',
  'panel.piloto.resultados.participante': 'Participants',
  'panel.piloto.resultados.profesional': 'Professionals d’orientació',
  'panel.piloto.respuestas': 'Respostes rebudes: {n}.',
  'panel.piloto.grupo-pequeno':
    'Només hi ha {n} respostes d’aquest grup. Amb tan poques, qui sàpiga qui va respondre podria deduir respostes concretes: comparteix-les amb cura.',
  'panel.piloto.recuento': '{valor}: {n} de {total} ({porcentaje} %)',
  'panel.piloto.recuento-sin-base': '{valor}: {n} de {total}',
  'panel.piloto.cuestionario': 'Qüestionari: {id}.',
  'panel.piloto.metas-referencia':
    'Les metes del pilot apareixen com a referència. Amb una mostra petita i triada per invitació, un resultat descriu qui ha respost i no es pot generalitzar.',
  'panel.piloto.media': 'Mitjana: {media} sobre 5, amb {n} respostes.',
  'panel.piloto.media-sin-respuestas': 'Mitjana: encara no hi ha respostes.',
  'panel.piloto.meta.media': 'Meta del pilot: una mitjana d’almenys {objetivo} sobre 5.',
  'panel.piloto.meta.proporcion':
    'Meta del pilot: almenys el {objetivo} %. Resultat: {favorables} de {base} ({porcentaje} %).',
  'panel.piloto.meta.proporcion-sin-base':
    'Meta del pilot: almenys el {objetivo} %. Encara no hi ha respostes que hi comptin.',
  'panel.piloto.meta.fuera':
    'Queden fora de la base perquè no van arribar a veure la proposta de formació: {n} de {total}.',
  'panel.piloto.csv.cuestionario': 'Qüestionari de l’enquesta',
  'panel.piloto.csv.media': 'Mitjana sobre 5 (suma de punts i respostes)',
  'panel.piloto.csv.meta-media': 'Meta del pilot: mitjana d’almenys {objetivo} sobre 5',
  'panel.piloto.csv.meta-proporcion': 'Meta del pilot: almenys el {objetivo} % de respostes favorables',
  'panel.piloto.csv.fuera': 'Fora de la base: no van arribar a veure la proposta de formació',
  'panel.piloto.error.cuestionario_anterior':
    'Aquesta instal·lació guarda respostes d’un qüestionari anterior, així que Faro no obre l’enquesta per no barrejar-les amb les del qüestionari actual. Torna a posar en marxa la versió de Faro que va recollir aquestes respostes, tanca-hi la ronda oberta i baixa’n els resultats; després, obre el qüestionari actual en una instal·lació nova. La guia de l’enquesta explica cada pas.',
  'panel.piloto.csv': 'Baixar els resultats globals (CSV)',
  'panel.piloto.archivo.enlaces': 'faro-invitacions',
  'panel.piloto.archivo.resultados': 'faro-resultats',
  'panel.piloto.csv.emitidas': 'Invitacions emeses',
  'panel.piloto.csv.usadas': 'Invitacions utilitzades',
  'panel.piloto.csv.reserva': 'S’ometen preguntes per protegir la privacitat.',
  'panel.piloto.csv.respuestas': 'Respostes rebudes',
  'panel.piloto.error.lote_demasiado_pequeno':
    'Un lot necessita almenys 3 invitacions, perquè el seu ús no deixi veure si una persona concreta ha respost. Escriu un nombre més gran.',
  'panel.piloto.error.encuesta_cerrada':
    'No hi ha cap ronda oberta, així que no es poden crear lots nous. Obre una ronda nova per convidar un altre grup.',
  'panel.piloto.error.limite_lotes':
    'Aquesta ronda ja té 50 lots, el màxim. Si una entitat necessita més invitacions, avisa l’equip tècnic.',
  'panel.piloto.error.incierta':
    'No s’ha pogut confirmar l’operació. Consulta l’enquesta abans de repetir-la: si es va crear un lot, els seus enllaços ja no es poden veure i n’hauràs de crear un altre.',
  'panel.deshacer.boton': 'Desfer l’últim canvi',
  'panel.deshacer.cambiado':
    'La configuració ha canviat des del teu canvi, així que ja no es pot desfer. Revisa els valors actuals abans de tornar-los a canviar.',
  'panel.piloto.grupo-pequeno-uno':
    'Només hi ha 1 resposta d’aquest grup: qui sàpiga qui va respondre podria saber què va contestar. Comparteix-la amb cura.',
  'panel.piloto.csv.fecha': 'Baixat: {fecha}, hora de Catalunya',
  'panel.piloto.rondas': 'Rondes de l’enquesta',
  'panel.piloto.rondas-intro':
    'Cada ús de l’enquesta amb un grup és una ronda, amb les seves invitacions i els seus resultats. Només hi pot haver una ronda oberta alhora, i els resultats de cada ronda es poden consultar i baixar sempre.',
  'panel.piloto.columna.ronda': 'Ronda',
  'panel.piloto.columna.estado': 'Estat',
  'panel.piloto.columna.inicio': 'Obertura',
  'panel.piloto.columna.cierre': 'Tancament',
  'panel.piloto.columna.invitaciones': 'Invitacions',
  'panel.piloto.columna.respuestas': 'Respostes',
  'panel.piloto.columna.acciones': 'Resultats',
  'panel.piloto.ronda.abierta': 'Oberta',
  'panel.piloto.ronda.cerrada': 'Tancada',
  'panel.piloto.ronda.sin-fecha': 'Sense dada',
  'panel.piloto.ronda.ver': 'Veure {nombre}',
  'panel.piloto.ronda.nueva': 'Obrir una ronda nova',
  'panel.piloto.ronda.nombre': 'Nom de la ronda',
  'panel.piloto.ronda.nombre-ayuda': 'D’1 a 60 caràcters; per exemple, el grup o l’entitat amb què es fa.',
  'panel.piloto.ronda.abrir': 'Obrir la ronda',
  'panel.piloto.ronda.abriendo': 'S’està obrint la ronda…',
  'panel.piloto.ronda.abierta-ahora': 'S’ha obert la ronda {nombre}. Ja pots crear-ne els lots d’invitacions.',
  'panel.piloto.ronda.solo-cerrada': 'Per obrir una ronda nova, tanca abans la ronda oberta.',
  'panel.piloto.error.nombre-ronda':
    'Escriu el nom de la ronda: d’1 a 60 caràcters, en una sola línia i sense tabuladors ni caràcters invisibles.',
  'panel.piloto.error.ronda_abierta':
    'Ja hi ha una ronda oberta, així que no se n’ha obert cap altra. Tanca-la abans d’obrir la següent.',
  'panel.piloto.error.limite_rondas':
    'L’enquesta ja té 20 rondes, el màxim. Si en necessites una altra, avisa l’equip tècnic.',
  'panel.encuesta.visibilidad.titulo': 'Enquesta del pilot al web',
  'panel.encuesta.visibilidad.interruptor': 'Visible al web',
  'panel.encuesta.visibilidad.ayuda':
    'Oculta, la pàgina de l’enquesta es mostra com qualsevol secció tancada i el recorregut no l’ofereix. Les invitacions no es perden: quan la tornis a mostrar, els mateixos enllaços serviran.',
  'panel.encuesta.visibilidad.visible': 'L’enquesta és visible al web.',
  'panel.encuesta.visibilidad.oculta': 'L’enquesta està oculta al web.',
  'panel.encuesta.visibilidad.sin-dato': 'Sense dada: consulta les seccions per saber si l’enquesta és visible.',
  'panel.encuesta.ronda.titulo': 'Ronda en curs',
  'panel.encuesta.ronda.nombre': 'Nom',
  'panel.encuesta.ronda.estado': 'Estat',
  'panel.encuesta.ronda.invitaciones': 'Invitacions',
  'panel.encuesta.ronda.respuestas': 'Respostes',
  'panel.encuesta.ronda.abierta': 'Oberta',
  'panel.encuesta.ronda.cerrada': 'Tancada',
  'panel.encuesta.ronda.sin-dato': 'Sense dada',
};
