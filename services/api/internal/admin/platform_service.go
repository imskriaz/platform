package admin

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const primarySiteSurfaceRule = "primary_site_is_member_other_sites_are_website"

func (s *Service) inPlatformTx(ctx context.Context, tenant tenancy.TenantContext, fn func(pgx.Tx) error) error {
	if err := validateTenantScope(tenant); err != nil {
		return err
	}
	if tenant.Scope != "platform" || strings.TrimSpace(tenant.AccountID) == "" {
		return ErrInvalidScope
	}
	return tenancy.ExecInPlatformTx(ctx, s.pool, tenant, fn)
}

func (s *Service) PlatformDashboard(ctx context.Context, tenant tenancy.TenantContext) (PlatformDashboardDTO, error) {
	var result PlatformDashboardDTO
	err := s.inPlatformTx(ctx, tenant, func(tx pgx.Tx) error {
		row, err := dbgen.New(tx).GetPlatformDashboard(ctx)
		if err != nil {
			return fmt.Errorf("load Platform dashboard: %w", err)
		}
		result = PlatformDashboardDTO{
			NetworkCount:          row.NetworkCount,
			SiteCount:             row.SiteCount,
			ActiveDomainCount:     row.ActiveDomainCount,
			ActiveMemberCount:     row.ActiveMemberCount,
			PublishedContentCount: row.PublishedContentCount,
			MemberNetworkCount:    row.MemberNetworkCount,
		}
		return nil
	})
	return result, err
}

func (s *Service) ListPlatformNetworks(ctx context.Context, tenant tenancy.TenantContext, input ListInput) (PlatformNetworkPageDTO, error) {
	page := normalizePage(input)
	result := PlatformNetworkPageDTO{Items: []PlatformNetworkDTO{}, Page: PageInfoDTO{Limit: page.Limit, Offset: page.Offset}}
	err := s.inPlatformTx(ctx, tenant, func(tx pgx.Tx) error {
		rows, err := dbgen.New(tx).ListPlatformNetworks(ctx, dbgen.ListPlatformNetworksParams{
			PageLimit: int32(page.Limit), PageOffset: int32(page.Offset),
		})
		if err != nil {
			return fmt.Errorf("list Platform Networks: %w", err)
		}
		for _, row := range rows {
			primaryAddress := formatSiteAddress(row.PrimaryHostname, row.PrimaryPath)
			item := PlatformNetworkDTO{
				ID: row.ID, Name: row.Name, Slug: row.Slug, Status: row.Status,
				DefaultLocale: row.DefaultLocale, DefaultTimezone: row.DefaultTimezone,
				PrimarySiteName: row.PrimarySiteName, PrimaryHostname: row.PrimaryHostname,
				PrimaryPath: row.PrimaryPath, PrimaryAddress: primaryAddress,
				SiteCount: row.SiteCount, ActiveMemberCount: row.ActiveMemberCount,
				CreatedAt: row.CreatedAt.Time, UpdatedAt: row.UpdatedAt.Time,
			}
			if row.PrimarySiteID > 0 {
				item.PrimarySiteID = strconv.FormatInt(row.PrimarySiteID, 10)
			}
			result.Items = append(result.Items, item)
			result.Page.Total = row.TotalCount
		}
		return nil
	})
	return result, err
}

func (s *Service) ListPlatformSites(ctx context.Context, tenant tenancy.TenantContext, input ListInput) (PlatformSitePageDTO, error) {
	page := normalizePage(input)
	result := PlatformSitePageDTO{Items: []PlatformSiteDTO{}, Page: PageInfoDTO{Limit: page.Limit, Offset: page.Offset}}
	err := s.inPlatformTx(ctx, tenant, func(tx pgx.Tx) error {
		rows, err := dbgen.New(tx).ListPlatformSites(ctx, dbgen.ListPlatformSitesParams{
			PageLimit: int32(page.Limit), PageOffset: int32(page.Offset),
		})
		if err != nil {
			return fmt.Errorf("list Platform Sites: %w", err)
		}
		for _, row := range rows {
			result.Items = append(result.Items, PlatformSiteDTO{
				ID: row.ID, NetworkID: row.NetworkID, NetworkName: row.NetworkName,
				Name: row.Name, Slug: row.Slug, Status: row.Status,
				DefaultLocale: row.DefaultLocale, Surface: row.SiteSurface,
				PrimaryHostname: row.PrimaryHostname, PrimaryPath: row.PrimaryPath,
				SiteAddress: formatSiteAddress(row.PrimaryHostname, row.PrimaryPath),
				CreatedAt:   row.CreatedAt.Time, UpdatedAt: row.UpdatedAt.Time,
			})
			result.Page.Total = row.TotalCount
		}
		return nil
	})
	return result, err
}

