# Architecture

## Current System

The application is a browser-only React 18/Vite district intelligence dashboard. `src/main.jsx` mounts `src/App.jsx`, which renders the dashboard and offers the full-screen `DistrictMap` as a separate view. Dashboard data and edits are held in browser memory; map display preferences are stored in browser `localStorage`. There is no application API, database, or authentication service.

```mermaid
flowchart LR
  User[User] --> App[React dashboard]
  App --> Dashboard[District map, profiles, comparison, editor]
  App --> Chat[Local keyword matcher]
  App --> BoundaryMap[Separate district and upazila map]
  App --> GPS[Browser geolocation API]
  GPS --> App
  App --> Runtime[(React in-memory state)]
  App --> Preferences[(Browser localStorage: map preferences)]
  BoundaryMap --> BoundaryFiles[(Bundled GeoJSON and upazila files)]
  App --> Tiles[External raster tile providers]
  Tiles --> App
```

## Data and Interaction Flow

- The main dashboard retains its profile, comparison, local chat, and editor features using the sample records from `src/data/districtsData.js`.
- Personal live-location tracking uses the browser geolocation API after the user starts tracking. Coordinates, accuracy, timestamp, and status are kept in React state and shown on the dashboard map; the app does not upload or persist them.
- District edits are temporary React state and are discarded on reload. Map preferences, such as the selected boundary display, use browser `localStorage`.
- The full-screen District Map imports all 64 district polygon and multipolygon features from `src/data/bangladeshDistrictBoundaries.json`.
- Division, district, and name filters run against those features in browser memory.
- District selection fits the map to the selected polygon; the map can reset to the Bangladesh extent.
- Basemaps are Open Street, ESRI imagery, ESRI topographic, or no raster layer. Tile attribution is supplied to Leaflet.
- District geometry source status and limitations are recorded in `src/data/sources.json`.

## Main Modules

| Path | Responsibility |
|---|---|
| `src/App.jsx` | Dashboard state, view switching, and component composition. |
| `src/components/MapView.jsx` | Existing district-center dashboard map with local sample metrics and location controls. |
| `src/components/DistrictMap.jsx` | District polygon rendering, filters, basemap selection, labels, and map navigation. |
| `src/hooks/useGeolocationTracking.js` and `src/lib/geolocationTracker.js` | Opt-in browser GPS tracking, status, throttling, and cleanup. |
| `src/lib/districtMap.js` | Boundary filtering, district display names, division colors, and basemap definitions. |
| `src/lib/mapUtils.js` | Bangladesh extent and shared map helpers. |
| `src/data/districtsData.js` | Ten existing district records for dashboard profiles, comparisons, and chat. |
| `src/data/bangladeshDistrictBoundaries.json` | 64 district boundary features published by the referenced DRIP MapViewer. |
| `src/data/sources.json` | Source status, attribution, limitations, and verification evidence. |
| `scripts/validate-source-registry.mjs` | Registry structure and verification-claim validation. |

## Confirmed Constraints

- The district boundary source does not state a license, publication date, or update schedule; geometry is not independently surveyed or verified by this application.
- Raster basemaps are external services. OSM attribution is rendered by Leaflet; its public raster service is best-effort, has no SLA, and prohibits bulk/offline prefetching.
- District labels use the source-provided center coordinates. The separate District Map does not include upazila, roads, markets, railway, rivers, or disaster-risk overlays.
- No production deployment configuration or backend was found in the inspected project package.

## System diagrams

### Diagram scope and verification

The **as-is** diagrams below were checked against this project copy's React entry point, district records, map components, geolocation hook, and boundary data. The bundled dashboard contains 10 district records; each record has an embedded `stats` array, while the boundary GeoJSON contains 64 polygon or multipolygon features. These are file- and browser-state structures, not an existing relational database. In particular, the dashboard district IDs and boundary feature codes are not joined by the current application, so the diagrams keep those datasets separate.

The **target** diagrams are a vendor-neutral logical design for the live multi-person sharing requirements. They are not implemented in this project. Authentication provider, database product, real-time transport, group retention policy, and operational limits must be selected and verified before implementation. The relational tables below describe a proposed logical schema, not a migration or a claim about a deployed database.

### As-is ER diagram

This ER view is a normalized interpretation of the bundled records. The actual JavaScript data remains nested; no relational tables are created at runtime. Personal GPS readings are transient and therefore are not represented as a persisted entity.

