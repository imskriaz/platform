# Site settings parity

This inventory maps WordPress administration settings to the Platform's
canonical authorities. Parity means equivalent Site outcomes, not copying
legacy controls that have no supported runtime behavior.

| WordPress screen | Platform destination | Supported options | Deliberately excluded |
|---|---|---|---|
| General | Site Setup → Settings → General | Site title, tagline, administration contact, visibility, timezone, date format, time format, week start | Application and Site addresses are managed with the Site record; open registration and default access are governed by membership and role policies. |
| Writing | Site Setup → Settings → Writing | Default Post Category and default Post Format | Post by email and update-service pings have no compiled transport/capability. |
| Reading | Customiser → Site pages, plus Site Setup → Settings → Reading | Home Page, Posts Page, cover image, posts per page, search-engine visibility | Feed controls remain absent until a public feed contract exists. |
| Discussion | Site Setup → Settings → Discussion | Comments on new Posts and maximum reply depth; comments retain the safe pending-moderation default | Anonymous comment cookies, pingbacks, trackbacks, avatars, word blocklists, and automatic approval have no matching identity/moderation authority. |
| Media | Site Setup → Settings → Media | Read-only authoritative upload behavior and limits | WordPress thumbnail/medium/large generation and calendar folders are not exposed because assets are stored once and no derived-image pipeline is registered. |
| Permalinks | Site Setup → Settings → Permalinks | Existing Post structure, Category base, and Tag base | None. |
| Privacy | Customiser → Site pages | Published Privacy Policy Page | Policy generation is content creation and remains in Pages. |
| Connectors | Site Setup → Connections | Providers contributed by installed Plugins; safe empty state when none are registered | No generic API-key table or unencrypted secret fallback. Provider credentials require a typed Plugin-owned connection lifecycle. |
| Language | Site Setup → Settings → Language | Existing primary language, browser preference, and language paths | Language installation and activation remain in the separate Languages registry. |

The public Site Design System remains the only appearance authority. Site
behavior settings are typed relational columns and customer-visible Page and
asset selections remain in the revision-safe Site presentation authority.

Reference inventory:

- <https://wordpress.org/documentation/article/settings-general-screen/>
- <https://wordpress.org/documentation/article/settings-writing-screen/>
- <https://wordpress.org/documentation/article/settings-reading-screen/>
- <https://wordpress.org/documentation/article/settings-discussion-screen/>
- <https://wordpress.org/documentation/article/settings-media-screen/>
- <https://wordpress.org/documentation/article/customize-permalinks/>
- <https://wordpress.org/documentation/article/settings-privacy-screen/>
- <https://wordpress.org/documentation/article/settings-connectors-screen/>