func (s *Service) CreatePlatformNetwork(ctx context.Context, tenant tenancy.TenantContext, input CreatePlatformNetworkInput) (PlatformResourceResultDTO, error) {
	name, slug, locale, err := normalizeProvisioningFields(input.Name, input.Slug, input.DefaultLocale)
	if err != nil {
		return PlatformResourceResultDTO{}, err
	}
	email, err := validateAdminEmail(input.AdminEmail)
	if err != nil {
		return PlatformResourceResultDTO{}, err
	}
	timezone := strings.TrimSpace(input.DefaultTimezone)
	if timezone == "" {
		timezone = "UTC"
	}
	if len(timezone) > 64 {
		return PlatformResourceResultDTO{}, fmt.Errorf("%w: default_timezone is too long", ErrInvalidInput)
	}
	actorID, err := positiveID(tenant.AccountID)
	if err != nil {
		return PlatformResourceResultDTO{}, ErrInvalidScope
	}

	result := PlatformResourceResultDTO{}
	err = s.inPlatformTx(ctx, tenant, func(tx pgx.Tx) error {
		queries := dbgen.New(tx)
		networkID, err := queries.CreatePlatformEntity(ctx, dbgen.CreatePlatformEntityParams{Kind: "network"})
		if err != nil {
			return platformMutationError("create Network entity", err)
		}
		if _, err := queries.CreatePlatformNetwork(ctx, dbgen.CreatePlatformNetworkParams{
			EntityID: networkID, Name: name, Slug: slug, DefaultLocale: locale, DefaultTimezone: timezone,
		}); err != nil {
			return platformMutationError("create Network", err)
		}
		if err := ensurePlatformAdministrator(ctx, queries, networkID, nil, email, actorID); err != nil {
			return err
		}
		result.ID = strconv.FormatInt(networkID, 10)
		after, _ := json.Marshal(map[string]any{
			"name": name, "slug": slug, "admin_email": email,
			"default_locale": locale, "default_timezone": timezone,
		})
		subjectID := result.ID
		if err := queries.InsertPlatformProvisioningAudit(ctx, dbgen.InsertPlatformProvisioningAuditParams{
			NetworkID: &networkID, ActorAccountID: &actorID, ActionKey: "network.created",
			SubjectType: "network", SubjectID: &subjectID, CorrelationID: input.CorrelationID, AfterJson: after,
		}); err != nil {
			return fmt.Errorf("audit Network creation: %w", err)
		}
		return nil
	})
	return result, err
}

func (s *Service) CreatePlatformSite(ctx context.Context, tenant tenancy.TenantContext, input CreatePlatformSiteInput) (PlatformResourceResultDTO, error) {
	networkID, err := positiveID(input.NetworkID)
	if err != nil {
		return PlatformResourceResultDTO{}, err
	}
	name, slug, locale, err := normalizeProvisioningFields(input.Name, input.Slug, input.DefaultLocale)
	if err != nil {
		return PlatformResourceResultDTO{}, err
	}
	address, err := parseSiteAddress(input.SiteAddress)
	if err != nil {
		return PlatformResourceResultDTO{}, err
	}
	email, err := validateAdminEmail(input.AdminEmail)
	if err != nil {
		return PlatformResourceResultDTO{}, err
	}
	actorID, err := positiveID(tenant.AccountID)
	if err != nil {
		return PlatformResourceResultDTO{}, ErrInvalidScope
	}

	result := PlatformResourceResultDTO{}
	err = s.inPlatformTx(ctx, tenant, func(tx pgx.Tx) error {
		queries := dbgen.New(tx)
		network, err := queries.LockNetworkPrimarySite(ctx, networkID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNetworkNotFound
		}
		if err != nil {
			return fmt.Errorf("lock Site Network: %w", err)
		}
		siteID, err := queries.CreatePlatformEntity(ctx, dbgen.CreatePlatformEntityParams{NetworkID: &networkID, Kind: "site"})
		if err != nil {
			return platformMutationError("create Site entity", err)
		}
		if _, err := queries.CreatePlatformSite(ctx, dbgen.CreatePlatformSiteParams{
			EntityID: siteID, NetworkID: networkID, Name: name, Slug: slug, DefaultLocale: locale,
		}); err != nil {
			return platformMutationError("create Site", err)
		}
		if _, err := queries.CreatePlatformSiteAddress(ctx, dbgen.CreatePlatformSiteAddressParams{
			NetworkID: networkID, SiteID: siteID, Hostname: address.Hostname, PathPrefix: address.Path,
		}); err != nil {
			return platformMutationError("create Site address", err)
		}
		if input.MakePrimary || network.PrimarySiteID == 0 {
			if err := queries.SetNetworkPrimarySite(ctx, dbgen.SetNetworkPrimarySiteParams{NetworkID: networkID, PrimarySiteID: &siteID}); err != nil {
				return fmt.Errorf("set new Site as primary: %w", err)
			}
		}
		if err := ensurePlatformAdministrator(ctx, queries, networkID, &siteID, email, actorID); err != nil {
			return err
		}
		result.ID = strconv.FormatInt(siteID, 10)
		after, _ := json.Marshal(map[string]any{
			"network_id": input.NetworkID, "name": name, "slug": slug,
			"site_address": formatSiteAddress(address.Hostname, address.Path),
			"admin_email":  email, "default_locale": locale,
			"primary_site": input.MakePrimary || network.PrimarySiteID == 0,
		})
		subjectID := result.ID
		if err := queries.InsertPlatformProvisioningAudit(ctx, dbgen.InsertPlatformProvisioningAuditParams{
			NetworkID: &networkID, SiteID: &siteID, ActorAccountID: &actorID, ActionKey: "site.created",
			SubjectType: "site", SubjectID: &subjectID, CorrelationID: input.CorrelationID, AfterJson: after,
		}); err != nil {
			return fmt.Errorf("audit Site creation: %w", err)
		}
		return nil
	})
	return result, err
}

