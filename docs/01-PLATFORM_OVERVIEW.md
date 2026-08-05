---
type: Product Concept
title: AlumniCommons Platform Overview
description: Defines the platform hierarchy, tenancy model, member-area role, access model, and product principles.
tags: [alumnicommons, product, platform, tenancy]
status: draft
---

# AlumniCommons Platform Overview

## What is AlumniCommons?

AlumniCommons is a **multi-network platform** where each network operates multiple sites. Users are global to the platform but gain access to specific sites based on membership and permissions.

## Hierarchy

```
Platform (AlumniCommons)
├── Network A (e.g., "Tech Professionals")
│   ├── Member Area (root site - LinkedIn clone)
│   ├── Jobs Site
│   ├── Events Site
│   └── Community Site
├── Network B (e.g., "Design Guild")
│   ├── Member Area (root site - LinkedIn clone)
│   ├── Portfolio Site
│   └── Events Site
└── Network C ...
```

## Core Concepts

### Platform
- The entire AlumniCommons installation
- Manages all networks
- Global user accounts
- Platform-level admin

### Network
- A tenant/organization that subscribes to the platform
- Has its own branding, settings, and admin
- Contains multiple sites
- Security boundary (RLS isolation by `network_id`)

### Site
- A branded portal within a network
- Has its own domain/subdomain
- Has specific features enabled
- Has site-level admin

### User
- Global account on the platform
- Can belong to multiple networks
- Access to sites based on membership and permissions
- Profile data can vary per network

## The Member Area (Root Site)

Every network has a **root site called the Member Area** - a professional networking experience similar to LinkedIn:

- **Feed**: Posts, reactions, comments, sharing
- **Profiles**: User profiles with experience, education, skills
- **Connections**: Network building, invitations, follows
- **Messaging**: Direct and group chat
- **Jobs**: Job listings, applications, alerts
- **Notifications**: Activity and system notifications
- **Search**: People, jobs, posts, companies

All member area fields, sections, and features are configurable via the admin panel.

## User Access Model

```
User (global account)
├── Network A membership → Access to Network A sites
│   ├── Member Area (full access)
│   ├── Jobs Site (member access)
│   └── Events Site (limited access)
├── Network B membership → Access to Network B sites
│   └── Member Area (full access)
└── No membership → No access to Network C
```

- Users register once on the platform
- They request/accept invitations to join networks
- Network membership grants access to that network's sites
- Site-level permissions control what users can do on each site

## Admin Levels

| Level | Scope | Capabilities |
|-------|-------|--------------|
| **Platform Admin** | All networks | Manage networks, global settings, platform users, billing |
| **Network Admin** | One network | Manage sites, network users, network settings, site creation |
| **Site Admin** | One site | Manage content, fields, configs, members, moderation |

The admin system is WordPress-like: menu-based navigation, settings pages, customizers, and full CRUD for all entities.

## Key Principles

1. **One database, shared schema** - All networks in one PostgreSQL database
2. **Row-Level Security** - Network isolation via `network_id` + RLS
3. **Dynamic configuration** - Fields, forms, and features configured in admin
4. **No hardcoded features** - Events, jobs, courses are configured types, not separate tables
5. **Site-based theming** - Each site can have its own theme (bounded tokens only)
