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

## Proposed Benchmark Addendum

The following requirements are refinements derived from common location-sharing product patterns and were not part of the original requirements. They require stakeholder confirmation before implementation.

### Comparable-project patterns reviewed

- Google Location Sharing makes location sharing off by default, device/account-specific, and removable for each person or service: https://support.google.com/accounts/answer/9363497
- Life360 promotes temporary Circles, explicit user control, place/battery context and user-controlled sharing duration: https://intl.life360.com/location-sharing
- WhatsApp Live Location is group/individual-chat-based and uses a visible, time-bounded live-sharing session: https://faq.whatsapp.com/237151777996881
- Apple Find My supports sharing a location with chosen people and stopping sharing: https://support.apple.com/guide/iphone/share-your-location-iph5e1a0c3e/ios

### FR-08 — Temporary sharing duration

- Every created group shall have a configured expiry time.
- The creator shall see the expiry in advance and shall be able to end the group before expiry.
- At expiry, the system shall revoke joining, stop active publication and remove or purge retained live positions under the approved retention rule.
- The UI shall show the remaining sharing time before and near expiry.

### FR-09 — Independent per-group sharing state

- Sharing shall be opt-in independently for each active group.
- Turning off sharing in one group shall not alter the member's state in another group.
- The UI shall show the sharing state and stop action for the currently selected group.
- Rejoining shall require an explicit sharing opt-in and shall not restore sharing automatically.

### FR-10 — Participant trust context

- The participant list shall show the current location state: active, stale, offline or unknown.
- The UI shall include a server update timestamp for every displayed location.
- Optional battery and network context shall be privacy-labelled and shall not be collected when the release scope excludes them.
- The UI shall not present stale or offline location data as live.

### FR-11 — Deterministic latest-location ordering

- The backend shall order member locations by monotonic server revision and server receipt time.
- An update with an older or duplicate revision shall not replace a newer accepted position.
- Device clock timestamps shall not override server-assigned ordering metadata.
- The latest position shall remain available only while the member is authorized and sharing is enabled.

### FR-12 — Atomic stop-sharing behavior

- Stop Sharing shall be split into testable server and UI outcomes:
  - stop future location publication;
  - remove or mark the retained last position according to the approved privacy state;
  - update the participant state for peers;
  - preserve the audit event required by FR-13.
- Partial failure shall leave the UI in a reconnecting or error state and shall not claim that sharing stopped until the server confirms it.

### FR-13 — Consent and security audit

- The backend shall record create, join, sharing opt-in, sharing opt-out, leave, revoke and end actions.
- Audit records shall include actor, action, target group or invitation, server timestamp and outcome.
- Location coordinates shall not be written to application audit logs without a documented security need.
- Audit retention and administrative access shall follow the approved privacy and compliance policy.

### FR-14 — Session and multi-device behavior

- Every location publishing session shall use an authenticated device/session identity.
- The backend shall define whether one account publishes one aggregate location or one position per active device.
- The UI shall make the selected publishing device or account state explicit.
- Signing out or revoking a session shall stop that session's publication.

## Proposed Benchmark Acceptance Tests

18. Creating a group with a configured duration shows the expiry and automatically ends sharing at expiry.
19. Stopping sharing in one group leaves that member's sharing state unchanged in every other group.
20. A stale, offline or unknown participant is not visually presented as active, and trust context includes the last update time.
21. Duplicate, older-revision and future-dated device updates cannot replace the server-defined latest location.
22. Stop Sharing is confirmed server-side before the UI reports success, and peer status and retained-position behavior match the privacy policy.
23. Consent, join, revoke, leave and end events are available in an authorized audit view without coordinate logging.
24. Revoking or signing out one device/session stops publishing only that device/session while preserving the approved account or selected-device behavior.

