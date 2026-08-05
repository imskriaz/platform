---
type: Product Specification
title: AlumniCommons Member Area
description: Defines the LinkedIn-class professional-networking experience available as each network's root site.
tags: [member, linkedin-parity, social, jobs, messaging]
status: draft
---

# Member Area (LinkedIn Clone)

## Overview

The Member Area is the **root site** of every network and targets LinkedIn-class capability and workflow parity with original AlumniCommons branding and implementation. All features, fields, and sections are configurable via the admin panel. See the canonical [product parity and flow specification](06-PRODUCT_PARITY_AND_FLOWS.md).

## Core Features

### 1. Feed

The central content stream showing posts from connections, followed users, and organizations.

**Features:**
- Post creation (text, images, documents, polls)
- Reactions (like, celebrate, support, etc. - configurable)
- Comments (nested, with mentions)
- Repost/Share
- Save/Bookmark
- Report
- Algorithm options: Relevance, Latest, Following

**Admin Configurable:**
- Available post types
- Reaction types
- Comment depth
- Feed algorithm weights
- Content policies

### 2. Profiles

User profiles showcasing professional identity.

**Sections:**
- Header: Avatar, cover photo, name, headline, location
- About: Bio/summary
- Experience: Work history (company, role, dates, description)
- Education: Schools, degrees, dates
- Skills: Endorsable skill list
- Certifications: Licenses and certificates
- Projects: Portfolio items
- Languages: Language proficiency
- Recommendations: Received endorsements
- Activity: Posts, comments, reactions

**Admin Configurable:**
- Which sections are enabled
- Custom profile fields
- Required vs optional fields
- Public visibility per field
- Profile completion requirements

### 3. Connections

Network building and management.

**Features:**
- Send/receive connection requests
- Accept/ignore requests
- Follow without connecting
- Mutual connections display
- Connection notes (private)
- Import contacts (optional)

**Admin Configurable:**
- Connection limit
- Request requirements (email, mutual connections)
- Auto-approve rules

### 4. Messaging

Direct and group communication.

**Features:**
- 1:1 direct messages
- Group conversations
- Rich media (images, files, links)
- Read receipts
- Typing indicators
- Message reactions
- InMail (message non-connections, if enabled)

**Admin Configurable:**
- InMail enabled/disabled
- Message length limits
- Attachment types
- Retention policy

### 5. Jobs

Job listings and applications.

**Features:**
- Job search with filters (location, remote, salary, type)
- Job alerts (email/push)
- Save jobs
- Apply with profile or custom form
- Application tracking
- Company pages
- Recruiter tools (post jobs, manage applicants)

**Admin Configurable:**
- Job fields (salary range, benefits, etc.)
- Application form
- Approval workflow
- Featured job options

### 6. Notifications

Activity and system notifications.

**Types:**
- Connection requests/acceptances
- Post reactions/comments
- Mentions
- Job alerts
- Messages
- Profile views
- System announcements

**Admin Configurable:**
- Notification types enabled
- Email/push preferences
- Digest frequency

### 7. Search

Platform-wide search.

**Searchable:**
- People (name, title, company, skills)
- Jobs (title, company, location)
- Posts (content, hashtags)
- Companies/Organizations
- Groups/Communities

**Features:**
- Typeahead suggestions
- Filters per category
- Saved searches
- Recent searches

### 8. Organizations (Spaces)

Company and community pages.

**Features:**
- Organization profile (logo, cover, about)
- Followers
- Posts/Updates
- Job listings
- Member directory (if enabled)
- Admin roles

**Admin Configurable:**
- Organization types
- Custom fields
- Admin permissions

## UI Structure

```
┌─────────────────────────────────────────────────────────────┐
│ Header                                                       │
│ [Logo] [Search]        [Home] [Network] [Messages]           │
│                        [Notifications] [Me ▼]                │
├─────────────────────────────────────────────────────────────┤
│ Filter, subnav, tools, and context                           │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌──────────┐  ┌────────────────────┐  ┌──────────────────┐ │
│  │ Left     │  │ Main Content       │  │ Right Sidebar    │ │
│  │ Sidebar  │  │ (Feed, Profile,    │  │ (Suggestions,    │ │
│  │ (Profile │  │  Jobs, Messages)   │  │  News, Ads)      │ │
│  │  Card,   │  │                    │  │                  │ │
│  │  Nav)    │  │                    │  │                  │ │
│  └──────────┘  └────────────────────┘  └──────────────────┘ │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

## Screen States (Rule 6)

Every remote screen implements:
- **Loading**: Skeleton loaders
- **Empty**: Helpful empty states with CTAs
- **Error**: Error message with retry
- **Forbidden**: Access denied explanation
- **Offline**: Offline banner, cached data
- **Retry**: Retry buttons on failures

## Data Model Mapping

| Feature | Tables |
|---------|--------|
| Posts | `post` + `entity_field_value` |
| Reactions | `entity_link` (relation: reacted_to) |
| Comments | `post` (type: comment) + `entity_link` |
| Connections | `entity_link` (relation: connected_to) |
| Follows | `entity_link` (relation: follows) |
| Messages | `thread`, `thread_member`, `message` |
| Jobs | `post` (type: job) + `entity_field_value` |
| Applications | `entity_link` + `form_submission` + `workflow_instance` |
| Notifications | `notification` |
| Profile views | `entity_link` (relation: viewed_profile) |

## Admin Integration

All member area features are managed through:

1. **Network Admin**: Enable/disable features, set policies
2. **Site Admin**: Moderate content, manage members
3. **Field Builder**: Customize profile fields, job fields
4. **Workflow Builder**: Application approval, content moderation
5. **Theme Customizer**: Branding, colors, layout options

## Mobile Considerations

- Bottom navigation bar
- Swipe gestures for actions
- Pull-to-refresh
- Optimized image loading
- Offline draft support
- Push notifications
