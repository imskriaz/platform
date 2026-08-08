---
type: Product Specification
title: AlumniCommons Admin System
description: Defines platform, network, and site administration with WordPress Admin-class workflow parity.
tags: [admin, wordpress-parity, permissions, cms]
status: draft
---

# Admin System

## Overview

The AlumniCommons admin targets **WordPress Admin-class workflow parity**: menu-based navigation, content and media management, block editing, appearance, users and roles, tools, settings, site health, extensibility, and multisite administration. Everything is configurable without code changes. See the canonical [product parity and flow specification](06-PRODUCT_PARITY_AND_FLOWS.md).

## Domain-Resolved Admin Levels

The browser has one admin authority: `https://{verified-domain}/admin`. The server resolves the active Site and parent Network from the verified hostname, authenticates the account, and selects the highest authorized scope in this order: Platform, Network, Site. Browser URLs never contain tenant identifiers or tenant slugs.

Task destinations use stable slugs beneath the resolved admin entry. Currently implemented: `/admin` (scoped overview) and `/admin/database` (Platform operations). Target destinations such as `/admin/posts` and `/admin/pages` are added to the sidebar together with their routes as they land. Navigation is capability-filtered; hidden options also remain protected by server authorization.

### 1. Platform Admin

**Scope**: All networks
**URL**: `/admin` on the active verified domain; Platform-only destinations include `/admin/database`

| Section | Features |
|---------|----------|
| Dashboard | Platform metrics, network count, revenue, alerts |
| Networks | Create/edit/suspend networks, view network details |
| Network Billing | Subscriptions, plans, invoices, payment history |
| Global Users | View all users, impersonate, suspend |
| Global Settings | Platform name, logo, default locale, feature flags |
| Site Templates | Pre-configured site templates for networks |
| Type Library | Global type definitions available to networks |
| Workflow Templates | Reusable workflow definitions |
| Reports | Platform-wide analytics, network comparison |
| Audit Log | Platform-level security events |
| System | Health checks, queue status, cache management |
| Database | Read-only PostgreSQL capacity, migrations, table estimates, and forced-RLS evidence |

### 2. Network Admin

**Scope**: One network
**URL**: `/admin` on a domain whose resolved Network is available to the authenticated role

| Section | Features |
|---------|----------|
| Dashboard | Network metrics, member count, activity summary |
| Sites | Create/edit sites, assign domains, enable features |
| Members | View/manage network members, roles, invitations |
| Organizations | Manage spaces (companies, groups, teams) |
| Content Types | Define custom types (events, jobs, courses) |
| Field Builder | Create/configure fields for each type |
| Forms | Build forms with drag-drop field builder |
| Workflows | Configure approval flows, automation |
| Pages | Page builder for network-level pages |
| Theme | Network branding, colors, logo |
| Navigation | Menu builder |
| Roles & Permissions | Define roles, assign permissions |
| Reports | Network analytics, member activity |
| Settings | Network-specific configuration |

### 3. Site Admin

**Scope**: One site
**URL**: `/admin` on the Site domain; task pages use stable slugs beneath it (target: `/admin/posts`, `/admin/pages`, …)

| Section | Features |
|---------|----------|
| Dashboard | Site metrics, recent activity |
| Content | Manage posts, pages, media |
| Members | Site-specific member management |
| Moderation | Content review, reports, flags |
| Forms | Site-specific form configuration |
| Pages | Page builder for site pages |
| Theme | Site-specific theme customization |
| Navigation | Site menu builder |
| SEO | Meta tags, sitemaps, redirects |
| Settings | Site-specific configuration |

## Admin UI Patterns

### Navigation

