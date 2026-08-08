// Package identity serves the tenant registry: Networks, Sites, accounts,
// memberships, Spaces, and dynamic schema fields. Every value returned comes
// from the database inside a tenant transaction; nothing is fabricated here.
package identity

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrInvalidInput = errors.New("invalid input")

var (
	emailPattern = regexp.MustCompile(`^[^@\s]+@[^@\s]+\.[^@\s]+$`)
	slugPattern  = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
)

type NetworkDTO struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Slug    string `json:"slug"`
	Status  string `json:"status"`
	Domain  string `json:"domain,omitempty"`
	Users   int64  `json:"users"`
	Created string `json:"created"`
}

type SiteDTO struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Slug    string `json:"slug"`
	Status  string `json:"status"`
	Network string `json:"network"`
	Domain  string `json:"domain,omitempty"`
	Updated string `json:"updated"`
}

type UserDTO struct {
	ID          string `json:"id"`
	Email       string `json:"email"`
	DisplayName string `json:"display_name"`
	Role        string `json:"role"`
	Status      string `json:"status"`
	NetworkID   string `json:"network_id"`
}

type SpaceDTO struct {
	ID        string `json:"id"`
	NetworkID string `json:"network_id"`
	Name      string `json:"name"`
	Slug      string `json:"slug"`
	SpaceType string `json:"space_type"`
	Members   int64  `json:"members_count"`
}

type MemberDTO struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Email      string `json:"email,omitempty"`
	Role       string `json:"role"`
	Status     string `json:"status"`
	Joined     string `json:"joined"`
	MemberSlug string `json:"member_slug,omitempty"`
	Headline   string `json:"headline,omitempty"`
	Spaces     int64  `json:"spaces"`
}

type FieldDTO struct {
	ID         string `json:"id"`
	Key        string `json:"key"`
	Name       string `json:"name"`
	Type       string `json:"type"`
	Required   bool   `json:"required"`
	Searchable bool   `json:"searchable"`
	Schema     string `json:"schema"`
}

func formatDate(t pgtype.Timestamptz) string {
	if !t.Valid {
		return ""
	}
	return t.Time.Format("2006-01-02")
}

func formatTime(t pgtype.Timestamptz) string {
	if !t.Valid {
		return ""
	}
	return t.Time.UTC().Format(time.RFC3339)
}

func parseID(name, raw string) (int64, error) {
	var id int64
	if _, err := fmt.Sscanf(raw, "%d", &id); err != nil || id < 1 {
		return 0, fmt.Errorf("%w: %s must be a positive integer", ErrInvalidInput, name)
	}
	return id, nil
}

// inTenant runs fn inside the tenant transaction and returns its result.
func inTenant[T any](ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext, fn func(*dbgen.Queries) ([]T, error)) ([]T, error) {
	var result []T
	err := tenancy.ExecInTenantTx(ctx, pool, tCtx, func(tx pgx.Tx) error {
		rows, err := fn(dbgen.New(tx))
		result = rows
		return err
	})
	if err != nil {
		return nil, err
	}
	return result, nil
}

type Service struct{}

func NewService() *Service {
	return &Service{}
}

func (s *Service) ListNetworks(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext) ([]NetworkDTO, error) {
	networkID, err := parseID("network_id", tCtx.GetNetworkID())
	if err != nil {
		return nil, err
	}
	return inTenant(ctx, pool, tCtx, func(q *dbgen.Queries) ([]NetworkDTO, error) {
		rows, err := q.ListTenantNetworks(ctx, networkID)
		if err != nil {
			return nil, err
		}
		result := make([]NetworkDTO, 0, len(rows))
		for _, row := range rows {
			result = append(result, NetworkDTO{
				ID:      row.ID,
				Name:    row.Name,
				Slug:    row.Slug,
				Status:  row.Status,
				Domain:  row.PrimaryDomain,
				Users:   row.MemberCount,
				Created: formatDate(row.CreatedAt),
			})
		}
		return result, nil
	})
}

func (s *Service) ListSites(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext) ([]SiteDTO, error) {
	networkID, err := parseID("network_id", tCtx.GetNetworkID())
	if err != nil {
		return nil, err
	}
	return inTenant(ctx, pool, tCtx, func(q *dbgen.Queries) ([]SiteDTO, error) {
		rows, err := q.ListTenantSites(ctx, networkID)
		if err != nil {
			return nil, err
		}
		result := make([]SiteDTO, 0, len(rows))
		for _, row := range rows {
			result = append(result, SiteDTO{
				ID:      row.ID,
				Name:    row.Name,
				Slug:    row.Slug,
				Status:  row.Status,
				Network: row.NetworkName,
				Domain:  row.PrimaryDomain,
				Updated: formatTime(row.UpdatedAt),
			})
		}
		return result, nil
	})
}

