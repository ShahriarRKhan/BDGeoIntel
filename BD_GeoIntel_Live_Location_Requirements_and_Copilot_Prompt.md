# BD GeoIntel: Live Location and Multi-Person Location Sharing

## 1. Objective

Extend the existing **BD GeoIntel** GIS web application with two connected capabilities:

1. **Personal live location:** users can view their current GPS position and switch between supported map visualization modes.
2. **Multi-person live location sharing:** authorized members of a temporary group can see one another's shared live positions on the same map.

### Example scenario

Five friends visit Dhaka and join a location-sharing group. Each participant sees their own position and the other four participants' latest shared positions on the same map. Markers update as participants move, without reloading the page.

Map visualization and live location sharing are separate capabilities. Changing the map layer must not interrupt GPS tracking or group synchronization.

---

## 2. Project Context

Known initial project context:

- React 18, Vite, JavaScript
- Tailwind CSS 3
- Leaflet and React-Leaflet 4
- GeoJSON, EPSG:4326
- Recharts and lucide-react
- Existing district data: `src/data/districtsData.js`
- Existing interactive Bangladesh district-information map

These details are initial context, not proof of the current repository state. **Copilot must inspect the actual repository before making changes.**

---

## 3. Functional Requirements

### FR-01 — Personal live location

- Request browser/device location permission only after an explicit user action.
- Display the user's current position using a distinctive marker.
- Update the marker as the user moves.
- Show location accuracy, last-updated time, and tracking status.
- Provide **Start Tracking**, **Stop Tracking**, and **Recenter on Me** controls.
- Handle denied permission, unavailable GPS, timeouts, unsupported APIs, and stale readings.
- Clear geolocation watchers when tracking stops or the relevant component unmounts.
- Avoid duplicate watchers and unnecessary re-renders.
- Preserve existing district-map behavior.

### FR-02 — Map visualization modes

Support the following where a legitimate provider and data source are available:

- Standard street/road map
- Satellite imagery
- Hybrid satellite imagery with labels
- Optional traffic overlay

Requirements:

- Switch modes without losing live-location or participant markers.
- Preserve map center and zoom during layer changes.
- Provide required attribution and follow provider usage terms.
- Keep tile URLs and public configuration configurable.
- Verify whether the provider permits the intended use.
- Clearly show unavailable layers.
- Never fabricate traffic conditions or label simulated data as live.

**Note:** Free map tiles do not automatically include satellite imagery or real-time traffic. Provider access, quotas, licensing, and attribution requirements must be checked.

### FR-03 — Multi-person live location sharing

- Allow an authorized user to create a temporary location-sharing group.
- Provide a shareable invitation link or sufficiently unpredictable invitation code.
- Allow invitees to join through a validated invitation.
- Each authorized participant sees their own position and the latest shared position of every other authorized active member.
- In a five-person group, each participant should see up to four other participants.
- Use distinct markers and participant names or initials.
- Display a participant list with location and connection status.
- Update markers in near real time without reloading the page.
- Do not publish locations unless the participant has explicitly enabled sharing.

### FR-04 — Group lifecycle

- Create a group.
- Join a group using a valid invitation.
- Leave a group at any time.
- Allow the group creator to end the group.
- Support invitation expiration and revocation.
- Enforce configurable group membership limits.
- Prevent revoked or expired invitations from being reused.
- Define group and location retention/deletion behavior.

### FR-05 — Privacy and authorization

- Location sharing is opt-in and visibly indicated.
- Participants can stop sharing or leave at any time.
- Only authorized group members may read that group's shared locations.
- Enforce authorization on the backend, not only in the frontend.
- Do not expose precise locations through public endpoints.
- Avoid unnecessary logging of exact coordinates.
- Protect service secrets; never put privileged credentials in frontend environment variables.
- Validate group IDs, membership changes, and location payloads.
- Rate-limit sensitive operations where supported.
- Stop publishing when sharing is disabled, a member leaves, or membership is revoked.

