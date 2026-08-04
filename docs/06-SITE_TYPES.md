# Site Types

## Overview

Each network can create multiple sites. The **Member Area** is the mandatory root site. Additional sites extend the network's capabilities.

## Site Type Catalog

### 1. Member Area (Root Site) - Required

**Purpose**: Professional networking hub (LinkedIn clone)

**Features**:
- Feed, profiles, connections
- Messaging, notifications
- Jobs, search
- Organization pages

**URL Pattern**: `member.networkname.com` or `networkname.com`

---

### 2. Jobs Site

**Purpose**: Dedicated job board

**Features**:
- Job listings with advanced filters
- Company profiles
- Application tracking
- Job alerts
- Resume builder (optional)
- Recruiter dashboard

**Admin Configurable**:
- Job categories
- Application form
- Approval workflow
- Featured listings

---

### 3. Events Site

**Purpose**: Event management and ticketing

**Features**:
- Event listings (upcoming, past, online)
- Event pages with details
- Registration/ticketing
- Attendee management
- Check-in (QR codes)
- Speaker profiles
- Schedule builder

**Admin Configurable**:
- Event types (conference, workshop, meetup)
- Registration form
- Ticket tiers
- Approval workflow

---

### 4. Courses Site (LMS)

**Purpose**: Online learning platform

**Features**:
- Course catalog
- Course pages (curriculum, instructor, reviews)
- Enrollment
- Lesson player (video, text, quiz)
- Progress tracking
- Certificates
- Discussion forums

**Admin Configurable**:
- Course structure
- Lesson types
- Quiz questions
- Certificate templates
- Completion rules

---

### 5. Directory Site

**Purpose**: Member or business directory

**Features**:
- Directory listings with filters
- Profile cards
- Search with facets
- Categories/tags
- Featured listings
- Contact forms

**Admin Configurable**:
- Directory fields
- Categories
- Listing approval
- Premium listings

---

### 6. Community Site (Forum)

**Purpose**: Discussion forums and communities

**Features**:
- Forum categories
- Topics and replies
- User reputation
- Moderation tools
- Pinned posts
- Polls

**Admin Configurable**:
- Categories
- Posting rules
- Moderation workflow
- Reputation rules

---

### 7. Content Site (Blog/News)

**Purpose**: Articles, blog posts, news

**Features**:
- Article listings
- Article pages
- Categories/tags
- Author profiles
- Comments
- Related articles
- Newsletter signup

**Admin Configurable**:
- Content types
- Editorial workflow
- Comment moderation
- SEO settings

---

### 8. Marketplace Site

**Purpose**: Buy/sell products or services

**Features**:
- Product listings
- Categories
- Search with filters
- Seller profiles
- Cart and checkout
- Order management
- Reviews

**Admin Configurable**:
- Product fields
- Payment methods
- Commission rules
- Listing approval

---

### 9. Landing/Marketing Site

**Purpose**: Public marketing pages

**Features**:
- Page builder
- Forms (contact, signup)
- Testimonials
- Pricing tables
- FAQ sections

**Admin Configurable**:
- Page structure
- Form fields
- SEO settings

---

## Site Configuration

### Common Settings (All Sites)

| Setting | Description |
|---------|-------------|
| Name | Site display name |
| Slug | URL identifier |
| Domain | Custom domain or subdomain |
| Theme | Color scheme, logo, fonts |
| Navigation | Menu structure |
| SEO | Meta tags, sitemap |
| Access | Public, members-only, invitation-only |
| Features | Enable/disable specific features |

### Feature Flags

Each site type has feature flags:

```json
{
  "site_type": "jobs",
  "features": {
    "applications": true,
    "job_alerts": true,
    "featured_listings": true,
    "company_pages": true,
    "resume_builder": false,
    "recruiter_dashboard": true
  }
}
```

## Site Creation Flow

```
Network Admin → Sites → Create Site
    │
    ├── 1. Select site type (template)
    │
    ├── 2. Configure basics (name, slug, domain)
    │
    ├── 3. Select features
    │
    ├── 4. Customize theme
    │
    ├── 5. Configure navigation
    │
    └── 6. Launch
```

## Multi-Site Example

```
Network: "Tech Professionals"
│
├── Member Area (member.techpros.com)
│   └── LinkedIn-style networking
│
├── Jobs (jobs.techpros.com)
│   └── Tech job board
│
├── Events (events.techpros.com)
│   └── Conferences, meetups
│
└── Courses (learn.techpros.com)
    └── Technical courses
```

## Data Isolation

- All sites share the same network data
- Content can be site-specific or shared
- Users access sites based on network membership
- Permissions can vary per site