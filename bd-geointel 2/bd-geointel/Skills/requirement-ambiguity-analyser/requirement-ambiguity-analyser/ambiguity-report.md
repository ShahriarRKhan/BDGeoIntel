# Requirement ambiguity report: BD GeoIntel: Live Location and Multi-Person Location Sharing

Generated 2026-11-30.
126 requirements analysed; 17 have at least one finding, 109 have none.

| Severity | Findings |
|---|---|
| Critical | 3 |
| High | 12 |
| Medium | 8 |
| Low | 0 |

**Notes:** Reviewed core sections 3-5 and the benchmark addendum. Core scope: FR-01 through FR-07, NFR-01 through NFR-07, and Acceptance Tests 1-17. Section 6 was context, not counted again. Proposed FR-08 through FR-14 and Acceptance Tests 18-24 were added to requirements-core.md. Comparable patterns: Google Location Sharing (account/device-specific opt-in), Life360 (temporary Circles and battery/place context), WhatsApp Live Location (time-bounded sharing), and Apple Find My (chosen-person sharing and stop-sharing control).

## Critical (3)

### AMB-001 - FR-04 - INC Incomplete
- **Excerpt:** Define group and location retention/deletion behavior.
- **Why:** It does not state how long temporary groups or location samples are retained, whether deletion is immediate or delayed, or whether backups/logs are purged. Personal-location privacy and compliance are materially affected.
- **Readings:** Delete immediately on leave/end | Retain for a configured period | Retain indefinitely until a separate purge job
- **Test impact:** There is no acceptance threshold for deletion, purge completion, or retention, so testers cannot verify whether location data remains longer than allowed.
- **Question:** Product and privacy owner: how long shall active and ended-group metadata and location records be retained, and when shall they be deleted, including backups?
- **Suggested rewrite (proposal):** The system shall delete location records for a closed or expired group within [N] hours and shall remove or anonymize remaining references according to the approved [N]-day retention policy.

### AMB-016 - FR-04, Proposed FR-08 - ASM Implicit assumption
- **Excerpt:** Temporary location-sharing group; no explicit sharing expiry duration
- **Why:** The project says groups are temporary but does not say whether the creator chooses a duration, whether an invitation sets the duration, or whether expiry is automatic. Comparable location products use visible time-limited sessions and user-controlled stop actions.
- **Readings:** Fixed 2-hour group lifetime | Creator-selected duration | Manual end only
- **Test impact:** The tester cannot determine whether a group ends after a fixed period, a user-selected period or only by manual action.
- **Question:** Should every temporary group have an expiration duration chosen at creation, and what default duration and maximum duration shall apply?
- **Suggested rewrite (proposal):** A creator shall set a group expiry from [1 hour to N hours]; the UI shall show the countdown, and the system shall revoke sharing and purge active participation at expiry.

### AMB-021 - Proposed FR-13 - INC Incomplete
- **Excerpt:** Location-sharing consent and audit evidence
- **Why:** The requirements require opt-in and account authorization but do not specify whether consent text, actor, group, timestamp or withdrawal state must be audited.
- **Readings:** No consent evidence | Basic event log | Append-only auditable consent history
- **Test impact:** The system cannot prove who enabled or disabled sharing or show a consent history after a complaint or incident.
- **Question:** Which sharing and invitation actions must be retained in an audit log, for how long, and which authorized role may inspect it?
- **Suggested rewrite (proposal):** The backend shall record creator, member, action, actor, timestamp and reason code for create, join, consent, stop, leave, revoke and end actions in an append-only audit record retained for [N] days.

## High (12)

### AMB-006 - FR-04 - TBD Placeholder
- **Excerpt:** Enforce configurable group membership limits.
- **Why:** It is unclear whether the limit applies to the invitation code, active members, historical joins or concurrent devices, and no launch or maximum value is supplied.
- **Readings:** Five-member fixed limit | A deployment-configurable limit | No limit for small temporary groups
- **Test impact:** The boundary for the nth join and behavior after the limit cannot be tested.
- **Question:** What maximum active member count applies for a group, and what user-visible result occurs when an additional member attempts to join?
- **Suggested rewrite (proposal):** A group shall allow no more than [N] concurrently active authenticated members; after the limit is reached, a valid invitation attempt shall be rejected with [error text].

