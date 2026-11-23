# BD GeoIntel: Reusable Architecture and DFD Redesign Brief

> **Purpose:** This is a self-contained, editable handoff for ChatGPT, Claude, or another assistant to review and redesign the proposed BD GeoIntel architecture, relational schema, and three-tier data-flow diagrams (DFDs).
>
> **Status:** Current-state details below are documented facts. The target architecture, database schema, and sharing workflows are proposals only. Do not describe proposed capabilities as already implemented.

## Reusable instructions for an AI assistant

Copy this document into the assistant's context, then give it a specific task. For example:

> Review `GEOINTEL_REDESIGN_BRIEF.md` and redesign the proposed three-tier architecture, relational schema, and DFDs for **[describe the requested change]**. Preserve all verified current-state facts, mark assumptions and decisions that need stakeholder input, and keep the context, Level 1, Level 2, and schema consistent. Return updated Mermaid diagrams and concise explanations. Do not claim that proposed services or database tables are implemented. Do not modify application code unless explicitly asked.

When editing this brief:

1. Keep **Current verified system** separate from **Proposed target design**.
2. Update the context, Level 1, and Level 2 DFDs together whenever a flow or process changes.
3. Keep process numbering consistent. Level 2 must expand one Level 1 process and preserve that process's external inputs and outputs.
4. Label every data-flow arrow. Route all external-entity and data-store access through a process.
5. Keep schema table names, PKs, FKs, and relationships consistent with the ERD and DFD data stores.
6. Clearly mark new assumptions and unresolved decisions; do not silently select vendors or policies.
7. Prefer Mermaid diagrams and Markdown tables so the document remains portable and easy to edit.
8. Add a dated entry to the change log at the end.

## Project summary

BD GeoIntel is a Bangladesh district-intelligence web application. Its existing user-facing functions include an interactive district map, district profiles, comparisons, a local keyword-based chat panel, a local data editor, a separate district/upazila boundary map, and opt-in personal GPS tracking.

The proposed development direction considered in this brief is authenticated, multi-person location sharing using groups and invitations, with a backend and relational database. It extends the existing project; it is not part of the verified current implementation.

## Current verified system (as-is)

Verified against `docs/ARCHITECTURE.md`:

- The application is a browser-only React 18/Vite app. There is no application API, authentication service, or database.
- The dashboard uses ten bundled sample district records in `src/data/districtsData.js`. District edits exist in temporary React state and are lost on reload.
- The separate District Map uses 64 bundled district polygon/multipolygon features. Upazila geometry is loaded from bundled static files.
- Personal location tracking starts only after user action. GPS coordinates/status are held in React state and are not uploaded or persisted by the application.
- Map display preferences are stored in browser `localStorage`.
- Raster map tiles are requested from external providers.
- The current district sample records and boundary geometry are separate datasets; the application does not implement a join between their identifiers.
- Live group sharing, invitation workflows, persistent user accounts, and server-side location storage do not currently exist.

## Proposed target architecture (to be reviewed)

Use a conventional three-tier architecture:

1. **Presentation tier:** React browser client for maps, profiles, group controls, consent, and status/error feedback.
2. **Application tier:** secured application services/API for group and invitation management, district-data retrieval, location authorization, and live update delivery.
3. **Data tier:** relational storage for accounts/principal references, groups, memberships, invitations, and each member's latest shared location; static assets for district and boundary files.

The browser obtains GPS coordinates only after the user opts in. The application service checks identity, active group membership, sharing consent, coordinate validity, and update freshness before storing or distributing a location. Recipients must be authorized members of the same active group.

These are architectural requirements, not technology decisions. Authentication provider, database engine, API framework, real-time transport, hosting, retention policy, and operational limits remain open.

## Proposed relational schema baseline

The schema is a logical starting point for the target sharing feature, not a database migration. Use implementation-appropriate types and syntax when a database product is chosen.

