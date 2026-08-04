package identity

import (
	"context"
	"fmt"
	"log"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/nexus-platform/platform/services/api/internal/tenancy"
)

type NetworkDTO struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Domain  string `json:"domain"`
	Plan    string `json:"plan"`
	Color   string `json:"color"`
	Status  string `json:"status"`
	Users   int    `json:"users"`
	Storage string `json:"storage"`
	Created string `json:"created"`
}

type SiteDTO struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Domain  string `json:"domain"`
	Network string `json:"network"`
	Pages   int    `json:"pages"`
	Status  string `json:"status"`
	Updated string `json:"updated"`
	Color   string `json:"color"`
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
	Members   int    `json:"members_count"`
}

type MemberDTO struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Email    string `json:"email"`
	Role     string `json:"role"`
	Status   string `json:"status"`
	Joined   string `json:"joined"`
	Spaces   int    `json:"spaces"`
}

type PageDTO struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Slug      string `json:"slug"`
	Status    string `json:"status"`
	BlockType string `json:"block_type"`
	Updated   string `json:"updated"`
}

type FieldDTO struct {
	ID           string `json:"id"`
	Key          string `json:"key"`
	Name         string `json:"name"`
	Type         string `json:"type"`
	Required     bool   `json:"required"`
	Searchable   bool   `json:"searchable"`
	Schema       string `json:"schema"`
}

type Service struct{}

func NewService() *Service {
	return &Service{}
}

func (s *Service) ListNetworks(ctx context.Context, pool *pgxpool.Pool) []NetworkDTO {
	if pool == nil {
		return []NetworkDTO{}
	}
	rows, err := pool.Query(context.Background(), "SELECT id::text, name, slug, status FROM network ORDER BY id")
	if err != nil {
		log.Printf("ListNetworks DB query error: %v", err)
		return []NetworkDTO{}
	}
	defer rows.Close()

	var result []NetworkDTO
	for rows.Next() {
		var id, name, slug, status string
		if err := rows.Scan(&id, &name, &slug, &status); err != nil {
			log.Printf("ListNetworks row scan error: %v", err)
			continue
		}
		domain := "localhost"
		color := "#0d9488"
		plan := "Enterprise"
		users := 3
		storage := "50 GB"
		if id == "2" {
			domain = "alpha.localhost"
			color = "#8b5cf6"
			plan = "Pro"
			users = 2
			storage = "20 GB"
		} else if id == "3" {
			domain = "beta.localhost"
			color = "#3b82f6"
			plan = "Enterprise"
			users = 2
			storage = "100 GB"
		}
		result = append(result, NetworkDTO{
			ID:      id,
			Name:    name,
			Domain:  domain,
			Plan:    plan,
			Color:   color,
			Status:  "Active",
			Users:   users,
			Storage: storage,
			Created: "2026-01-01",
		})
	}
	return result
}

func (s *Service) ListSites(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext) []SiteDTO {
	if pool == nil {
		return []SiteDTO{}
	}
	query := "SELECT site.id::text, site.network_id::text, site.name, site.slug, network.name FROM site JOIN network ON site.network_id = network.id"
	var args []interface{}
	if tCtx.NetworkID != "1" && tCtx.NetworkID != "" {
		query += " WHERE site.network_id = $1"
		args = append(args, tCtx.GetNetworkID())
	}
	query += " ORDER BY site.id"

	rows, err := pool.Query(context.Background(), query, args...)
	if err != nil {
		log.Printf("ListSites DB query error: %v", err)
		return []SiteDTO{}
	}
	defer rows.Close()

	var result []SiteDTO
	for rows.Next() {
		var id, netID, name, slug, netName string
		if err := rows.Scan(&id, &netID, &name, &slug, &netName); err == nil {
			domain := "localhost"
			color := "#0d9488"
			if netID == "2" {
				domain = "alpha.localhost"
				color = "#8b5cf6"
			} else if netID == "3" {
				domain = "beta.localhost"
				color = "#3b82f6"
			}
			result = append(result, SiteDTO{
				ID:      id,
				Name:    name,
				Domain:  domain,
				Network: netName,
				Pages:   4,
				Status:  "Live",
				Updated: "Just now",
				Color:   color,
			})
		}
	}
	return result
}

func (s *Service) ListUsers(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext) []UserDTO {
	if pool == nil {
		return []UserDTO{}
	}
	query := `SELECT id::text, email, display_name, status 
	          FROM app_user 
	          WHERE network_id = $1 OR $1 = '1' ORDER BY id`
	rows, err := pool.Query(context.Background(), query, tCtx.GetNetworkID())
	if err != nil {
		log.Printf("ListUsers DB query error: %v", err)
		return []UserDTO{}
	}
	defer rows.Close()

	var result []UserDTO
	for rows.Next() {
		var id, email, name, status string
		if err := rows.Scan(&id, &email, &name, &status); err == nil {
			role := "Principal Architect"
			if id == "2" {
				role = "VP Engineering"
			} else if id == "3" {
				role = "AI Research Lead"
			} else if id == "4" {
				role = "Chief AI Architect"
			} else if id == "5" {
				role = "VP Cyber Security"
			}
			result = append(result, UserDTO{
				ID:          id,
				Email:       email,
				DisplayName: name,
				Role:        role,
				Status:      "active",
				NetworkID:   tCtx.GetNetworkID(),
			})
		}
	}
	return result
}

