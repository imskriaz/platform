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
			item := PlatformNetworkDTO{
				ID: row.ID, Name: row.Name, Slug: row.Slug, Status: row.Status,
				DefaultLocale: row.DefaultLocale, DefaultTimezone: row.DefaultTimezone,
				PrimarySiteName: row.PrimarySiteName, PrimaryHostname: row.PrimaryHostname,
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
				PrimaryHostname: row.PrimaryHostname,
				CreatedAt:       row.CreatedAt.Time, UpdatedAt: row.UpdatedAt.Time,
			})
			result.Page.Total = row.TotalCount
		}
		return nil
	})
	return result, err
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