| Table | Columns, keys, and suggested constraints |
|---|---|
| **USER** | `user_id VARCHAR(128) PK NOT NULL` — opaque identifier from the future authentication system; avoid storing credentials in this table unless explicitly designed. |
| **SHARING_GROUP** | `group_id VARCHAR(64) PK NOT NULL`; `created_by_user_id VARCHAR(128) NOT NULL FK → USER(user_id)`; `group_name VARCHAR(100) NOT NULL`; `created_at TIMESTAMP NOT NULL`; `expires_at TIMESTAMP NOT NULL`; `status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended','expired'))`; `max_members INTEGER NOT NULL CHECK (max_members > 0)`; `CHECK (expires_at > created_at)`. |
| **GROUP_MEMBERSHIP** | `group_id VARCHAR(64) NOT NULL PK, FK → SHARING_GROUP(group_id)`; `user_id VARCHAR(128) NOT NULL PK, FK → USER(user_id)`; `display_name VARCHAR(80) NOT NULL`; `role VARCHAR(20) NOT NULL DEFAULT 'member' CHECK (role IN ('owner','member'))`; `membership_status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (membership_status IN ('active','left','removed'))`; `joined_at TIMESTAMP NOT NULL`; `last_seen_at TIMESTAMP NULL`; `sharing_enabled BOOLEAN NOT NULL DEFAULT FALSE`; composite PK: `(group_id, user_id)`. |
| **INVITATION** | `invitation_id VARCHAR(64) PK NOT NULL`; `group_id VARCHAR(64) NOT NULL FK → SHARING_GROUP(group_id)`; `created_by_user_id VARCHAR(128) NOT NULL FK → USER(user_id)`; `token_digest VARCHAR(256) NOT NULL UNIQUE`; `created_at TIMESTAMP NOT NULL`; `expires_at TIMESTAMP NOT NULL`; `revoked_at TIMESTAMP NULL`; `CHECK (expires_at > created_at)`. Store a digest, not a reusable plaintext invitation token. |
| **MEMBER_LATEST_LOCATION** | `group_id VARCHAR(64) NOT NULL`; `user_id VARCHAR(128) NOT NULL`; `latitude DECIMAL(9,6) NOT NULL CHECK (-90 <= latitude AND latitude <= 90)`; `longitude DECIMAL(9,6) NOT NULL CHECK (-180 <= longitude AND longitude <= 180)`; `accuracy_m DECIMAL(9,2) NULL CHECK (accuracy_m IS NULL OR accuracy_m >= 0)`; `device_recorded_at TIMESTAMP NOT NULL`; `server_received_at TIMESTAMP NOT NULL`; `client_sequence BIGINT NOT NULL CHECK (client_sequence >= 0)`; composite PK: `(group_id, user_id)`; composite FK `(group_id, user_id) → GROUP_MEMBERSHIP(group_id, user_id)`. This stores the latest position per membership, not location history. |

### Relationships

- `USER 1 — many SHARING_GROUP` through `SHARING_GROUP.created_by_user_id`.
- `USER many — many SHARING_GROUP` through `GROUP_MEMBERSHIP`.
- `SHARING_GROUP 1 — many INVITATION`; each invitation records its creator.
- `GROUP_MEMBERSHIP 1 — zero-or-one MEMBER_LATEST_LOCATION`.

The service must enforce group authorization and consent for every location read/write; the browser is not a security boundary. Define what happens when an owner leaves, groups expire, or a user is removed before implementing the schema. Enforce invitation creator membership and group capacity in the service or with additional database constraints/transactions as appropriate.

## Proposed DFDs

### DFD notation

- External entities are rectangles.
- Processes are circles/rounded nodes with numbered, action-based names.
- Data stores use the cylinder-like store notation.
- Arrows are directional and labeled with the data transferred.
- The Mermaid shapes approximate conventional DFD notation; retain the legend and consistent meanings if redrawing in another tool.

### A. Context diagram — Level 0

Treat the complete application as one process. Do not show internal tiers or data stores at this level.

```mermaid
flowchart LR
  Participant[External entity: Participant]
  GPS[External entity: Browser/device GPS]
  TileProvider[External entity: Map tile provider]
  System((0. BD GeoIntel system))

  Participant -->|Sign-in/session, district searches, group actions, sharing consent| System
  System -->|Maps, district information, group status, live positions, errors| Participant
  GPS -->|Coordinates, accuracy, device timestamp, or location error| System
  System -->|Basemap tile request| TileProvider
  TileProvider -->|Map tiles and attribution| System
```

### B. Level 1 DFD — major processes and tiers

The process groups indicate which tier owns the work. The group boundaries are explanatory; they are not data-flow processes.