### AMB-007 - FR-04 - TMP Unbounded time
- **Excerpt:** Support invitation expiration and revocation.
- **Why:** Temporary group, invitation expiry duration and revocation propagation time are unstated.
- **Readings:** Short-lived invitation with an exact TTL | Expire with the group | Expire only through creator action
- **Test impact:** Expiry and revocation cannot be tested against a known time boundary or reconnection behavior.
- **Question:** What invitation TTL shall apply by default, and how quickly must a revoked or expired invitation stop all further joins?
- **Suggested rewrite (proposal):** An invitation shall expire [N] hours after issuance and shall be rejected immediately after the server marks it revoked or expired.

### AMB-002 - FR-03 - NFR Unquantified quality attribute
- **Excerpt:** Update markers in near real time without reloading the page.
- **Why:** Near real time could mean sub-second updates, a few seconds, or periodic reconciliation; this choice changes transport, cost and test expectations.
- **Readings:** Sub-second marker updates | Updates within several seconds | Periodic updates or reconciliation only
- **Test impact:** No latency or update-frequency threshold exists, so testers cannot distinguish an acceptable delayed marker from a defect.
- **Question:** What maximum end-to-end delay is acceptable from a participant's location being published to it being rendered, at which percentile and for how many users?
- **Suggested rewrite (proposal):** The system shall render an authorized participant's accepted location update within [3] seconds at p95 for [N] members without reloading the page.

### AMB-003 - FR-06 - TMP Unbounded time
- **Excerpt:** Mark outdated locations as stale, not live.
- **Why:** Outdated has no age threshold or clock basis, so a 10-second-old sample and a 10-minute-old sample could be classified differently.
- **Readings:** Age based on client receipt time | Age based on server timestamp | A fixed UI-only timeout
- **Test impact:** A stale boundary test cannot be created and stale/live state is not deterministic across devices.
- **Question:** After how many seconds without a newer server-accepted sample should a location become stale, and should the threshold differ for active and background tracking?
- **Suggested rewrite (proposal):** The system shall mark a location stale when the server timestamp is more than [N] seconds older than the current server time and no newer accepted update exists.

### AMB-004 - FR-06 - INC Incomplete
- **Excerpt:** Distinguish active, stale, offline, and unknown states.
- **Why:** The triggers and precedence among active, stale, offline and unknown are not defined. For example, disconnection age, stale age and membership revocation can overlap.
- **Readings:** Network status and location age are independent | Offline takes precedence over stale | Unknown is used before the first position
- **Test impact:** There are no state-transition rules or expected UI values for overlapping network and location conditions.
- **Question:** What ordered rules determine active, stale, offline and unknown, and how long of a network outage makes a participant offline?
- **Suggested rewrite (proposal):** The UI shall use offline after [N] seconds without heartbeat or reconnection, stale after [M] seconds since the latest server-accepted location, unknown when the location state is unavailable, and active only when neither stale nor offline applies.

### AMB-005 - FR-06 - NFR Unquantified quality attribute
- **Excerpt:** Throttle updates using configurable intervals and movement thresholds.
- **Why:** No default interval or movement threshold is given, so implementation and tests can select values that change update timeliness and battery/network cost.
- **Readings:** A fixed global throttle | Per-group configurable values | Per-device adaptive throttling
- **Test impact:** A movement or time-based update test has no expected emitted and suppressed update behavior.
- **Question:** What default minimum interval and minimum movement distance shall apply to sharing, and may they vary by device or group?
- **Suggested rewrite (proposal):** The participant device shall publish at most once every [N] seconds and only when movement is at least [M] metres, with server-side values configurable.

### AMB-010 - FR-06 - MOD Weak or optional modal
- **Excerpt:** Use server timestamps or reliable ordering metadata when appropriate.
- **Why:** Appropriate makes ordering protection optional despite explicit requirements to handle duplicate and out-of-order updates safely.
- **Readings:** Server timestamp is sufficient | Revision sequence is sufficient | Both are required
- **Test impact:** Implementation can omit ordering metadata and still appear compliant; duplicate/out-of-order tests may receive no deterministic comparison key.
- **Question:** Is server timestamp or monotonic revision metadata mandatory for every location update, and which field is authoritative when they conflict?
- **Suggested rewrite (proposal):** Each accepted location update shall carry a server timestamp and monotonic revision; the server shall reject or ignore updates whose revision is older than the member's latest accepted revision.