### FR-06 — Real-time reliability

- Handle network interruptions and reconnections.
- Reconcile state after reconnecting rather than assuming every event was received.
- Handle duplicate messages and out-of-order updates safely.
- Use server timestamps or reliable ordering metadata when appropriate.
- Mark outdated locations as **stale**, not live.
- Distinguish active, stale, offline, and unknown states.
- Throttle updates using configurable intervals and movement thresholds.
- Clean up subscriptions, timers, and geolocation watchers.

### FR-07 — Responsive interface

Integrate with the existing application design. Provide:

- Map-layer selector
- My Location controls
- Create Group and Join Group controls
- Copy/share invitation action
- Participant list
- Start Sharing and Stop Sharing controls
- Leave Group and End Group actions
- Clear permission, network, and invitation error messages
- Responsive mobile and desktop layouts

Reuse existing components, Tailwind styles, and lucide-react icons where appropriate. Avoid unrelated redesign.

---

## 4. Non-Functional Requirements

| ID | Requirement | Acceptance criteria |
|---|---|---|
| NFR-01 | Security | Backend-enforced group membership and location access controls |
| NFR-02 | Reliability | Safe handling of reconnects, duplicate events, and out-of-order updates |
| NFR-03 | Maintainability | Separate modules for geolocation, map layers, group management, and real-time transport |
| NFR-04 | Cost | Prefer open-source tools and free tiers; document quotas and unavoidable costs |
| NFR-05 | Performance | Throttled updates, limited unnecessary rendering, and appropriate subscriptions |
| NFR-06 | Compatibility | Existing district map and other features continue to work |
| NFR-07 | Transparency | Accurate status indicators; no fabricated locations, traffic, or success claims |

### Platform limitation

Browser geolocation generally requires HTTPS, except for localhost development, and user permission. A browser cannot guarantee uninterrupted background tracking when a phone locks, suspends the browser, or restricts location access.

---

## 5. Acceptance Tests

1. A user can start and stop personal GPS tracking.
2. Permission denial and unavailable GPS produce understandable messages.
3. Geolocation watchers are cleaned up correctly.
4. Street, satellite, hybrid, and supported traffic layers can be switched without losing location markers.
5. A user can create a temporary group and invite others.
6. Five authorized participants can see one another's latest shared positions.
7. Location changes appear without a page reload.
8. A user outside the group cannot read its locations or subscribe to its updates.
9. Revoked or expired invitations cannot be used to join.
10. Stopping sharing stops publishing new positions.
11. Leaving a group removes access to its shared locations.
12. Stale and offline participants are clearly identified.
13. Network reconnection restores authorized current group state.
14. Duplicate and out-of-order updates do not corrupt displayed state.
15. The existing district map and interactions continue working.
16. Mobile and desktop interfaces remain usable.
17. Lint, build, unit, and integration test results are recorded accurately.

---

## 6. GitHub Copilot Agent Master Implementation Prompt

Copy the prompt below into GitHub Copilot Agent mode in VS Code.

### Role

Act as a senior full-stack GIS engineer specializing in React, Leaflet, real-time systems, browser geolocation, web security, and cost-efficient implementation.

### Objective

Extend the existing BD GeoIntel application with:

**A. Personal live GPS location and supported map visualization modes.**

**B. Secure real-time location sharing among multiple people.**

Example: Five friends visiting Dhaka join a temporary group. Each authorized participant sees their own position and the other four participants' latest shared positions on the same map.

### Mandatory engineering rules

