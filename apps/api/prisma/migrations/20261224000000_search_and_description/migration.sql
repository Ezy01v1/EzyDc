-- Descripción de la comunidad (portada).
ALTER TABLE "servers" ADD COLUMN "description" VARCHAR(300);

-- Las mayúsculas con tilde van también en la lista: con la configuración «C», lower() no las cambia.
-- Búsqueda en mensajes sin distinguir mayúsculas ni tildes. La expresión debe ser idéntica a la de SearchService.
CREATE INDEX "messages_content_search_idx" ON "messages"
  USING GIN (to_tsvector('simple'::regconfig, translate(lower("content"), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun')));