func (s *Service) ListUsers(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext) ([]UserDTO, error) {
	networkID, err := parseID("network_id", tCtx.GetNetworkID())
	if err != nil {
		return nil, err
	}
	return inTenant(ctx, pool, tCtx, func(q *dbgen.Queries) ([]UserDTO, error) {
		rows, err := q.ListTenantUsers(ctx, networkID)
		if err != nil {
			return nil, err
		}
		result := make([]UserDTO, 0, len(rows))
		for _, row := range rows {
			result = append(result, UserDTO{
				ID:          row.ID,
				Email:       row.Email,
				DisplayName: row.DisplayName,
				Role:        row.RoleName,
				Status:      row.Status,
				NetworkID:   tCtx.GetNetworkID(),
			})
		}
		return result, nil
	})
}

func (s *Service) ListMembers(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext) ([]MemberDTO, error) {
	networkID, err := parseID("network_id", tCtx.GetNetworkID())
	if err != nil {
		return nil, err
	}
	return inTenant(ctx, pool, tCtx, func(q *dbgen.Queries) ([]MemberDTO, error) {
		rows, err := q.ListTenantMembers(ctx, networkID)
		if err != nil {
			return nil, err
		}
		result := make([]MemberDTO, 0, len(rows))
		for _, row := range rows {
			result = append(result, MemberDTO{
				ID:         row.ID,
				Name:       row.DisplayName,
				Email:      row.Email,
				Role:       row.RoleName,
				Status:     row.Status,
				Joined:     formatDate(row.JoinedAt),
				MemberSlug: row.MemberSlug,
				Spaces:     row.SpaceCount,
			})
		}
		return result, nil
	})
}