1. Preserve existing functionality, design, district data, routing, and architecture.
2. Do not rebuild the application or migrate mapping libraries without demonstrated technical necessity.
3. Inspect relevant files and dependencies before selecting implementation details.
4. Prefer free/open-source solutions and free tiers, but verify current quotas, licensing, and terms.
5. Never fabricate live traffic, satellite imagery, locations, or API responses.
6. Keep secrets server-side. Never expose privileged credentials in Vite environment variables.
7. Obtain explicit consent before tracking or sharing a location.
8. Enforce group authorization on the backend.
9. Work incrementally. Do not attempt every phase simultaneously.
10. Minimize token use: inspect relevant files, avoid dumping entire source files, summarize findings, and make focused patches.
11. Do not replace working files wholesale when a targeted edit is sufficient.
12. Never claim implementation or tests succeeded unless verified.
13. If an architectural choice cannot be safely resolved, explain the options and ask only the necessary question.

### Phase 0 — Inspect and plan (read-only)

Inspect:

- `package.json` and lockfile
- Application entry points and existing map components
- Map initialization, tile URLs, attribution, and layer controls
- Routing, state management, authentication, and backend integrations
- Environment-variable conventions and tests

Report:

1. Verified architecture and relevant file paths
2. Existing capabilities that can be reused
3. Missing capabilities
4. Recommended minimal architecture
5. Cost-conscious backend and map-provider options, including security implications
6. Expected files to change and a sequential plan

**Do not modify files in Phase 0.** Stop after reporting.

### Phase 1 — Personal live location

Implement a modular geolocation feature:

- Request permission only after explicit user action.
- Use the browser Geolocation API and `watchPosition`.
- Display a distinctive marker and optional accuracy circle.
- Show tracking status, accuracy, and last-updated time.
- Provide Start Tracking, Stop Tracking, and Recenter on Me.
- Handle permission denial, unavailable GPS, timeouts, unsupported APIs, and stale readings.
- Clear watchers on stop and unmount.
- Avoid duplicate watchers and excessive renders.
- Preserve map center, zoom, district interactions, and existing markers.

Test this phase before proceeding.

### Phase 2 — Map visualization modes

Extend the existing map using reusable layer configuration.

Support, where legitimate provider access exists:

- Standard street map
- Satellite imagery
- Hybrid imagery with labels
- Optional traffic overlay

Requirements:

- Preserve all location and group markers while switching layers.
- Preserve map center and zoom.
- Verify provider terms, attribution, quotas, and permitted use.
- Keep URLs and public configuration configurable.
- If a suitable traffic source is unavailable, display an unavailable state.
- Never simulate traffic and label it live.
- Avoid introducing an expensive mapping SDK solely for visual variety.

Test this phase before proceeding.

### Phase 3 — Secure multi-person sharing

Inspect available authentication, backend, and database integrations first.

Choose the simplest maintainable solution supporting authenticated membership, persistent group metadata, secure location access, and real-time updates. Prefer existing infrastructure. If none exists, compare suitable free-tier options and verify their current quotas, access controls, setup requirements, and likely costs before choosing.

Implement:

**Group lifecycle**
- Create a temporary group.
- Generate a sufficiently unpredictable invitation code or link.
- Join through a validated invitation.
- Enforce expiration, revocation, and membership limits.
- Allow the creator to end the group.
- Allow participants to leave.
- Use authenticated or otherwise securely established participant identities.

**Location synchronization**
- Publish only while a participant has explicitly enabled sharing.
- Subscribe only to groups the participant is authorized to access.
- Display the user's own marker and every other authorized member's latest location.
- Use distinguishable markers and labels.
- Show sharing, connection, and last-update status.
- Handle reconnects, duplicate messages, stale positions, and out-of-order updates.
- Use server timestamps or reliable ordering metadata where appropriate.
- Throttle updates using configurable intervals and movement thresholds.
- Clean up subscriptions and watchers.
- Reconcile state after reconnecting.

**Privacy and security**
- Enforce access control on the backend.
- Prevent cross-group location access and unauthorized subscriptions.
- Do not expose exact locations through public APIs.
- Avoid unnecessary coordinate logging.
- Stop publishing when sharing is disabled or a member leaves.
- Define retention and deletion behavior.
- Prevent reuse of revoked or expired invitations.
- Rate-limit sensitive operations where supported.
- Validate client-supplied group IDs, membership changes, and location payloads.