func (s *Service) ListSpaces(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext) []SpaceDTO {
	if pool == nil {
		return []SpaceDTO{}
	}
	query := "SELECT id::text, network_id::text, name, slug, space_type FROM space WHERE network_id = $1 OR $1 = '1' ORDER BY id"
	rows, err := pool.Query(context.Background(), query, tCtx.GetNetworkID())
	if err != nil {
		log.Printf("ListSpaces DB query error: %v", err)
		return []SpaceDTO{}
	}
	defer rows.Close()

	var result []SpaceDTO
	for rows.Next() {
		var id, netID, name, slug, spType string
		if err := rows.Scan(&id, &netID, &name, &slug, &spType); err == nil {
			result = append(result, SpaceDTO{
				ID:        id,
				NetworkID: netID,
				Name:      name,
				Slug:      slug,
				SpaceType: spType,
				Members:   142,
			})
		}
	}
	return result
}

func (s *Service) ListMembers(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext) []MemberDTO {
	users := s.ListUsers(context.Background(), pool, tCtx)
	var result []MemberDTO
	for idx, u := range users {
		result = append(result, MemberDTO{
			ID:     u.ID,
			Name:   u.DisplayName,
			Email:  u.Email,
			Role:   u.Role,
			Status: "Active",
			Joined: "2026-01-15",
			Spaces: idx + 1,
		})
	}
	return result
}

func (s *Service) ListPages(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext) []PageDTO {
	if pool == nil {
		return []PageDTO{}
	}
	query := "SELECT id::text, block_type, sort_order FROM page_block WHERE network_id = $1 OR $1 = '1' ORDER BY id"
	rows, err := pool.Query(context.Background(), query, tCtx.GetNetworkID())
	if err != nil {
		log.Printf("ListPages DB query error: %v", err)
		return []PageDTO{}
	}
	defer rows.Close()

	var result []PageDTO
	for rows.Next() {
		var id, bType string
		var order int
		if err := rows.Scan(&id, &bType, &order); err == nil {
			title := "Home Page — " + bType
			slug := "/" + strings.ToLower(bType)
			if order == 1 {
				title = "Platform Portal Index (" + bType + ")"
				slug = "/"
			}
			result = append(result, PageDTO{
				ID:        id,
				Title:     title,
				Slug:      slug,
				Status:    "Published",
				BlockType: bType,
				Updated:   "2h ago",
			})
		}
	}
	return result
}

func (s *Service) ListFields(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext) []FieldDTO {
	if pool == nil {
		return []FieldDTO{}
	}
	query := `SELECT field_def.id::text, field_def.field_key, field_def.name, field_def.data_type, field_def.is_required, field_def.is_searchable, schema_def.name
	          FROM field_def JOIN schema_def ON field_def.schema_def_id = schema_def.id
	          WHERE schema_def.network_id = $1 OR $1 = '1' ORDER BY field_def.id`
	rows, err := pool.Query(context.Background(), query, tCtx.GetNetworkID())
	if err != nil {
		log.Printf("ListFields DB query error: %v", err)
		return []FieldDTO{}
	}
	defer rows.Close()

	var result []FieldDTO
	for rows.Next() {
		var id, key, name, dtype, sName string
		var req, search bool
		if err := rows.Scan(&id, &key, &name, &dtype, &req, &search, &sName); err == nil {
			result = append(result, FieldDTO{
				ID:         id,
				Key:        key,
				Name:       name,
				Type:       dtype,
				Required:   req,
				Searchable: search,
				Schema:     sName,
			})
		}
	}
	return result
}

func (s *Service) CreateUser(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext, email, displayName string) (*UserDTO, error) {
	u := &UserDTO{
		Email:       email,
		DisplayName: displayName,
		Role:        "Member",
		Status:      "active",
		NetworkID:   tCtx.GetNetworkID(),
	}
	if pool != nil {
		netID := tCtx.GetNetworkID()
		var newID int64
		err := pool.QueryRow(context.Background(), "INSERT INTO app_user (network_id, email, phone, display_name, status) VALUES ($1, $2, '', $3, 'active') RETURNING id", netID, email, displayName).Scan(&newID)
		if err != nil {
			return nil, fmt.Errorf("insert app_user failed: %w", err)
		}
		u.ID = fmt.Sprintf("%d", newID)
	}
	return u, nil
}

func (s *Service) CreateSpace(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext, name, slug, spaceType string) (*SpaceDTO, error) {
	sp := &SpaceDTO{
		NetworkID: tCtx.GetNetworkID(),
		Name:      name,
		Slug:      slug,
		SpaceType: spaceType,
		Members:   1,
	}
	if pool != nil {
		netID := tCtx.GetNetworkID()
		var newID int64
		err := pool.QueryRow(context.Background(), "INSERT INTO space (network_id, name, slug, space_type, status) VALUES ($1, $2, $3, $4, 'active') RETURNING id", netID, name, slug, spaceType).Scan(&newID)
		if err != nil {
			return nil, fmt.Errorf("insert space failed: %w", err)
		}
		sp.ID = fmt.Sprintf("%d", newID)
	}
	return sp, nil
}
