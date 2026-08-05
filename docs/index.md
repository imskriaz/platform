---
okf_version: "0.2"
---

# AlumniCommons Knowledge Bundle

Open Knowledge Format v0.2 bundle for the AlumniCommons product, architecture, implementation, operations, audits, and delivery plan. It follows the [official OKF v0.2 specification](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md).

# Product Knowledge

* [Platform Overview](01-PLATFORM_OVERVIEW.md) - Platform hierarchy, tenancy model, member-area role, access model, and principles.
* [Admin System](04-ADMIN_SYSTEM.md) - Platform, network, and site administration with WordPress Admin-class workflow parity.
* [Member Area](05-MEMBER_AREA.md) - LinkedIn-class professional-networking experience for each network.
* [Product Parity and Critical Flows](06-PRODUCT_PARITY_AND_FLOWS.md) - Canonical capability baseline and end-to-end flow contract.

# Architecture & Engineering

* [Technical Architecture](02-ARCHITECTURE.md) - Modular-monolith architecture, tenant flow, events, caching, realtime, storage, search, and security.
* [Data Model](03-DATA_MODEL.md) - Relational domains, dynamic-content model, indexing strategy, and projections.
* [Technology Stack](07-TECH_STACK.md) - Approved backend, database, web, mobile, security, testing, and delivery technologies.
* [Repository Structure](08-REPOSITORY.md) - Monorepo layout, dependency direction, generated artifacts, scripts, and current state.
* [Target DBML](db.dbml) - Machine-readable target relational model referenced by the data-model concept.

# Delivery & Operations

* [Implementation Roadmap](09-ROADMAP.md) - Original phased delivery outline retained for traceability.
* [Deployment and Operations](10-OPERATIONS.md) - Production topology, releases, backups, observability, recovery, and scaling.
* [Project Completion Plan](13-PROJECT_COMPLETION_PLAN.md) - Canonical objectives, key results, dependencies, release gates, and definition of done.

# Audits

* [UI and UX Audit](11-UI_UX_AUDIT.md) - Current interface gaps across product, accessibility, responsive behavior, and design systems.
* [Full Code, Database, and Delivery Audit](12-FULL_CODE_AUDIT.md) - Prioritized backend, database, security, frontend, infrastructure, and delivery findings.

# Bundle History

* [Knowledge Bundle Log](log.md) - Date-grouped changes to this OKF bundle.