```mermaid
flowchart LR
  Participant[External entity: Participant]
  GPS[External entity: Browser/device GPS]
  TileProvider[External entity: Map tile provider]

  subgraph Presentation["Presentation tier"]
    P1((1.0 Present GeoIntel interface))
  end

  subgraph Application["Application tier"]
    P2((2.0 Authenticate and manage groups))
    P3((3.0 Authorize and share locations))
    P4((4.0 Retrieve district and boundary data))
  end

  subgraph Data["Data tier"]
    D1[(D1. Relational account, group, invitation, and latest-location data)]
    D2[(D2. Static district records and boundary files)]
  end

  Participant -->|Sign-in/session, searches, group actions, consent| P1
  P1 -->|Sign-in and session request| P2
  P2 -->|Account, membership, invitation reads/writes| D1
  D1 -->|Account, membership, invitation records| P2
  P2 -->|Session result, group and invitation status| P1

  Participant -->|Start/stop sharing and group map request| P1
  GPS -->|Coordinates, accuracy, device timestamp, or error| P1
  P1 -->|Location update or authorized group-position request| P3
  P3 -->|Membership/consent checks and permitted location writes/reads| D1
  D1 -->|Membership state and latest locations| P3
  P3 -->|Authorized live positions, sharing status, or denial| P1

  Participant -->|District search, map filters, boundary selection| P1
  P1 -->|District/boundary data request| P4
  P4 -->|District record and boundary lookup| D2
  D2 -->|District information and boundary geometry| P4
  P4 -->|District results and boundary geometry| P1

  P1 -->|Basemap tile request| TileProvider
  TileProvider -->|Map tiles and attribution| P1
  P1 -->|Maps, results, group status, errors| Participant
```

### C. Level 2 DFD — expand process 3.0

This diagram expands **3.0 Authorize and share locations**. Its external input and output correspond to the Level 1 process: location update/group-position requests and GPS data enter; authorized updates or denials return to the presentation tier. The data store exchanges are detailed below.

```mermaid
flowchart LR
  P1((1.0 Present GeoIntel interface))
  Check((3.1 Check identity, membership, and consent))
  Validate((3.2 Validate location and freshness))
  Save((3.3 Save latest permitted location))
  Read((3.4 Read authorized group positions))
  Deliver((3.5 Deliver live positions and status))
  D1[(D1. Relational account, group, membership, and latest-location data)]

  P1 -->|Identity/session, group request, consent, and location update| Check
  Check -->|Identity, active membership, and consent lookup| D1
  D1 -->|Identity/session and membership/consent state| Check
  Check -->|Authorized location update| Validate
  Check -->|Unauthorized request and denial reason| P1

  Validate -->|Valid, current coordinates and update sequence| Save
  Validate -->|Invalid or stale update and validation result| P1
  Save -->|Latest location write for group membership| D1
  D1 -->|Write result| Save
  Save -->|Position request for an authorized group view| Read

  Read -->|Active group membership and latest-position query| D1
  D1 -->|Positions for authorized active group members| Read
  Read -->|Authorized positions and sharing status| Deliver
  Deliver -->|Live group positions and status| P1
```

## Open decisions before implementation

Resolve these with the project group; do not infer answers from this brief:

1. Which authentication provider and user identity fields are required?
2. Which database and real-time transport will be used?
3. Can a user belong to multiple groups, and what are the owner/admin permissions?
4. What is the group capacity, invitation expiry, and group expiry policy?
5. What location update frequency, accuracy threshold, and stale-update policy are acceptable?
6. How long are locations retained, and what deletion behavior applies when sharing stops, a member leaves, or a group expires?
7. Should district information become database-managed, or remain bundled/static?
8. Is an administrator role and secured district-data editor in scope?
9. What deployment, cost, privacy, and consent requirements apply?

## Validation checklist for future revisions

- [ ] Current-state facts remain distinct from proposed features.
- [ ] Context diagram represents the whole system as one process and contains no internal stores.
- [ ] Level 1 processes are numbered and show data stores and tier ownership.
- [ ] Level 2 expands exactly one Level 1 process and balances its inputs/outputs.
- [ ] Every flow is directional and labeled; there are no direct entity-to-store flows.
- [ ] Each process has meaningful inputs and outputs.
- [ ] Schema PKs/FKs match all shown data relationships.
- [ ] Location access is membership- and consent-scoped.
- [ ] Open design decisions are visible rather than silently assumed.
- [ ] Mermaid diagrams render in the intended Markdown viewer.

## Change log

| Date | Change |
|---|---|
| 2026-11-17 | Created reusable, self-contained architecture/schema/DFD redesign brief from the documented project architecture and proposed group-location-sharing direction. |
