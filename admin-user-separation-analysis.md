# BD GeoIntel — Admin vs User Separation of Concerns

## Requirements Analysis Report

> [!NOTE]
> This analysis is based on a full inspection of the codebase at `bd-geointel 2/bd-geointel/src/` and all project specification documents. It covers **implemented** features (✅), **partially implemented** features (🟡), and **planned/not-started** features (📋) from the requirements docs.

---

## 1. Stakeholder Identification

```mermaid
flowchart TD
    subgraph Roles["System Roles"]
        A["👤 Regular User (Viewer)"]
        B["🛡️ Admin"]
    end
    A --> U["View-only map exploration, search, compare, chat, location sharing"]
    B --> M["All User capabilities + Data management, system configuration, ingestion"]
```

| Role | Description |
|------|-------------|
| **User (Viewer)** | End-user exploring Bangladesh district data via maps, profiles, chat, comparisons, and location sharing. Read-only access to district data. |
| **Admin** | Privileged operator who manages district data, uploads knowledge documents, triggers indexing, manages data sources, and configures system settings. |

---

## 2. Implemented Functionalities — Separated by Role

### 2.1 User (Viewer) Functionalities ✅

| # | Functionality | Component(s) | Status | Notes |
|---|---|---|---|---|
| U-01 | **Prototype sign-in / guest access** | [PresentationPortal.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/PresentationPortal.jsx#L58-L199) | ✅ Implemented | Simulated login; no real auth. Users sign in with email/password or continue as guest |
| U-02 | **Presentation overview dashboard** | [PresentationPortal.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/PresentationPortal.jsx#L229-L447) | ✅ Implemented | Stat cards, population chart, workspace shortcuts, district directory table with search/filter |
| U-03 | **Interactive Leaflet map exploration** | [MapView.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/MapView.jsx) | ✅ Implemented | District markers, choropleth layers (standard, population, literacy, forest), click-to-select, hover highlight |
| U-04 | **District search** (English, Bangla, aliases) | [App.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/App.jsx#L60-L82) | ✅ Implemented | NFC-normalized, 150ms debounce, searches name/bnName/aliases/rivers/agriculture/attractions |
| U-05 | **Division filter** | [Navbar.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/Navbar.jsx#L75-L87) | ✅ Implemented | Dropdown to filter by any of the 8 divisions |
| U-06 | **District profile view** | [DistrictProfile.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/DistrictProfile.jsx) | ✅ Implemented | KPIs (population, area, literacy, upazilas), overview summary, chart vs national avg, attractions, rivers, agriculture |
| U-07 | **District comparison** | [ComparisonModal.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/ComparisonModal.jsx) | ✅ Implemented | Side-by-side table + bar chart, prevents duplicate district selection |
| U-08 | **Geo-Copilot AI chat** (prototype) | [AiChatPanel.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/AiChatPanel.jsx) | ✅ Implemented | Keyword-based intent matching over local data; suggested queries; map sync badges |
| U-09 | **Map layer switching** | [Navbar.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/Navbar.jsx#L157-L200) | ✅ Implemented | Standard, Population Density, Literacy Rate, Forest Coverage |
| U-10 | **64-district boundary map** | [DistrictMap.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/DistrictMap.jsx), [features/district-map/](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/features/district-map/) | ✅ Implemented | Full-screen view with 64 district polygons, division/district/search filters, multiple basemaps |
| U-11 | **Zilla Knowledge/Intelligence map** | [features/district-map/DistrictMap.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/features/district-map/DistrictMap.jsx) | ✅ Implemented | Metric selector, search, compare view, timeline, control panel, legend |
| U-12 | **Google Maps preview** | [GoogleMapView.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/GoogleMapView.jsx) | ✅ Implemented | Roadmap/satellite/terrain/hybrid basemaps; requires external API key configuration |
| U-13 | **Personal live GPS tracking** | [useGeolocationTracking.js](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/hooks/useGeolocationTracking.js), [LocationControls.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/LocationControls.jsx) | ✅ Implemented | Opt-in start/stop, accuracy circle, stale detection, recenter-on-me |
| U-14 | **Location sharing groups** (local prototype) | [LocationSharingPanel.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/LocationSharingPanel.jsx), [locationGroups.js](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/lib/locationGroups.js) | ✅ Implemented | Create/join group, invitation codes, opt-in sharing, participant list, stale detection, leave/end group, 5-member limit, localStorage sync |
| U-15 | **Map reset to Bangladesh view** | [MapView.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/MapView.jsx) | ✅ Implemented | Reset button returns to Bangladesh-wide bounds |
| U-16 | **Navigation between views** | [App.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/App.jsx#L129-L138) | ✅ Implemented | Presentation → Dashboard → District Map → Zilla Map → Google Map |
| U-17 | **Sign out** | [PresentationPortal.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/PresentationPortal.jsx#L564) | ✅ Implemented | Returns to login screen, clears session state |

---

### 2.2 Admin Functionalities ✅ (Currently Implemented)

| # | Functionality | Component(s) | Status | Notes |
|---|---|---|---|---|
| A-01 | **Local district data editor** | [AdminModal.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/AdminModal.jsx) | ✅ Implemented | Edit population & literacy rate per district; changes persist in browser session only |
| A-02 | **District selector in editor** | [AdminModal.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/AdminModal.jsx#L116-L132) | ✅ Implemented | Dropdown of all districts with division label |
| A-03 | **Knowledge text upload** (demo) | [AdminModal.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/AdminModal.jsx#L162-L179) | ✅ Implemented | Textarea for pasting text — **not stored, embedded, or indexed** |
| A-04 | **Simulate re-indexing** (demo) | [AdminModal.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/AdminModal.jsx#L181-L199) | ✅ Implemented | Spinner animation with fake 1.5s delay; **no real vector DB connected** |
| A-05 | **Save district changes** | [AdminModal.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/components/AdminModal.jsx#L217-L229), [App.jsx](file:///e:/Varsity/9th/Capstone/geointv3/bd-geointel%202/bd-geointel/src/App.jsx#L140-L147) | ✅ Implemented | Updates in-memory district state; reflected in map/profile/comparison immediately |

> [!WARNING]
> **Currently there is NO access control.** The admin modal is accessible to everyone via the "Data editor" button in the navbar. Any user can edit district data. The `isAuthenticated=true` bypass is essentially hardcoded in the presentation login.

---

## 3. Planned/Future Functionalities — Separated by Role

### 3.1 Planned User Functionalities 📋

| # | Functionality | Source Requirement | Priority |
|---|---|---|---|
| PU-01 | **Real authentication** (JWT, login/register) | P3.3, FR-05 | 🔴 Critical |
| PU-02 | **Satellite/hybrid/traffic map layers** (via real providers) | FR-02 | 🟡 Medium |
| PU-03 | **Backend-secured location sharing** (real-time, multi-device) | FR-03, FR-04, FR-05, FR-06 | 🔴 Critical |
| PU-04 | **Real AI chat via RAG pipeline** (LLM + pgvector) | P3.2, AIR-01–05 | 🟡 Medium |
| PU-05 | **64-district full attribute data** (all districts populated) | P2.2 | 🟡 Medium |
| PU-06 | **Shareable URL state** (`?district=&layer=`) | P4.3 | 🟢 Low |
| PU-07 | **Export report to PDF/CSV** | P4.3 | 🟢 Low |
| PU-08 | **Upazila drill-down** | P4.3 | 🟢 Low |
| PU-09 | **Offline cache via service worker** | P4.3 | 🟢 Low |
| PU-10 | **Flood/cyclone risk layer** | P4.3 | 🟡 Medium |
| PU-11 | **Time-series comparison** (census 2001/2011/2022) | P4.3 | 🟡 Medium |
| PU-12 | **District ranking by metric** | P4.3 | 🟢 Low |
| PU-13 | **Bangla (bn) localization** | P4.2 | 🟡 Medium |
| PU-14 | **Network reconnection / stale state recovery** (backend) | FR-06 | 🔴 Critical |

### 3.2 Planned Admin Functionalities 📋

| # | Functionality | Source Requirement | Priority |
|---|---|---|---|
| PA-01 | **Role-based access control** (viewer/admin roles) | P3.3 | 🔴 Critical |
| PA-02 | **Backend API for CRUD** (`POST /api/admin/districts/:id`) | P3.1 | 🔴 Critical |
| PA-03 | **Edit ANY metric with required source + year** | P3.3 | 🔴 Critical |
| PA-04 | **Document upload to RAG index** (text/PDF) | P3.3, `POST /api/admin/documents` | 🟡 Medium |
| PA-05 | **Real re-indexing job with status polling** | P3.3 | 🟡 Medium |
| PA-06 | **Audit log** (who, what, old value, new value, when) | P3.3 | 🔴 Critical |
| PA-07 | **Rate limiting on sensitive operations** | FR-05, NFR-01 | 🟡 Medium |
| PA-08 | **Data validation with Zod** (source, year required) | P2.1, P3.3 | 🔴 Critical |
| PA-09 | **Data source registry management** | D2, Sec 5.4-5.5 | 🟡 Medium |
| PA-10 | **Data acquisition pipeline trigger** | D4 | 🟢 Low |
| PA-11 | **User management** (create/disable accounts) | Implied by P3.3 | 🟡 Medium |
| PA-12 | **Location group moderation** (view/end any group) | Implied by FR-04 | 🟢 Low |
| PA-13 | **System configuration** (tile URLs, API keys, limits) | Sec 4.3, NFR-04 | 🟡 Medium |

---

## 4. Separation Architecture — Recommended Boundaries

```mermaid
flowchart LR
    subgraph Frontend
        direction TB
        subgraph UserPages["User Pages"]
            LP["Login/Register"]
            PP["Presentation Portal"]
            DE["District Explorer"]
            DM["District/Boundary Map"]
            ZM["Zilla Intelligence Map"]
            GM["Google Map View"]
            DP["District Profile"]
            CM["Comparison Modal"]
            AI["Geo-Copilot Chat"]
            LT["Location Tracking"]
            LS["Location Sharing"]
        end
        subgraph AdminPages["Admin Pages (Route-Protected)"]
            AD["Admin Dashboard"]
            ADE["District Data Editor"]
            ADU["Document Upload + Index"]
            ASR["Source Registry Manager"]
            AAL["Audit Log Viewer"]
            AUM["User Management"]
            ASC["System Configuration"]
        end
    end

    subgraph Backend["Backend API (Planned)"]
        AUTH["Auth Service (JWT)"]
        RBAC["Role Guard Middleware"]
        PUB["/api/districts (GET)"]
        CHAT["/api/chat (POST)"]
        ADM["/api/admin/* (POST/PUT/DELETE)"]
        AUDIT["Audit Logger"]
    end

    UserPages --> AUTH
    AdminPages --> AUTH
    AdminPages --> RBAC
    RBAC --> ADM
    ADM --> AUDIT
```

---

## 5. Detailed Responsibility Matrix

### 5.1 What ONLY Users Should Access

| Feature | Current State | Separation Action Needed |
|---------|--------------|------------------------|
| View maps (all types) | ✅ Open | ✅ No change — public read |
| Search/filter districts | ✅ Open | ✅ No change |
| View district profiles | ✅ Open | ✅ No change |
| Compare districts | ✅ Open | ✅ No change |
| Use Geo-Copilot chat | ✅ Open | ✅ No change |
| Personal GPS tracking | ✅ Open | ✅ No change |
| Join/create location groups | ✅ Open | 🟡 Needs auth to link identity |
| Sign in / sign out | ✅ Simulated | 🔴 Replace with real auth |

### 5.2 What ONLY Admins Should Access

| Feature | Current State | Separation Action Needed |
|---------|--------------|------------------------|
| Edit district data | ⚠️ Open to all users | 🔴 Must be behind admin role check |
| Upload knowledge documents | ⚠️ Open to all (demo) | 🔴 Must be behind admin role check |
| Trigger re-indexing | ⚠️ Open to all (demo) | 🔴 Must be behind admin role check |
| View/manage audit log | 📋 Not built | 🔴 Build with admin-only access |
| Manage users | 📋 Not built | 🔴 Build with admin-only access |
| Manage data sources | 📋 Not built | 🟡 Build with admin-only access |
| System configuration | 📋 Not built | 🟡 Build with admin-only access |
| End any location group | 📋 Not built | 🟢 Build with admin-only access |

### 5.3 Shared/Overlapping Features

| Feature | User Access | Admin Access |
|---------|------------|-------------|
| View district data | ✅ Read-only | ✅ Read + Write |
| AI Chat | ✅ Ask questions | ✅ Ask questions + manage knowledge base |
| Location groups | ✅ Create/join own groups | ✅ Create/join + moderate any group |
| View maps | ✅ All map views | ✅ All map views + configure tile providers |

---

## 6. Critical Gaps Identified

> [!CAUTION]
> These gaps must be addressed before any real admin/user separation is functional:

| # | Gap | Impact | Fix Required |
|---|-----|--------|-------------|
| G-01 | **No real authentication** — login is simulated | Anyone can access everything | Implement JWT auth with httpOnly cookies (P3.3) |
| G-02 | **No role system** — no viewer/admin distinction | Admin features exposed to all users | Add role field to user model; enforce with middleware |
| G-03 | **No backend API** — all data is client-side | Cannot enforce server-side authorization | Build API (Fastify/FastAPI) with PostgreSQL (P3.1) |
| G-04 | **Admin modal has no access control** | The "Data editor" button in navbar is visible to everyone | Conditionally render based on user role |
| G-05 | **Data edits are session-only** | Changes lost on page reload | Persist via backend CRUD API |
| G-06 | **Location sharing uses localStorage** | No cross-device sync, no authorization | Move to backend with auth-gated WebSocket/SSE |
| G-07 | **`isAuthenticated` hardcoded** | No real credential verification | Replace with proper auth flow |

---

## 7. Implementation Priority Roadmap

```mermaid
flowchart TD
    P1["Phase 1: Auth Foundation"] --> P2["Phase 2: Backend API"]
    P2 --> P3["Phase 3: Admin UI Separation"]
    P3 --> P4["Phase 4: Real Data Management"]
    P4 --> P5["Phase 5: Advanced Admin Features"]

    P1 --- P1D["• JWT auth with roles\n• Login/register pages\n• Route guards\n• Remove hardcoded isAuthenticated"]
    P2 --- P2D["• REST API (GET/POST districts)\n• PostgreSQL + PostGIS\n• Role-based middleware\n• Zod validation"]
    P3 --- P3D["• Separate admin routes/views\n• Conditional navbar controls\n• Admin dashboard page\n• Hide 'Data editor' from viewers"]
    P4 --- P4D["• Real district CRUD\n• Source+year required\n• Document upload + RAG\n• Audit logging"]
    P5 --- P5D["• User management\n• Data source pipeline\n• System configuration\n• Location group moderation"]
```

| Phase | Scope | Estimated Effort | Dependencies |
|-------|-------|-----------------|-------------|
| **Phase 1** | Auth (JWT, roles, login, route guard) | 🟡 Medium | None |
| **Phase 2** | Backend API + database | 🔴 High | Phase 1 |
| **Phase 3** | Admin UI separation | 🟡 Medium | Phase 1-2 |
| **Phase 4** | Real data management + audit | 🟡 Medium | Phase 2-3 |
| **Phase 5** | Advanced admin features | 🟢 Low | Phase 3-4 |

---

## 8. Summary of Current vs Target State

| Aspect | Current State | Target State |
|--------|--------------|-------------|
| **Authentication** | Simulated login (any email/password) | JWT with httpOnly cookies, real credential verification |
| **Authorization** | None — everyone sees everything | Role-based: `viewer` and `admin` roles enforced server-side |
| **Admin data editing** | Client-side, session-only, no source tracking | Server-side CRUD with required source, year, audit trail |
| **Admin UI** | Single modal accessible from navbar | Dedicated admin dashboard with sub-pages, hidden from viewers |
| **Data persistence** | In-memory React state | PostgreSQL + PostGIS with migrations |
| **Location sharing** | localStorage, single-browser | Backend WebSocket with auth-gated group membership |
| **AI chat** | Keyword matching on bundled data | RAG pipeline: embed → pgvector → LLM with citations |

> [!IMPORTANT]
> The single most impactful first step is **implementing real authentication with role-based access control** (Phase 1). Without it, no separation of admin and user concerns is enforceable — it's purely cosmetic.
