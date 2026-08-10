-- +goose Up
ALTER TABLE audit_log DROP CONSTRAINT audit_log_network_site_fk,
    ADD CONSTRAINT audit_log_site_fk FOREIGN KEY (site_id)
        REFERENCES site(entity_id);

-- +goose Down
ALTER TABLE audit_log DROP CONSTRAINT audit_log_site_fk,
    ADD CONSTRAINT audit_log_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) NOT VALID;