func (s *Service) UpdatePlatformSite(ctx context.Context, tenant tenancy.TenantContext, siteIDValue string, input UpdatePlatformSiteInput) (PlatformResourceResultDTO, error) {
	siteID, err := positiveID(siteIDValue)
	if err != nil {
		return PlatformResourceResultDTO{}, err
	}
	targetNetworkID, err := positiveID(input.NetworkID)
	if err != nil {
		return PlatformResourceResultDTO{}, fmt.Errorf("%w: Network is required", ErrInvalidInput)
	}
	name, slug, locale, err := normalizeProvisioningFields(input.Name, input.Slug, input.DefaultLocale)
	if err != nil {
		return PlatformResourceResultDTO{}, err
	}
	address, err := parseSiteAddress(input.SiteAddress)
	if err != nil {
		return PlatformResourceResultDTO{}, err
	}
	status := strings.ToLower(strings.TrimSpace(input.Status))
	if status == "" {
		status = "active"
	}
	if status != "active" && status != "suspended" {
		return PlatformResourceResultDTO{}, fmt.Errorf("%w: status must be active or suspended", ErrInvalidInput)
	}
	actorID, err := positiveID(tenant.AccountID)
	if err != nil {
		return PlatformResourceResultDTO{}, ErrInvalidScope
	}

	result := PlatformResourceResultDTO{ID: siteIDValue}
	err = s.inPlatformTx(ctx, tenant, func(tx pgx.Tx) error {
		queries := dbgen.New(tx)
		current, err := queries.LockPlatformSiteForUpdate(ctx, siteID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrSiteNotFound
		}
		if err != nil {
			return fmt.Errorf("lock Site: %w", err)
		}
		if _, err := queries.LockNetworkPrimarySite(ctx, targetNetworkID); errors.Is(err, pgx.ErrNoRows) {
			return ErrNetworkNotFound
		} else if err != nil {
			return fmt.Errorf("lock target Network: %w", err)
		}
		before, _ := json.Marshal(map[string]any{
			"name": current.Name, "slug": current.Slug, "status": current.Status,
			"network_id":     current.NetworkID,
			"default_locale": current.DefaultLocale,
			"site_address":   formatSiteAddress(current.Hostname, current.PathPrefix),
		})
		if current.NetworkID != targetNetworkID {
			assignments, err := queries.ListSiteRoleAssignmentsForMove(ctx, &siteID)
			if err != nil {
				return fmt.Errorf("load Site access assignments: %w", err)
			}
			if err := queries.DeleteSiteRoleAssignmentsForMove(ctx, &siteID); err != nil {
				return fmt.Errorf("detach Site access assignments: %w", err)
			}
			if err := queries.ClearMovedSiteAsPrimary(ctx, &siteID); err != nil {
				return fmt.Errorf("clear previous Network primary Site: %w", err)
			}
			if err := queries.MovePlatformSiteToNetwork(ctx, dbgen.MovePlatformSiteToNetworkParams{
				NetworkID: targetNetworkID, SiteID: siteID,
			}); err != nil {
				return platformMutationError("move Site", err)
			}
			if err := queries.MovePlatformSiteEntityToNetwork(ctx, dbgen.MovePlatformSiteEntityToNetworkParams{
				NetworkID: &targetNetworkID, SiteID: siteID,
			}); err != nil {
				return fmt.Errorf("move Site entity ownership: %w", err)
			}
			for _, assignment := range assignments {
				membershipID, err := queries.EnsureRootMembership(ctx, dbgen.EnsureRootMembershipParams{
					NetworkID: targetNetworkID, AccountID: assignment.AccountID,
				})
				if err != nil {
					return fmt.Errorf("move Site access membership: %w", err)
				}
				if err := queries.RestoreSiteRoleAssignmentAfterMove(ctx, dbgen.RestoreSiteRoleAssignmentAfterMoveParams{
					AccountID: assignment.AccountID, MembershipID: &membershipID, RoleID: assignment.RoleID,
					NetworkID: &targetNetworkID, ExpiresAt: assignment.ExpiresAt,
					GrantedByAccountID: assignment.GrantedByAccountID,
				}); err != nil {
					return fmt.Errorf("restore Site access assignment: %w", err)
				}
			}
		}
		if err := queries.UpdatePlatformSite(ctx, dbgen.UpdatePlatformSiteParams{
			Name: name, Slug: slug, Status: status, DefaultLocale: locale, SiteID: siteID,
		}); err != nil {
			return platformMutationError("update Site", err)
		}
		if err := queries.UpdatePlatformSiteAddress(ctx, dbgen.UpdatePlatformSiteAddressParams{
			Hostname: address.Hostname, PathPrefix: address.Path, DomainID: current.DomainID,
		}); err != nil {
			return platformMutationError("update Site address", err)
		}
		after, _ := json.Marshal(map[string]any{
			"name": name, "slug": slug, "status": status, "default_locale": locale,
			"network_id":   targetNetworkID,
			"site_address": formatSiteAddress(address.Hostname, address.Path),
		})
		subjectID := siteIDValue
		if err := queries.InsertPlatformSiteUpdateAudit(ctx, dbgen.InsertPlatformSiteUpdateAuditParams{
			NetworkID: &targetNetworkID, SiteID: &siteID, ActorAccountID: &actorID,
			SubjectID: &subjectID, CorrelationID: input.CorrelationID, BeforeJson: before, AfterJson: after,
		}); err != nil {
			return fmt.Errorf("audit Site update: %w", err)
		}
		return nil
	})
	return result, err
}