```mermaid
erDiagram
  DIVISION ||--o{ DISTRICT : contains
  DISTRICT ||--o{ DISTRICT_ALIAS : has
  DISTRICT ||--o{ DISTRICT_TOPIC : describes
  DISTRICT ||--o{ DISTRICT_STAT : reports

  DIVISION {
    string division_name PK
  }
  DISTRICT {
    string district_id PK
    string division_name FK
    string name
    string bn_name
    float latitude
    float longitude
    float area_km2
    integer population
    float density_km2
    float literacy_rate
    integer upazilas_count
    string ai_summary
    string history
    string source_label
  }
  DISTRICT_ALIAS {
    string district_id PK, FK
    string alias PK
  }
  DISTRICT_TOPIC {
    string district_id PK, FK
    string category PK
    string topic PK
  }
  DISTRICT_STAT {
    string district_id PK, FK
    string stat_name PK
    float value
    float national_average
  }
```

District topics represent the current `majorRivers`, `famousFor`, `touristSpots`, and `agriculture` arrays. `DISTRICT_BOUNDARY` is intentionally not linked to `DISTRICT`: the current map loads a separate GeoJSON collection keyed by boundary properties such as `dist_code`, and no explicit join is implemented.

### As-is relational schema diagram

The tables are a proposed relational projection of the current bundled data only; the application currently reads/writes JavaScript objects and GeoJSON files.

```mermaid
flowchart LR
  DIVISION["DIVISION<br/>PK division_name"]
  DISTRICT["DISTRICT<br/>PK district_id<br/>FK division_name<br/>name, bn_name, latitude, longitude<br/>area_km2, population, density_km2<br/>literacy_rate, upazilas_count<br/>ai_summary, history, source_label"]
  ALIAS["DISTRICT_ALIAS<br/>PK/FK district_id<br/>PK alias"]
  TOPIC["DISTRICT_TOPIC<br/>PK/FK district_id<br/>PK category, topic"]
  STAT["DISTRICT_STAT<br/>PK/FK district_id<br/>PK stat_name<br/>value, national_average"]
  BOUNDARY["BOUNDARY_FEATURE (separate GeoJSON)<br/>PK dist_code<br/>div_code, div_name, dist_name<br/>center latitude/longitude, geometry"]

  DIVISION -->|division_name| DISTRICT
  DISTRICT -->|district_id| ALIAS
  DISTRICT -->|district_id| TOPIC
  DISTRICT -->|district_id| STAT
```

`BOUNDARY_FEATURE` is shown separately because the current code does not establish a foreign-key relationship between boundary features and the dashboard's sample district rows. The current model has no account, group, invitation, shared-location, or location-history tables.

### As-is data-flow diagram

```mermaid
flowchart LR
  User[External entity: user]
  Device[External entity: browser/device GPS]
  Tiles[External entity: raster tile providers]
  StaticHost[Static asset host]
  App((Process: React GeoIntel app))
  Dashboard((Process: dashboard and local chat))
  Tracker((Process: opt-in personal GPS tracker))
  DistrictMap((Process: boundary map and filters))
  DistrictFiles[(Data store: bundled district JS module)]
  BoundaryFiles[(Data store: district GeoJSON and upazila files)]
  Runtime[(Data store: volatile React state)]
  Preferences[(Data store: browser localStorage preferences)]

  User -->|search, filters, selection, edits| App
  App --> Dashboard
  App --> Tracker
  App --> DistrictMap
  Dashboard -->|read sample records| DistrictFiles
  DistrictFiles --> Dashboard
  Dashboard -->|temporary edits, selection, results| Runtime
  Runtime --> Dashboard
  Tracker -->|watch request after explicit start| Device
  Device -->|coordinates, accuracy, timestamp or error| Tracker
  Tracker -->|position and status| Runtime
  DistrictMap -->|request bundled geometry| StaticHost
  BoundaryFiles -->|static file response| StaticHost
  StaticHost -->|geometry response| DistrictMap
  DistrictMap -->|read/write map preferences| Preferences
  DistrictMap -->|tile requests| Tiles
  Tiles -->|map tiles and attribution| DistrictMap
  App -->|profiles, maps, results and status| User
```

There is no location-sharing server or group flow in the current implementation. GPS readings are not sent to the static asset host, tile providers, or another participant by this application.

### Proposed target ER diagram: multi-person sharing

```mermaid
erDiagram
  USER ||--o{ SHARING_GROUP : creates
  SHARING_GROUP ||--o{ GROUP_MEMBERSHIP : contains
  USER ||--o{ GROUP_MEMBERSHIP : joins
  SHARING_GROUP ||--o{ INVITATION : issues
  USER ||--o{ INVITATION : creates
  GROUP_MEMBERSHIP ||--o| MEMBER_LATEST_LOCATION : publishes

  USER {
    string user_id PK
  }
  SHARING_GROUP {
    string group_id PK
    string created_by_user_id FK
    string group_name
    datetime created_at
    datetime expires_at
    string status
    integer max_members
  }
  GROUP_MEMBERSHIP {
    string group_id PK, FK
    string user_id PK, FK
    string display_name
    string role
    string membership_status
    datetime joined_at
    datetime last_seen_at
    boolean sharing_enabled
  }
  INVITATION {
    string invitation_id PK
    string group_id FK
    string created_by_user_id FK
    string token_digest
    datetime created_at
    datetime expires_at
    datetime revoked_at
  }
  MEMBER_LATEST_LOCATION {
    string group_id PK, FK
    string user_id PK, FK
    float latitude
    float longitude
    float accuracy_m
    datetime device_recorded_at
    datetime server_received_at
    integer client_sequence
  }
```

