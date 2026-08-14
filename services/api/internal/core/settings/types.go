package settings

type NetworkSettings struct {
	NetworkName string `json:"network_name"`
	Locale      string `json:"locale"`
	Timezone    string `json:"timezone"`
}

type UpdateNetworkSettings struct {
	NetworkName string `json:"network_name"`
	Locale      string `json:"locale"`
	Timezone    string `json:"timezone"`
}

type SiteSettings struct {
	SiteTitle           string  `json:"site_title"`
	Tagline             string  `json:"tagline"`
	AdministrationEmail string  `json:"administration_email"`
	PrimaryLocale       string  `json:"primary_locale"`
	Timezone            string  `json:"timezone"`
	DateFormat          string  `json:"date_format"`
	IconAssetID         *string `json:"icon_asset_id"`
	IconURL             *string `json:"icon_url"`
}

type UpdateSiteSettings struct {
	SiteTitle           string  `json:"site_title"`
	Tagline             string  `json:"tagline"`
	AdministrationEmail string  `json:"administration_email"`
	PrimaryLocale       string  `json:"primary_locale"`
	Timezone            string  `json:"timezone"`
	DateFormat          string  `json:"date_format"`
	IconAssetID         *string `json:"icon_asset_id"`
}
