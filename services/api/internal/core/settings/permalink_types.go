package settings

// SitePermalinkSettings is the single Site-scoped authority for public content
// path structure and taxonomy archive bases. An empty Structure selects Plain
// permalinks, where the content ID is carried in the query string.
type SitePermalinkSettings struct {
	Structure    string `json:"structure"`
	CategoryBase string `json:"category_base"`
	TagBase      string `json:"tag_base"`
	Revision     string `json:"revision"`
}

type UpdateSitePermalinkSettings struct {
	Structure    string `json:"structure"`
	CategoryBase string `json:"category_base"`
	TagBase      string `json:"tag_base"`
	Revision     string `json:"revision"`
}
