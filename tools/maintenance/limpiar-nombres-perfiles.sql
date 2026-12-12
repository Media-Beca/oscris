-- =====================================================================================================================
-- Limpieza de nombres de perfiles (Person) de OSCRIS
--
-- La carga de OpenAlex guarda el nombre completo en person.familyName. Algunos valores traen basura al principio
-- (".", "•", "†", BOM invisible, "�"), títulos académicos ("Dr.", "Dra", "MSc.", "Lic.", "Ing."...), un punto final
-- sobrante o espacios dobles. Este script los corrige; no separa nombre y apellidos.
--
-- Uso (dentro del contenedor de la base de datos):
--   Vista previa, NO escribe nada:   psql -U dspace -d dspace -f limpiar-nombres-perfiles.sql
--   Aplicar:                         psql -U dspace -d dspace -v aplicar=1 -f limpiar-nombres-perfiles.sql
-- Al aplicar, guarda antes los valores originales en la tabla oscris_backup_nombres_<AAAAMMDD> y lo hace todo en una
-- transacción. Después hay que reindexar Solr (dspace index-discovery) para que búsquedas y orden lo reflejen.
-- Deshacer: UPDATE metadatavalue mv SET text_value = b.text_value FROM oscris_backup_nombres_<fecha> b
--           WHERE mv.metadata_value_id = b.metadata_value_id;
-- =====================================================================================================================

\set ON_ERROR_STOP on
\if :{?aplicar}
\else
  \set aplicar 0
\endif

-- Nombre limpio a partir del valor original
CREATE OR REPLACE FUNCTION pg_temp.oscris_nombre_limpio(v text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT btrim(regexp_replace(
           -- 4. punto final tras una palabra (no tras una inicial: "Smith J." se conserva)
           regexp_replace(
             -- 3. títulos académicos al principio (hasta dos: "Dr. MSc. ...")
             regexp_replace(regexp_replace(
               -- 2. signos y basura al principio (".", "•", "†", "7.", "�"...)
               regexp_replace(
                 -- 1. caracteres invisibles y espacios especiales
                 translate(v, chr(65279) || chr(8203) || chr(8204) || chr(8205) || chr(160) || chr(8239), '    '),
                 '^[^[:alpha:]]+', ''),
               '^(dr|dra|msc|m\.sc|mgs|mg|lic|lcda|ing|arq|prof|phd|ph\.d|mtro|mtra)\.?[[:space:]]+', '', 'i'),
               '^(dr|dra|msc|m\.sc|mgs|mg|lic|lcda|ing|arq|prof|phd|ph\.d|mtro|mtra)\.?[[:space:]]+', '', 'i'),
             '([[:alpha:]]{3,})\.$', '\1'),
           -- 5. espacios repetidos
           '[[:space:]]{2,}', ' ', 'g'))
$$;

CREATE TEMP TABLE cambios AS
SELECT mv.metadata_value_id, mv.dspace_object_id, mv.text_value AS antes, pg_temp.oscris_nombre_limpio(mv.text_value) AS despues
FROM metadatavalue mv
JOIN metadatafieldregistry mfr ON mfr.metadata_field_id = mv.metadata_field_id
JOIN metadataschemaregistry msr ON msr.metadata_schema_id = mfr.metadata_schema_id
WHERE msr.short_id = 'person' AND mfr.element = 'familyName' AND mfr.qualifier IS NULL
  AND mv.text_value IS DISTINCT FROM pg_temp.oscris_nombre_limpio(mv.text_value)
  -- Nunca dejar un nombre vacío
  AND length(pg_temp.oscris_nombre_limpio(mv.text_value)) > 0;

SELECT count(*) AS nombres_a_corregir FROM cambios;
SELECT left(antes, 50) AS antes, left(despues, 50) AS despues FROM cambios ORDER BY random() LIMIT 25;

\if :aplicar
  BEGIN;
  SELECT format('CREATE TABLE oscris_backup_nombres_%s AS SELECT metadata_value_id, text_value FROM metadatavalue WHERE metadata_value_id IN (SELECT metadata_value_id FROM cambios)',
                to_char(now(), 'YYYYMMDD_HH24MI')) \gexec
  UPDATE metadatavalue mv SET text_value = c.despues FROM cambios c WHERE mv.metadata_value_id = c.metadata_value_id;
  -- Fecha de modificación de los ítems, para que la reindexación incremental los recoja
  UPDATE item i SET last_modified = now() WHERE i.uuid IN (SELECT DISTINCT dspace_object_id FROM cambios);
  COMMIT;
  SELECT 'APLICADO' AS estado, count(*) AS nombres_corregidos FROM cambios;
\else
  SELECT 'VISTA PREVIA: no se ha modificado nada. Para aplicar: -v aplicar=1' AS estado;
\endif
