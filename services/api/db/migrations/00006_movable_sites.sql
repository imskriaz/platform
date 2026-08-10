-- +goose Up
ALTER TABLE audit_log DROP CONSTRAINT audit_log_network_site_fk,
    ADD CONSTRAINT audit_log_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) ON UPDATE CASCADE;
ALTER TABLE auth_session DROP CONSTRAINT auth_session_network_site_fk,
    ADD CONSTRAINT auth_session_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) ON UPDATE CASCADE;
ALTER TABLE content_comment DROP CONSTRAINT content_comment_network_site_fk,
    ADD CONSTRAINT content_comment_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) ON UPDATE CASCADE;
ALTER TABLE form_submission DROP CONSTRAINT form_submission_network_site_fk,
    ADD CONSTRAINT form_submission_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) ON UPDATE CASCADE;
ALTER TABLE module_installation DROP CONSTRAINT module_installation_network_site_fk,
    ADD CONSTRAINT module_installation_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) ON UPDATE CASCADE;
ALTER TABLE navigation DROP CONSTRAINT navigation_network_site_fk,
    ADD CONSTRAINT navigation_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) ON UPDATE CASCADE;
ALTER TABLE post DROP CONSTRAINT post_network_site_fk,
    ADD CONSTRAINT post_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) ON UPDATE CASCADE;
ALTER TABLE post_revision DROP CONSTRAINT post_revision_network_site_fk,
    ADD CONSTRAINT post_revision_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) ON UPDATE CASCADE;
ALTER TABLE role DROP CONSTRAINT role_network_site_fk,
    ADD CONSTRAINT role_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) ON UPDATE CASCADE;
ALTER TABLE setting DROP CONSTRAINT setting_network_site_fk,
    ADD CONSTRAINT setting_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) ON UPDATE CASCADE;
ALTER TABLE site_domain DROP CONSTRAINT site_domain_network_site_fk,
    ADD CONSTRAINT site_domain_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) ON UPDATE CASCADE;
ALTER TABLE site_redirect DROP CONSTRAINT site_redirect_network_site_fk,
    ADD CONSTRAINT site_redirect_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) ON UPDATE CASCADE;
ALTER TABLE site_theme_config DROP CONSTRAINT site_theme_network_site_fk,
    ADD CONSTRAINT site_theme_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id) ON UPDATE CASCADE;

-- +goose Down
ALTER TABLE audit_log DROP CONSTRAINT audit_log_network_site_fk,
    ADD CONSTRAINT audit_log_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id);
ALTER TABLE auth_session DROP CONSTRAINT auth_session_network_site_fk,
    ADD CONSTRAINT auth_session_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id);
ALTER TABLE content_comment DROP CONSTRAINT content_comment_network_site_fk,
    ADD CONSTRAINT content_comment_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id);
ALTER TABLE form_submission DROP CONSTRAINT form_submission_network_site_fk,
    ADD CONSTRAINT form_submission_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id);
ALTER TABLE module_installation DROP CONSTRAINT module_installation_network_site_fk,
    ADD CONSTRAINT module_installation_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id);
ALTER TABLE navigation DROP CONSTRAINT navigation_network_site_fk,
    ADD CONSTRAINT navigation_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id);
ALTER TABLE post DROP CONSTRAINT post_network_site_fk,
    ADD CONSTRAINT post_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id);
ALTER TABLE post_revision DROP CONSTRAINT post_revision_network_site_fk,
    ADD CONSTRAINT post_revision_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id);
ALTER TABLE role DROP CONSTRAINT role_network_site_fk,
    ADD CONSTRAINT role_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id);
ALTER TABLE setting DROP CONSTRAINT setting_network_site_fk,
    ADD CONSTRAINT setting_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id);
ALTER TABLE site_domain DROP CONSTRAINT site_domain_network_site_fk,
    ADD CONSTRAINT site_domain_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id);
ALTER TABLE site_redirect DROP CONSTRAINT site_redirect_network_site_fk,
    ADD CONSTRAINT site_redirect_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id);
ALTER TABLE site_theme_config DROP CONSTRAINT site_theme_network_site_fk,
    ADD CONSTRAINT site_theme_network_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES site(network_id, entity_id);
