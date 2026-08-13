package users

import (
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
)

type User struct {
	ID          string `json:"id"`
	NetworkID   string `json:"network_id"`
	DisplayName string `json:"display_name"`
	MemberSlug  string `json:"member_slug"`
	Role        string `json:"role"`
	Status      string `json:"status"`
}

type Page struct {
	Items []User          `json:"items"`
	Page  pagination.Page `json:"page"`
}

type PlatformUserSummary struct {
	ID              string    `json:"id"`
	DisplayName     string    `json:"display_name"`
	Email           string    `json:"email"`
	Status          string    `json:"status"`
	PlatformAdmin   bool      `json:"platform_admin"`
	MembershipCount int64     `json:"membership_count"`
	CreatedAt       time.Time `json:"created_at"`
}

type PlatformUserPage struct {
	Items []PlatformUserSummary `json:"items"`
	Page  pagination.Page       `json:"page"`
}

type PlatformUserMembership struct {
	NetworkID    string           `json:"network_id"`
	NetworkName  string           `json:"network_name"`
	MemberSlug   string           `json:"member_slug"`
	Role         string           `json:"role"`
	Status       string           `json:"status"`
	JoinedAt     time.Time        `json:"joined_at"`
	RoleEditable bool             `json:"role_editable"`
	Sites        []UserSiteAccess `json:"sites"`
}

type UserSiteAccess struct {
	SiteID   string  `json:"site_id"`
	SiteName string  `json:"site_name"`
	SiteURL  string  `json:"site_url"`
	Role     *string `json:"role"`
}

type PlatformUser struct {
	ID              string                   `json:"id"`
	DisplayName     string                   `json:"display_name"`
	Email           string                   `json:"email"`
	Phone           *string                  `json:"phone"`
	Status          string                   `json:"status"`
	Locale          string                   `json:"locale"`
	Timezone        string                   `json:"timezone"`
	PlatformAdmin   bool                     `json:"platform_admin"`
	EmailVerifiedAt *time.Time               `json:"email_verified_at"`
	CreatedAt       time.Time                `json:"created_at"`
	UpdatedAt       time.Time                `json:"updated_at"`
	Memberships     []PlatformUserMembership `json:"memberships"`
}

type NetworkAdminUserSummary struct {
	ID           string    `json:"id"`
	DisplayName  string    `json:"display_name"`
	Email        string    `json:"email"`
	MemberSlug   string    `json:"member_slug"`
	Role         string    `json:"role"`
	Status       string    `json:"status"`
	JoinedAt     time.Time `json:"joined_at"`
	RoleEditable bool      `json:"role_editable"`
}

type NetworkAdminUserPage struct {
	Items []NetworkAdminUserSummary `json:"items"`
	Page  pagination.Page           `json:"page"`
}

type NetworkAdminUser struct {
	ID              string           `json:"id"`
	DisplayName     string           `json:"display_name"`
	Email           string           `json:"email"`
	Phone           *string          `json:"phone"`
	GlobalStatus    string           `json:"global_status"`
	Locale          string           `json:"locale"`
	Timezone        string           `json:"timezone"`
	EmailVerifiedAt *time.Time       `json:"email_verified_at"`
	MemberSlug      string           `json:"member_slug"`
	Role            string           `json:"role"`
	Status          string           `json:"status"`
	JoinedAt        time.Time        `json:"joined_at"`
	RoleEditable    bool             `json:"role_editable"`
	Sites           []UserSiteAccess `json:"sites"`
}

type UpdatePlatformUser struct {
	DisplayName string  `json:"display_name"`
	Email       string  `json:"email"`
	Phone       *string `json:"phone"`
	Status      string  `json:"status"`
	Locale      string  `json:"locale"`
	Timezone    string  `json:"timezone"`
}

type UpdateMembership struct {
	Status string `json:"status"`
}

type RegenerateMemberSlug struct {
	ExpectedMemberSlug string `json:"expected_member_slug"`
}

type AssignUserRole struct {
	RoleKey string `json:"role_key"`
}