func ensurePlatformAdministrator(ctx context.Context, queries *dbgen.Queries, networkID int64, siteID *int64, email string, actorID int64) error {
	accountID, err := queries.FindAccountByEmailForPlatform(ctx, email)
	if errors.Is(err, pgx.ErrNoRows) {
		displayName := strings.TrimSpace(strings.SplitN(email, "@", 2)[0])
		accountID, err = queries.CreatePlatformAccount(ctx, dbgen.CreatePlatformAccountParams{Email: email, DisplayName: displayName})
	}
	if err != nil {
		return platformMutationError("resolve administrator account", err)
	}
	membershipID, err := queries.EnsureRootMembership(ctx, dbgen.EnsureRootMembershipParams{NetworkID: networkID, AccountID: accountID})
	if err != nil {
		return fmt.Errorf("ensure administrator membership: %w", err)
	}
	scopeType, roleKey, roleName, description := "network", "network_administrator", "Network Administrator", "Full Network administration."
	if siteID != nil {
		scopeType, roleKey, roleName, description = "site", "site_administrator", "Site Administrator", "Full Site administration."
	}
	roleID, err := queries.EnsureScopedAdministratorRole(ctx, dbgen.EnsureScopedAdministratorRoleParams{
		NetworkID: &networkID, SiteID: siteID, ScopeType: scopeType, RoleKey: roleKey,
		Name: roleName, Description: &description,
	})
	if err != nil {
		return fmt.Errorf("ensure administrator role: %w", err)
	}
	if err := queries.GrantAllowedPermissionsToRole(ctx, dbgen.GrantAllowedPermissionsToRoleParams{RoleID: roleID, ScopeType: scopeType}); err != nil {
		return fmt.Errorf("grant administrator permissions: %w", err)
	}
	if err := queries.EnsureAdministratorAssignment(ctx, dbgen.EnsureAdministratorAssignmentParams{
		AccountID: accountID, MembershipID: &membershipID, RoleID: roleID,
		NetworkID: &networkID, GrantedByAccountID: &actorID,
	}); err != nil {
		return fmt.Errorf("assign administrator role: %w", err)
	}
	return nil
}

