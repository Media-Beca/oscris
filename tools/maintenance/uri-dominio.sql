-- =====================================================================================================================
-- URL permanentes (dc.identifier.uri) al dominio nuevo: https://oscris.oscaribbean.org/handle/... -> https://oscris.org/handle/...
-- El dominio antiguo redirige (301), así que los enlaces viejos siguen funcionando; esto corrige lo que se muestra
-- y lo que se exporta (citas, OAI, sitemap).
-- Vista previa (no escribe):  psql -U dspace -d dspace -f uri-dominio.sql
-- Aplicar:                    psql -U dspace -d dspace -v aplicar=1 -f uri-dominio.sql
-- Deshacer: el mismo reemplazo al revés. Después: reindexar.
-- =====================================================================================================================
\set ON_ERROR_STOP on
\if :{?aplicar}
\else
  \set aplicar 0
\endif

SELECT count(*) AS uri_a_cambiar FROM metadatavalue
WHERE metadata_field_id = (SELECT f.metadata_field_id FROM metadatafieldregistry f JOIN metadataschemaregistry s
      USING (metadata_schema_id) WHERE s.short_id = 'dc' AND f.element = 'identifier' AND f.qualifier = 'uri')
  AND text_value LIKE 'https://oscris.oscaribbean.org/%';

\if :aplicar
  BEGIN;
  UPDATE metadatavalue SET text_value = 'https://oscris.org/' || substr(text_value, length('https://oscris.oscaribbean.org/') + 1)
  WHERE metadata_field_id = (SELECT f.metadata_field_id FROM metadatafieldregistry f JOIN metadataschemaregistry s
        USING (metadata_schema_id) WHERE s.short_id = 'dc' AND f.element = 'identifier' AND f.qualifier = 'uri')
    AND text_value LIKE 'https://oscris.oscaribbean.org/%';
  COMMIT;
  SELECT 'APLICADO' AS resultado;
\else
  SELECT 'VISTA PREVIA: no se ha cambiado nada' AS resultado;
\endif