```
┌─────────────────────────────────────────────────────────────┐
│  [Logo]  AlumniCommons Admin                    [Search] [User] [▼] │
├────────────┬────────────────────────────────────────────────┤
│            │                                                │
│ Dashboard  │  Page Title                          [Actions] │
│ Sites      │  ─────────────────────────────────────────────│
│ Members    │                                                │
│ Content    │  Content Area                                  │
│   Posts    │  ┌──────────────────────────────────────────┐ │
│   Pages    │  │                                          │ │
│   Media    │  │  Tables, Forms, Editors                  │ │
│ Types      │  │                                          │ │
│ Fields     │  │                                          │ │
│ Forms      │  │                                          │ │
│ Workflows  │  └──────────────────────────────────────────┘ │
│ Theme      │                                                │
│ Settings   │                                                │
│            │                                                │
└────────────┴────────────────────────────────────────────────┘
```

### List Views

- Data tables with sorting, filtering, pagination
- Bulk actions (delete, export, status change)
- Saved filter views
- Column customization
- Export to CSV/Excel

### Detail Views

- Tabbed interface for complex entities
- Sidebar with metadata, actions, history
- Inline editing where appropriate
- Related entities section

### Form Views

- Grouped sections
- Inline validation
- Draft auto-save
- Media upload with preview
- Rich text editor (Tiptap)

## Field Builder

Admins can create custom fields without code:

### Field Types

| Type | Use Case |
|------|----------|
| Text | Single-line text |
| Textarea | Multi-line text |
| Rich Text | Formatted content |
| Number | Numeric values |
| Currency | Money amounts |
| Date | Date picker |
| DateTime | Date + time |
| Boolean | Yes/no toggle |
| Select | Dropdown options |
| Multi-select | Multiple options |
| Radio | Single choice |
| Checkbox | Multiple choice |
| File | Document upload |
| Image | Image upload |
| Video | Video URL/upload |
| Location | Address with map |
| User | User reference |
| Post | Content reference |
| URL | Link field |
| Email | Email with validation |
| Phone | Phone with validation |

### Field Configuration

```
Field: "Job Salary"
├── Type: Currency
├── Required: No
├── Default: null
├── Validation:
│   ├── Min: 0
│   └── Max: 10,000,000
├── Display:
│   ├── Label: "Salary Range"
│   ├── Placeholder: "e.g., 50,000"
│   └── Help: "Annual salary in USD"
├── Visibility:
│   ├── Admin: Always
│   ├── Member: Always
│   └── Public: If filled
└── Searchable: Yes
```

## Workflow Builder

Visual workflow configuration:

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  Submitted  │────▶│  In Review  │────▶│  Approved   │
└─────────────┘     └──────┬──────┘     └─────────────┘
                           │
                           ▼
                    ┌─────────────┐
                    │  Rejected   │
                    └─────────────┘

Each state has:
- Assignee rules
- SLA settings
- Notification triggers
- Available transitions
```

## Theme Customizer

Bounded theme tokens only (no arbitrary CSS):

| Token | Options |
|-------|---------|
| Primary color | Predefined palette |
| Secondary color | Predefined palette |
| Font family | Approved font list |
| Border radius | Small / Medium / Large |
| Density | Compact / Comfortable |
| Logo | Image upload |
| Favicon | Image upload |

## Permission Model

### Permission Keys

```
network.manage
network.settings.edit
site.create
site.manage
site.delete
member.view
member.invite
member.remove
content.create
content.edit
content.delete
content.publish
form.create
form.view_submissions
workflow.manage
theme.edit
reports.view
billing.manage
```

### Role Examples

| Role | Level | Permissions |
|------|-------|-------------|
| Platform Owner | Platform | All |
| Platform Support | Platform | View networks, view users |
| Network Owner | Network | All network permissions |
| Network Admin | Network | Most except billing |
| Site Manager | Site | Content, members, moderation |
| Editor | Site | Content create/edit |
| Moderator | Site | Moderation only |

## Audit Trail

All admin actions are logged:

```
{
  "timestamp": "2026-08-04T12:00:00Z",
  "actor": "user-123",
  "action": "field.update",
  "target": "field-456",
  "level": "network",
  "network_id": "net-789",
  "changes": {
    "label": { "old": "Salary", "new": "Compensation" }
  }
}