func formatSiteAddress(hostname, pathPrefix string) string {
	if hostname == "" {
		return ""
	}
	if pathPrefix == "" || pathPrefix == "/" {
		return hostname
	}
	return hostname + pathPrefix
}

func platformMutationError(action string, err error) error {
	var databaseError *pgconn.PgError
	if errors.As(err, &databaseError) && databaseError.Code == "23505" {
		return fmt.Errorf("%w: that slug, email, or Site address is already in use", ErrAlreadyExists)
	}
	return fmt.Errorf("%s: %w", action, err)
}

func (s *Service) SetPrimarySite(ctx context.Context, tenant tenancy.TenantContext, networkID string, input PrimarySiteInput) (PrimarySiteResultDTO, error) {
	parsedNetworkID, err := positiveID(networkID)
	if err != nil {
		return PrimarySiteResultDTO{}, err
	}
	parsedSiteID, err := positiveID(input.SiteID)
	if err != nil {
		return PrimarySiteResultDTO{}, err
	}
	return s.changePrimarySite(ctx, tenant, parsedNetworkID, &parsedSiteID, strings.TrimSpace(input.CorrelationID))
}

func (s *Service) ClearPrimarySite(ctx context.Context, tenant tenancy.TenantContext, networkID, correlationID string) (PrimarySiteResultDTO, error) {
	parsedNetworkID, err := positiveID(networkID)
	if err != nil {
		return PrimarySiteResultDTO{}, err
	}
	return s.changePrimarySite(ctx, tenant, parsedNetworkID, nil, strings.TrimSpace(correlationID))
}

func (s *Service) changePrimarySite(ctx context.Context, tenant tenancy.TenantContext, networkID int64, siteID *int64, correlationID string) (PrimarySiteResultDTO, error) {
	result := PrimarySiteResultDTO{NetworkID: strconv.FormatInt(networkID, 10), SurfaceRule: primarySiteSurfaceRule}
	err := s.inPlatformTx(ctx, tenant, func(tx pgx.Tx) error {
		queries := dbgen.New(tx)
		current, err := queries.LockNetworkPrimarySite(ctx, networkID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNetworkNotFound
		}
		if err != nil {
			return fmt.Errorf("lock Network primary Site: %w", err)
		}
		if siteID != nil {
			if _, err := queries.LockPlatformSiteInNetwork(ctx, dbgen.LockPlatformSiteInNetworkParams{
				SiteID: *siteID, NetworkID: networkID,
			}); errors.Is(err, pgx.ErrNoRows) {
				return ErrSiteOutsideNetwork
			} else if err != nil {
				return fmt.Errorf("lock primary Site candidate: %w", err)
			}
			result.PrimarySiteID = strconv.FormatInt(*siteID, 10)
		}

		requested := int64(0)
		if siteID != nil {
			requested = *siteID
		}
		if current.PrimarySiteID == requested {
			return nil
		}

		beforeJSON, _ := json.Marshal(map[string]any{"primary_site_id": nullableID(current.PrimarySiteID)})
		afterJSON, _ := json.Marshal(map[string]any{"primary_site_id": nullableID(requested)})
		if err := queries.SetNetworkPrimarySite(ctx, dbgen.SetNetworkPrimarySiteParams{
			PrimarySiteID: siteID, NetworkID: networkID,
		}); err != nil {
			return fmt.Errorf("set Network primary Site: %w", err)
		}
		actorID, err := positiveID(tenant.AccountID)
		if err != nil {
			return ErrInvalidScope
		}
		if err := queries.InsertPlatformPrimarySiteAudit(ctx, dbgen.InsertPlatformPrimarySiteAuditParams{
			NetworkID: networkID, SiteID: siteID, ActorAccountID: actorID,
			CorrelationID: correlationID, BeforeJson: beforeJSON, AfterJson: afterJSON,
		}); err != nil {
			return fmt.Errorf("audit Network primary Site change: %w", err)
		}
		return nil
	})
	return result, err
}

func positiveID(value string) (int64, error) {
	parsed, err := strconv.ParseInt(strings.TrimSpace(value), 10, 64)
	if err != nil || parsed < 1 {
		return 0, ErrInvalidInput
	}
	return parsed, nil
}

func nullableID(value int64) any {
	if value < 1 {
		return nil
	}
	return strconv.FormatInt(value, 10)
}
