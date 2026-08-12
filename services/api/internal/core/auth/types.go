package auth

import "time"

const PrincipalKey = "auth.principal"

type ClientType string

const (
	ClientTypeWeb    ClientType = "web"
	ClientTypeMobile ClientType = "mobile"
)

type User struct {
	ID            string `json:"id"`
	Email         string `json:"email"`
	DisplayName   string `json:"display_name"`
	PlatformAdmin bool   `json:"platform_admin"`
	NetworkRole   string `json:"network_role,omitempty"`
	NetworkMember bool   `json:"network_member"`
}

type OTPRequest struct {
	Email string `json:"email"`
}

type OTPResult struct {
	Email     string `json:"email"`
	ExpiresIn int    `json:"expires_in"`
	DevCode   string `json:"dev_code,omitempty"`
}

type OTPVerify struct {
	Email      string     `json:"email"`
	Code       string     `json:"code"`
	ClientType ClientType `json:"client_type"`
}

type Session struct {
	Authenticated bool       `json:"authenticated"`
	AccessToken   string     `json:"access_token,omitempty"`
	User          *User      `json:"user,omitempty"`
	ExpiresAt     *time.Time `json:"expires_at,omitempty"`
}

type BrowserStartInput struct {
	SourceURL  string `json:"source_url"`
	ReturnPath string `json:"return_path"`
}

type BrowserStartResult struct {
	Authenticated    bool   `json:"authenticated"`
	AuthorizationURL string `json:"authorization_url,omitempty"`
}

type BrowserAuthorizeInput struct {
	TargetURL     string `json:"target_url"`
	State         string `json:"state"`
	CodeChallenge string `json:"code_challenge"`
}

type BrowserAuthorizeResult struct {
	RedirectURL string `json:"redirect_url"`
}

type BrowserExchangeInput struct {
	Code  string `json:"code"`
	State string `json:"state"`
}

type BrowserExchangeResult struct {
	ReturnPath string `json:"return_path"`
}