`USER.user_id` is an opaque authenticated principal ID; the identity provider and user profile fields are intentionally unspecified. Membership is group-scoped, so display names and sharing consent belong to `GROUP_MEMBERSHIP`. `MEMBER_LATEST_LOCATION` stores one current position per membership in this logical model, not a location-history trail. The order/version fields support rejection of stale or duplicate updates; the exact ordering mechanism must be selected during implementation. Group and invitation expiry/revocation are requirements; policy for retaining or deleting expired-group data still needs an explicit decision.

### Proposed target relational schema diagram

```mermaid
flowchart LR
  USER["USER<br/>PK user_id (authenticated principal)"]
  GROUP["SHARING_GROUP<br/>PK group_id<br/>FK created_by_user_id -> USER<br/>group_name, created_at, expires_at, status<br/>max_members"]
  MEMBER["GROUP_MEMBERSHIP<br/>PK/FK group_id -> SHARING_GROUP<br/>PK/FK user_id -> USER<br/>display_name, role, membership_status<br/>joined_at, last_seen_at, sharing_enabled"]
  INVITE["INVITATION<br/>PK invitation_id<br/>FK group_id -> SHARING_GROUP<br/>FK created_by_user_id -> USER<br/>token_digest, created_at, expires_at, revoked_at"]
  LOCATION["MEMBER_LATEST_LOCATION<br/>PK/FK (group_id, user_id) -> GROUP_MEMBERSHIP<br/>latitude, longitude, accuracy_m<br/>device_recorded_at, server_received_at<br/>client_sequence"]

  USER -->|creator| GROUP
  GROUP -->|group_id| MEMBER
  USER -->|user_id| MEMBER
  GROUP -->|group_id| INVITE
  USER -->|inviter| INVITE
  MEMBER -->|membership key| LOCATION
```

The schema is a logical starting point, not a provider-specific DDL. Backend authorization must enforce active membership and `sharing_enabled` for every location read/write; the browser is not an authorization boundary. Invitation tokens should be generated securely and stored as digests rather than reusable plaintext values.

### Proposed target data-flow diagrams

**Context (Level 0):**

```mermaid
flowchart LR
  Participants[External entity: group participants]
  GPS[External entity: browser/device GPS]
  Tiles[External entity: map tile provider]
  App((Process: BD GeoIntel client))
  Backend((Process: authenticated group and location service))
  DB[(Data store: relational group and latest-location data)]
  Realtime((Process: authorized real-time fan-out))

  Participants -->|create/join/leave, opt in/out, map actions| App
  App -->|authentication and group/location requests| Backend
  Backend -->|validated reads/writes| DB
  DB -->|authorized group state| Backend
  Backend -->|membership-scoped updates| Realtime
  Realtime -->|live group positions/status| App
  GPS -->|current coordinates only after explicit tracking| App
  App -->|map tile requests| Tiles
  Tiles -->|basemap tiles| App
  App -->|maps, participant status, errors| Participants
```

**Detailed flow (Level 1):**

```mermaid
flowchart LR
  User[External entity: participant]
  GPS[External entity: device GPS]
  Client((1. GeoIntel browser client))
  Auth((2. Authenticate principal))
  Group((3. Validate group and invitation actions))
  Location((4. Validate and authorize location update/read))
  Store[(D1. Relational group and latest-location store)]
  Stream((5. Publish to authorized group subscribers))
  OtherClient((6. Other authorized participant clients))

  User -->|login/session, create or join group| Client
  Client -->|identity/session validation| Auth
  Auth -->|authenticated principal| Group
  Client -->|group create/join/leave, invite use| Group
  Group -->|group and membership changes| Store
  Store -->|group membership and invitation state| Group
  User -->|explicitly start/stop sharing| Client
  GPS -->|coordinates and device timestamp| Client
  Client -->|location only while sharing is enabled| Location
  Location -->|check active membership, consent, bounds, ordering| Store
  Store -->|current position for active members| Location
  Location -->|authorized update event| Stream
  Stream -->|positions/status for the same authorized group| OtherClient
  OtherClient -->|map and participant status| User
  User -->|leave group or creator ends group| Client
  Client -->|lifecycle request| Group
```

The target keeps map-layer selection independent of GPS tracking and group synchronization. No authentication vendor, database engine, real-time technology, retention duration, or production deployment is selected by these diagrams; those choices require verification and approval before implementation.