### AMB-008 - FR-05 - MOD Weak or optional modal
- **Excerpt:** Rate-limit sensitive operations where supported.
- **Why:** Where supported makes the protection optional without identifying the operations, thresholds or fallback behavior.
- **Readings:** Security controls are mandatory in production | Controls are optional where infrastructure permits | Only join/create operations are sensitive
- **Test impact:** A deployment without a rate-limiter may be accepted while brute-force or abuse behavior remains untested.
- **Question:** Which sensitive operations require rate limiting, what limits apply in production, and what response or fallback is required if a limiter is unavailable?
- **Suggested rewrite (proposal):** The production backend shall rate-limit invitation joins, group creation and location publishing to [N] requests per [M] seconds per identity and shall return HTTP 429 with a Retry-After header.

### AMB-009 - FR-05 - INC Incomplete
- **Excerpt:** Stop publishing when sharing is disabled, a member leaves, or membership is revoked.
- **Why:** It does not specify whether already-published locations remain visible briefly, become stale, or are deleted, and whether leave/revoke requires server and WebSocket confirmation.
- **Readings:** Immediately remove the last position | Keep the position but mark it stale/offline | Delete only after group expiry
- **Test impact:** Tests cannot decide whether an exited member's location must disappear, become stale, or remain in a final snapshot.
- **Question:** When sharing stops, leaves or revocation occurs, shall the last position be removed, marked stale, or marked offline, and within what time?
- **Suggested rewrite (proposal):** Within [N] seconds of sharing being disabled, leave or revocation, the server shall stop location publication and remove or mark the member's location as stale/offline according to the approved participant-state rule.

### AMB-017 - Proposed FR-09 - SCP Scope / absolutes / and-or
- **Excerpt:** One sharing switch applies to every participant in a group
- **Why:** It is unclear whether sharing is all-or-nothing for all groups or whether a member can pause sharing to selected members or temporarily stop sharing for only one group.
- **Readings:** One global sharing switch | One switch per group | One switch per group member pair
- **Test impact:** A user can have different expected visibility states across multiple groups, but no isolation rule exists.
- **Question:** Is sharing a global device/account state or a separate opt-in state for each group, and can a member pause sharing to one group without affecting another?
- **Suggested rewrite (proposal):** Each member shall have an independent sharing state for each group; disabling sharing in Group A shall not change sharing in Group B.

### AMB-019 - Proposed FR-11 - TRM Undefined term
- **Excerpt:** Latest shared position
- **Why:** Latest has no definition across event time, server receipt time and device clock time, and malicious or outdated devices can submit future timestamps.
- **Readings:** Device timestamp wins | Server receipt timestamp wins | Monotonic revision wins
- **Test impact:** Two updates can compete for latest state with no deterministic server-side authority.
- **Question:** Which timestamp is authoritative for latest: the server acceptance time, a monotonic revision or the device timestamp, and how shall impossible clock skew be handled?
- **Suggested rewrite (proposal):** The server shall assign every accepted location a monotonic revision and server receipt timestamp; latest shall mean the highest revision accepted by the server for that member.

### AMB-022 - Proposed FR-14 - INC Incomplete
- **Excerpt:** Multiple devices and sessions for one account
- **Why:** An account may be signed in on several devices, but it is unclear whether each device publishes separately or the account has one shared location state.
- **Readings:** Account-wide latest location | Per-device location markers | Only one selected publishing device
- **Test impact:** Two devices for the same user may overwrite one another or expose two positions that conflict.
- **Question:** Shall location publishing use one account-wide state or an explicitly selected device/session, and how shall the UI identify which device supplied the latest fix?
- **Suggested rewrite (proposal):** Each authorized session shall publish under a device-specific session ID; the server shall show the latest accepted fix for the account and shall expose [device label or none] only to the account owner.

## Medium (8)

### AMB-015 - NFR-04 - NFR Unquantified quality attribute
- **Excerpt:** Prefer open-source tools and free tiers; document quotas and unavoidable costs.
- **Why:** Free tier and unavoidable cost have no budget, quota or approval threshold, so an implementation could be inexpensive in development but exceed a stakeholder budget.
- **Readings:** Zero recurring cost | A small monthly cap | Any cost only after approval
- **Test impact:** Cost claims cannot be validated without quota assumptions, monthly limits and an expected usage scenario.
- **Question:** What monthly hosting, provider and message budget is acceptable, and which free-tier quotas must be verified before production?
- **Suggested rewrite (proposal):** The selected architecture shall operate within [N] USD per month at [M] participants and [U] location updates per day, or shall obtain written approval before exceeding that budget.