// GetMemberBySlug resolves one member profile inside the resolved Network.
func (s *Service) GetMemberBySlug(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext, slug string) (*MemberDTO, error) {
	if strings.TrimSpace(slug) == "" {
		return nil, fmt.Errorf("%w: member slug is required", ErrInvalidInput)
	}
	networkID, err := parseID("network_id", tCtx.GetNetworkID())
	if err != nil {
		return nil, err
	}
	var member *MemberDTO
	err = tenancy.ExecInTenantTx(ctx, pool, tCtx, func(tx pgx.Tx) error {
		row, err := dbgen.New(tx).GetTenantMemberBySlug(ctx, dbgen.GetTenantMemberBySlugParams{
			NetworkID:  networkID,
			MemberSlug: slug,
		})
		if err != nil {
			return err
		}
		memberSlug := ""
		if row.MemberSlug != nil {
			memberSlug = *row.MemberSlug
		}
		member = &MemberDTO{
			ID:         row.ID,
			Name:       row.DisplayName,
			Role:       row.RoleName,
			Status:     row.Status,
			Joined:     formatDate(row.JoinedAt),
			MemberSlug: memberSlug,
			Headline:   row.Headline,
			Spaces:     row.SpaceCount,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return member, nil
}

func (s *Service) ListSpaces(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext) ([]SpaceDTO, error) {
	networkID, err := parseID("network_id", tCtx.GetNetworkID())
	if err != nil {
		return nil, err
	}
	return inTenant(ctx, pool, tCtx, func(q *dbgen.Queries) ([]SpaceDTO, error) {
		rows, err := q.ListTenantSpaces(ctx, networkID)
		if err != nil {
			return nil, err
		}
		result := make([]SpaceDTO, 0, len(rows))
		for _, row := range rows {
			result = append(result, SpaceDTO{
				ID:        row.ID,
				NetworkID: row.NetworkID,
				Name:      row.Name,
				Slug:      row.Slug,
				SpaceType: row.SpaceType,
				Members:   row.MemberCount,
			})
		}
		return result, nil
	})
}

func (s *Service) ListFields(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext) ([]FieldDTO, error) {
	networkID, err := parseID("network_id", tCtx.GetNetworkID())
	if err != nil {
		return nil, err
	}
	return inTenant(ctx, pool, tCtx, func(q *dbgen.Queries) ([]FieldDTO, error) {
		rows, err := q.ListTenantFields(ctx, networkID)
		if err != nil {
			return nil, err
		}
		result := make([]FieldDTO, 0, len(rows))
		for _, row := range rows {
			result = append(result, FieldDTO{
				ID:         row.ID,
				Key:        row.FieldKey,
				Name:       row.Label,
				Type:       row.FieldType,
				Required:   row.IsRequired,
				Searchable: row.IsSearchable,
				Schema:     row.SchemaName,
			})
		}
		return result, nil
	})
}

// CreateUser invites a member: it provisions the global account (a trusted
// Platform operation, reached only after the members.manage capability check
// in the route) and grants the root membership for the resolved Network.
func (s *Service) CreateUser(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext, email, displayName string) (*UserDTO, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	displayName = strings.TrimSpace(displayName)
	if !emailPattern.MatchString(email) {
		return nil, fmt.Errorf("%w: a valid email address is required", ErrInvalidInput)
	}
	if len(displayName) < 2 {
		return nil, fmt.Errorf("%w: display name must be at least 2 characters", ErrInvalidInput)
	}
	networkID, err := parseID("network_id", tCtx.GetNetworkID())
	if err != nil {
		return nil, err
	}

	u := &UserDTO{
		Email:       email,
		DisplayName: displayName,
		Role:        "Member",
		Status:      "invited",
		NetworkID:   tCtx.GetNetworkID(),
	}
	memberSlug := slugPattern.ReplaceAllString(strings.ToLower(strings.ReplaceAll(displayName, " ", "-")), "")
	if !slugPattern.MatchString(memberSlug) {
		memberSlug = "member"
	}
	err = tenancy.ExecInPlatformTx(ctx, pool, tCtx, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		accountID, err := q.CreateEntity(ctx, dbgen.CreateEntityParams{
			NetworkID: nil,
			Kind:      "account",
			Status:    "active",
		})
		if err != nil {
			return fmt.Errorf("insert entity for account: %w", err)
		}
		if _, err := q.CreateAccount(ctx, dbgen.CreateAccountParams{
			EntityID:    accountID,
			Email:       &email,
			DisplayName: displayName,
			Status:      "invited",
		}); err != nil {
			return fmt.Errorf("insert account: %w", err)
		}
		if _, err := q.CreateRootMembership(ctx, dbgen.CreateRootMembershipParams{
			NetworkID:  networkID,
			AccountID:  accountID,
			MemberSlug: &memberSlug,
		}); err != nil {
			return fmt.Errorf("insert Network membership: %w", err)
		}
		u.ID = fmt.Sprintf("%d", accountID)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return u, nil
}

func (s *Service) CreateSpace(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext, name, slug, spaceType string) (*SpaceDTO, error) {
	name = strings.TrimSpace(name)
	slug = strings.ToLower(strings.TrimSpace(slug))
	spaceType = strings.ToLower(strings.TrimSpace(spaceType))
	if len(name) < 2 {
		return nil, fmt.Errorf("%w: space name must be at least 2 characters", ErrInvalidInput)
	}
	if !slugPattern.MatchString(slug) {
		return nil, fmt.Errorf("%w: slug must be lowercase letters, numbers, and hyphens", ErrInvalidInput)
	}
	if spaceType == "" {
		return nil, fmt.Errorf("%w: space type is required", ErrInvalidInput)
	}
	networkID, err := parseID("network_id", tCtx.GetNetworkID())
	if err != nil {
		return nil, err
	}

	sp := &SpaceDTO{
		NetworkID: tCtx.GetNetworkID(),
		Name:      name,
		Slug:      slug,
		SpaceType: spaceType,
		Members:   0,
	}
	err = tenancy.ExecInTenantTx(ctx, pool, tCtx, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		entityID, err := q.CreateEntity(ctx, dbgen.CreateEntityParams{
			NetworkID: &networkID,
			Kind:      "space",
			Status:    "active",
		})
		if err != nil {
			return fmt.Errorf("insert entity for space: %w", err)
		}
		if _, err := q.CreateSpaceRow(ctx, dbgen.CreateSpaceRowParams{
			EntityID:  entityID,
			NetworkID: networkID,
			Name:      name,
			Slug:      slug,
			SpaceType: spaceType,
		}); err != nil {
			return fmt.Errorf("insert space: %w", err)
		}
		sp.ID = fmt.Sprintf("%d", entityID)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return sp, nil
}