A hidden button or unpredictable frontend URL is not an authorization mechanism.

Test this phase before proceeding.

### Phase 4 — UI integration

Integrate into the existing design without replacing the application layout.

Provide:

- Map-layer selector
- Personal location controls
- Create/Join Group controls
- Copy/share invitation action
- Participant list with online, stale, and offline states
- Start Sharing / Stop Sharing
- Leave Group / End Group
- Permission, network, and invitation error messages
- Responsive mobile and desktop layouts

Reuse existing styles and components wherever practical.

### Phase 5 — Tests and verification

Add or update focused tests for:

1. Permission granted, denied, and unavailable
2. Starting and stopping tracking
3. Watcher and subscription cleanup
4. Map switching without losing markers
5. Group creation, joining, expiration, and revocation
6. Five-member group synchronization
7. Unauthorized access to another group
8. Stopping sharing and leaving a group
9. Network interruption and reconnection
10. Stale location handling
11. Duplicate and out-of-order updates
12. Mobile layout and existing district-map regression

Run available lint, build, unit, and integration tests. If real multi-device testing is unavailable, distinguish simulated tests from verified end-to-end results.

### Phase 6 — Documentation

Document:

- Architecture and changed files
- Required environment variables in a safe `.env.example`
- Backend/database setup and security rules
- Map-provider attribution and usage limitations
- Local development and deployment steps
- Test commands and actual results
- Known limitations, free-tier quotas, and possible future costs

Never place real credentials in documentation.

### Execution protocol

Execute only in this order:

1. Phase 0: inspect and report.
2. Phase 1: implement and test personal location.
3. Phase 2: implement and test map layers.
4. Phase 3: implement and test real-time sharing.
5. Phase 4: integrate and verify UI.
6. Phase 5: run regression and security tests.
7. Phase 6: document and summarize.

Complete one phase at a time. After each phase, report files changed, tests executed, actual results, unresolved issues, and the next phase. Do not execute all phases concurrently.

If context becomes constrained, stop at a coherent checkpoint and save progress in `IMPLEMENTATION_PROGRESS.md`. Include completed work, relevant file paths, decisions, test results, and the exact next action. Resume from this checkpoint instead of repeating repository discovery.

### Definition of done

- Existing BD GeoIntel district-map functionality still works.
- Users can explicitly start and stop GPS tracking.
- Supported map modes switch without losing markers.
- Five authorized members can see one another's shared positions in near real time.
- Unauthorized users cannot read group locations.
- Revocation, leaving, stale positions, and network recovery work as specified.
- Setup instructions and actual test results are documented.
- No fake traffic data, exposed secrets, or unverified success claims are introduced.

**Begin with Phase 0 only. Inspect the repository and report the implementation plan before editing any files.**

---

## 7. Recommended execution strategy

Do not ask Copilot to implement everything in one uninterrupted run.

| Checkpoint | Work | Completion condition |
|---|---|---|
| 1. Inspect | Repository, map architecture, backend options | Findings and plan reviewed; no files changed |
| 2. GPS and layers | Personal location and supported map layers | Features tested; existing map preserved |
| 3. Shared groups | Backend, authorization, real-time synchronization | Five-member scenario and security tests pass |
| 4. Release readiness | UI integration, regression, documentation | Test results and limitations documented |

### Recommended architecture

Keep React + Vite + Leaflet initially. Treat multi-person sharing as a separate, secure real-time subsystem that overlays participant markers on the existing map. This minimizes migration work and protects the Bangladesh district-information functionality.

### One product decision to make

Start with **foreground location sharing while the application is open and tracking is active**. Reliable background tracking when a phone is locked has additional operating-system and platform constraints and should be evaluated as a separate feature.