### AMB-011 - FR-02 - TST Untestable / no acceptance criteria
- **Excerpt:** Clearly show unavailable layers.
- **Why:** The UI state, message and whether unavailable means provider missing, unsupported device or quota exhausted are not observable enough for a pass/fail check.
- **Readings:** Hide unavailable layers | Disable unavailable layers with an explanation | Leave the map on the prior layer
- **Test impact:** A tester cannot derive exact copy or UI behavior for each provider failure.
- **Question:** For an unavailable street, satellite, hybrid or traffic layer, what UI label and action shall be shown, and shall the layer remain disabled?
- **Suggested rewrite (proposal):** If a provider returns unavailable or is not configured, the map shall disable that layer selector, show [exact status text], and keep the currently active layer and location markers unchanged.

### AMB-012 - Acceptance Test 2 - TST Untestable / no acceptance criteria
- **Excerpt:** Permission denial and unavailable GPS produce understandable messages.
- **Why:** Understandable is subjective and the required message text and recovery actions are not stated.
- **Readings:** Brief generic error | Context-specific denial, timeout and unsupported-device messages
- **Test impact:** Testers cannot objectively approve the copy or expected next action.
- **Question:** What exact or required-keyword message shall appear for denied permission, timeout and unavailable GPS, and what retry or settings action shall be offered?
- **Suggested rewrite (proposal):** When permission is denied, the UI shall display [message], offer [Open settings / Try again], and not start a geolocation watcher.

### AMB-013 - Acceptance Test 12 - TST Untestable / no acceptance criteria
- **Excerpt:** Stale and offline participants are clearly identified.
- **Why:** Clearly identified is subjective and no visual, textual or accessibility convention is required.
- **Readings:** Text label only | Text plus icon | Text plus icon and last-update timestamp
- **Test impact:** Two implementations with different labels or colors cannot be compared against a measurable acceptance criterion.
- **Question:** What exact participant-list label, icon or color shall indicate stale and offline, and shall it include the last update time?
- **Suggested rewrite (proposal):** A stale participant shall display 'Stale' and its last server update time; an offline participant shall display 'Offline' and the same time.

### AMB-014 - Acceptance Test 16 - TST Untestable / no acceptance criteria
- **Excerpt:** Mobile and desktop interfaces remain usable.
- **Why:** Usable has no viewport, interaction or accessibility threshold, despite specific sizes being omitted.
- **Readings:** Responsive layout with no specific breakpoint | A fixed mobile and desktop regression set
- **Test impact:** No device matrix or pass criterion defines whether a layout is acceptable.
- **Question:** Which viewport widths, browser targets and interaction checks constitute usability, and is a 375 px mobile layout and 1440 px desktop layout required?
- **Suggested rewrite (proposal):** The interface shall complete the primary map, sharing and participant-list workflows at 375 px and 1440 px widths in [browser list] with no clipped controls or loss of keyboard access.

### AMB-018 - Proposed FR-10 - INC Incomplete
- **Excerpt:** Participant list shows location and connection status
- **Why:** It does not specify whether low battery, phone offline or location permission disabled should be exposed because those states affect whether a position is trustworthy. Similar safety products show battery and network context.
- **Readings:** Do not collect ancillary device status | Collect battery/network status but hide it | Display battery/network status to authorized members
- **Test impact:** A stale position could be misunderstood as live if the UI does not show a reason such as low battery or unavailable network.
- **Question:** Shall the participant list expose battery level and network/device status, and is either field mandatory or privacy-optional?
- **Suggested rewrite (proposal):** When explicitly enabled, the participant list shall show [battery level or unavailable] and [network status or unknown], while location sharing remains governed by the separate opt-in state.

