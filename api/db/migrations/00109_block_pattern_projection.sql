-- +migrate Up
-- Cross-Site publication grants a bounded read projection, never table mutation.
DROP POLICY block_pattern_site ON block_pattern;
CREATE POLICY block_pattern_site ON block_pattern
    USING (app_network_matches(network_id) AND app_site_matches(site_id))
    WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id));
DROP POLICY block_pattern_revision_site ON block_pattern_revision;
CREATE POLICY block_pattern_revision_site ON block_pattern_revision
    USING (app_network_matches(network_id) AND app_site_matches(site_id))
    WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id));

CREATE FUNCTION published_block_patterns(requested_post_id BIGINT, requested_ids UUID[])
RETURNS TABLE(id TEXT, revision VARCHAR(43), blocks JSONB)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
    request_network BIGINT := NULLIF(current_setting('app.network_id', true), '')::BIGINT;
    request_site BIGINT := NULLIF(current_setting('app.site_id', true), '')::BIGINT;
    source_network BIGINT;
    source_site BIGINT;
    response_bytes BIGINT;
BEGIN
    IF request_network IS NULL OR request_site IS NULL OR requested_post_id IS NULL OR requested_post_id <= 0
       OR requested_ids IS NULL OR cardinality(requested_ids) NOT BETWEEN 1 AND 500
       OR array_ndims(requested_ids) IS DISTINCT FROM 1
       OR array_position(requested_ids, NULL) IS NOT NULL THEN
        RAISE EXCEPTION 'pattern projection scope is invalid' USING ERRCODE = '42501';
    END IF;
    SELECT effective.source_network_id, effective.source_site_id INTO source_network, source_site
    FROM effective_published_site_posts(request_network, request_site) AS effective
    WHERE effective.post_id = requested_post_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'pattern projection source is unavailable' USING ERRCODE = '42501';
    END IF;
    SELECT COALESCE(sum(octet_length(published.blocks::TEXT)), 0) INTO response_bytes
    FROM block_pattern AS pattern JOIN block_pattern_revision AS published
      ON published.network_id=pattern.network_id AND published.site_id=pattern.site_id
     AND published.pattern_id=pattern.id AND published.revision=pattern.published_revision
    WHERE pattern.network_id=source_network AND pattern.site_id=source_site
      AND pattern.id=ANY(requested_ids) AND pattern.mode='synced'
      AND EXISTS (SELECT 1 FROM page_block AS reference WHERE reference.network_id=source_network
        AND reference.site_id=source_site AND reference.post_id=requested_post_id AND reference.pattern_id=pattern.id);
    IF response_bytes > 8388608 THEN
        RAISE EXCEPTION 'pattern projection exceeds its bound' USING ERRCODE = '54000';
    END IF;
    RETURN QUERY SELECT pattern.id::TEXT, published.revision, published.blocks
    FROM block_pattern AS pattern JOIN block_pattern_revision AS published
      ON published.network_id=pattern.network_id AND published.site_id=pattern.site_id
     AND published.pattern_id=pattern.id AND published.revision=pattern.published_revision
    WHERE pattern.network_id=source_network AND pattern.site_id=source_site
      AND pattern.id=ANY(requested_ids) AND pattern.mode='synced'
      AND EXISTS (SELECT 1 FROM page_block AS reference WHERE reference.network_id=source_network
        AND reference.site_id=source_site AND reference.post_id=requested_post_id AND reference.pattern_id=pattern.id)
    ORDER BY pattern.id;
END;
$$;
REVOKE ALL ON FUNCTION published_block_patterns(BIGINT, UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION published_block_patterns(BIGINT, UUID[]) TO app_runtime;

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00109_block_pattern_projection closes cross-Site mutation access; retain this security boundary'; END $$;
