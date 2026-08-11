package settings

type PlatformSettings struct {
	PlatformURL *string `json:"platform_url"`
}

type UpdatePlatformSettings struct {
	PlatformURL string `json:"platform_url"`
}