### AMB-020 - Proposed FR-12 - CPD Compound requirement
- **Excerpt:** Stop publishing, remove location, mark inactive and notify participants
- **Why:** The proposed stop action combines state clearing, notification and UI behavior into multiple outcomes that could be implemented inconsistently.
- **Readings:** One atomic stop action | Separate server and UI actions | Partial-failure behavior
- **Test impact:** One test cannot verify sharing off, location removal, participant notification and audit retention together.
- **Question:** Which of these are separate observable actions: stop publishing, remove the last location, mark the member offline, notify peers and write an audit event?
- **Suggested rewrite (proposal):** Split stop-sharing behavior into separate requirements for publication, retained snapshot visibility, peer status, notification and audit logging.

### AMB-023 - Acceptance Tests 18-24 - TST Untestable / no acceptance criteria
- **Excerpt:** Benchmark-derived acceptance tests
- **Why:** The proposed tests cover expiry, per-group pause, device status, exact latest-update ordering, consent/audit and multi-device behavior but no pass thresholds or expected UI text are fixed.
- **Readings:** Release MVP | Privacy-focused MVP | Full benchmark-aligned release
- **Test impact:** Product and privacy reviewers cannot sign off on benchmark behavior without concrete durations, status labels and retention values.
- **Question:** Which proposed benchmark requirements are in scope for this release, and should the unconfirmed values remain placeholders or be converted to fixed defaults?
- **Suggested rewrite (proposal):** Keep FR-08 through FR-14 as proposed requirements until stakeholder decisions replace bracketed values and the acceptance tests are promoted to mandatory or deferred status.

## Open questions, most severe first

1. [FR-04] Product and privacy owner: how long shall active and ended-group metadata and location records be retained, and when shall they be deleted, including backups?
2. [FR-04, Proposed FR-08] Should every temporary group have an expiration duration chosen at creation, and what default duration and maximum duration shall apply?
3. [Proposed FR-13] Which sharing and invitation actions must be retained in an audit log, for how long, and which authorized role may inspect it?
4. [FR-04] What maximum active member count applies for a group, and what user-visible result occurs when an additional member attempts to join?
5. [FR-04] What invitation TTL shall apply by default, and how quickly must a revoked or expired invitation stop all further joins?
6. [FR-03] What maximum end-to-end delay is acceptable from a participant's location being published to it being rendered, at which percentile and for how many users?
7. [FR-06] After how many seconds without a newer server-accepted sample should a location become stale, and should the threshold differ for active and background tracking?
8. [FR-06] What ordered rules determine active, stale, offline and unknown, and how long of a network outage makes a participant offline?
9. [FR-06] What default minimum interval and minimum movement distance shall apply to sharing, and may they vary by device or group?
10. [FR-06] Is server timestamp or monotonic revision metadata mandatory for every location update, and which field is authoritative when they conflict?
11. [FR-05] Which sensitive operations require rate limiting, what limits apply in production, and what response or fallback is required if a limiter is unavailable?
12. [FR-05] When sharing stops, leaves or revocation occurs, shall the last position be removed, marked stale, or marked offline, and within what time?
13. [Proposed FR-09] Is sharing a global device/account state or a separate opt-in state for each group, and can a member pause sharing to one group without affecting another?
14. [Proposed FR-11] Which timestamp is authoritative for latest: the server acceptance time, a monotonic revision or the device timestamp, and how shall impossible clock skew be handled?
15. [Proposed FR-14] Shall location publishing use one account-wide state or an explicitly selected device/session, and how shall the UI identify which device supplied the latest fix?
16. [NFR-04] What monthly hosting, provider and message budget is acceptable, and which free-tier quotas must be verified before production?
17. [FR-02] For an unavailable street, satellite, hybrid or traffic layer, what UI label and action shall be shown, and shall the layer remain disabled?
18. [Acceptance Test 2] What exact or required-keyword message shall appear for denied permission, timeout and unavailable GPS, and what retry or settings action shall be offered?
19. [Acceptance Test 12] What exact participant-list label, icon or color shall indicate stale and offline, and shall it include the last update time?
20. [Acceptance Test 16] Which viewport widths, browser targets and interaction checks constitute usability, and is a 375 px mobile layout and 1440 px desktop layout required?
21. [Proposed FR-10] Shall the participant list expose battery level and network/device status, and is either field mandatory or privacy-optional?
22. [Proposed FR-12] Which of these are separate observable actions: stop publishing, remove the last location, mark the member offline, notify peers and write an audit event?
23. [Acceptance Tests 18-24] Which proposed benchmark requirements are in scope for this release, and should the unconfirmed values remain placeholders or be converted to fixed defaults?
