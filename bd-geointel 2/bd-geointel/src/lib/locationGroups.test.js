import { beforeEach, describe, expect, it } from 'vitest';
import {
  createLocationGroup,
  endLocationGroup,
  getParticipantLocationStatus,
  GROUP_LIFETIME_MS,
  INVITATION_LIFETIME_MS,
  joinLocationGroup,
  leaveLocationGroup,
  LOCATION_GROUPS_STORAGE_KEY,
  MAX_GROUP_MEMBERS,
  publishMemberLocation,
  revokeLocationInvitation,
  setMemberSharing
} from './locationGroups';

function createStorage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value)
  };
}

describe('local location group prototype service', () => {
  let storage;

  beforeEach(() => {
    storage = createStorage();
  });

  it('creates an expiring group and lets up to five members join', () => {
    const group = createLocationGroup({
      name: 'Dhaka trip',
      memberId: 'member-1',
      memberName: 'Ari',
      now: 1000,
      groupId: 'group-1',
      inviteCode: 'INVITE'
    }, storage);

    expect(group.expiresAt).toBe(1000 + GROUP_LIFETIME_MS);
    expect(group.inviteExpiresAt).toBe(1000 + INVITATION_LIFETIME_MS);
    let joined = group;
    for (let index = 2; index <= MAX_GROUP_MEMBERS; index += 1) {
      joined = joinLocationGroup({
        inviteCode: 'invite',
        memberId: `member-${index}`,
        memberName: `Member ${index}`,
        now: 2000
      }, storage);
    }
    expect(joined.members).toHaveLength(MAX_GROUP_MEMBERS);
    expect(() => joinLocationGroup({
      inviteCode: 'INVITE',
      memberId: 'member-6',
      memberName: 'Member 6',
      now: 2000
    }, storage)).toThrow('participant limit');
  });

  it('blocks expired and revoked invitations', () => {
    createLocationGroup({
      name: 'Expiring',
      memberId: 'owner',
      memberName: 'Owner',
      now: 1000,
      groupId: 'expired',
      inviteCode: 'OLD'
    }, storage);
    expect(() => joinLocationGroup({
      inviteCode: 'OLD',
      memberId: 'guest',
      memberName: 'Guest',
      now: 1000 + INVITATION_LIFETIME_MS
    }, storage)).toThrow('invitation has expired');

    createLocationGroup({
      name: 'Revoked',
      memberId: 'owner-2',
      memberName: 'Owner',
      now: 1000,
      groupId: 'revoked',
      inviteCode: 'STOP'
    }, storage);
    revokeLocationInvitation('revoked', 'owner-2', { storage, now: 2000 });
    expect(() => joinLocationGroup({
      inviteCode: 'STOP',
      memberId: 'guest-2',
      memberName: 'Guest',
      now: 2001
    }, storage)).toThrow('invitation has been revoked');
  });

  it('publishes only after opt-in, rejects invalid and out-of-order updates, and removes location on stop', () => {
    createLocationGroup({
      name: 'Opt in',
      memberId: 'owner',
      memberName: 'Owner',
      now: 1000,
      groupId: 'opt-in',
      inviteCode: 'OPTIN'
    }, storage);
    const location = { latitude: 23.7, longitude: 90.4, accuracy: 10, lastUpdatedAt: 3000 };
    expect(() => publishMemberLocation('opt-in', 'owner', location, { storage, now: 3000 }))
      .toThrow('Enable location sharing');
    setMemberSharing('opt-in', 'owner', true, { storage, now: 2000 });
    const published = publishMemberLocation('opt-in', 'owner', location, { storage, now: 3000 });
    expect(published.members[0].location.latitude).toBe(23.7);
    const outOfOrder = publishMemberLocation('opt-in', 'owner', {
      ...location,
      latitude: 0,
      lastUpdatedAt: 2500
    }, { storage, now: 3100 });
    expect(outOfOrder.members[0].location.latitude).toBe(23.7);
    expect(() => publishMemberLocation('opt-in', 'owner', {
      ...location,
      latitude: 95
    }, { storage, now: 3200 })).toThrow('location update is invalid');
    const stopped = setMemberSharing('opt-in', 'owner', false, { storage, now: 4000 });
    expect(stopped.members[0].location).toBeNull();
    expect(getParticipantLocationStatus(stopped.members[0], 4000)).toBe('waiting');
  });

  it('removes participants when they leave and deletes the group when the owner leaves', () => {
    createLocationGroup({
      name: 'Lifecycle',
      memberId: 'owner',
      memberName: 'Owner',
      now: 1000,
      groupId: 'lifecycle',
      inviteCode: 'LIFE'
    }, storage);
    joinLocationGroup({
      inviteCode: 'LIFE',
      memberId: 'guest',
      memberName: 'Guest',
      now: 2000
    }, storage);
    expect(leaveLocationGroup('lifecycle', 'guest', { storage, now: 3000 }).members)
      .toHaveLength(1);
    expect(endLocationGroup('lifecycle', 'owner', { storage, now: 4000 })).toBeNull();
    expect(storage.getItem(LOCATION_GROUPS_STORAGE_KEY)).toBe('{}');
  });
});
