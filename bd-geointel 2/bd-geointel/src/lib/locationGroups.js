export const LOCATION_GROUPS_STORAGE_KEY = 'bd-geointel-location-groups-v1';
export const MAX_GROUP_MEMBERS = 5;
export const GROUP_LIFETIME_MS = 2 * 60 * 60 * 1000;
export const INVITATION_LIFETIME_MS = 30 * 60 * 1000;
export const LOCATION_STALE_AFTER_MS = 30 * 1000;

export function createSecureToken(byteLength = 12) {
  const bytes = new Uint8Array(byteLength);
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Secure random generation is unavailable in this browser.');
  }
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function readGroups(storage) {
  const serialized = storage.getItem(LOCATION_GROUPS_STORAGE_KEY);
  if (!serialized) return {};
  const groups = JSON.parse(serialized);
  if (!groups || typeof groups !== 'object' || Array.isArray(groups)) {
    throw new Error('Saved location-sharing data is invalid. Clear the local demo data and try again.');
  }
  return groups;
}

function saveGroups(groups, storage) {
  storage.setItem(LOCATION_GROUPS_STORAGE_KEY, JSON.stringify(groups));
}

function requireActiveGroup(group, now) {
  if (!group || group.expiresAt <= now) {
    throw new Error('This location-sharing group has expired or is unavailable.');
  }
}

export function readLocationGroup(groupId, storage = globalThis.localStorage) {
  if (!groupId) return null;
  return readGroups(storage)[groupId] || null;
}

export function createLocationGroup({
  name,
  memberId,
  memberName,
  now = Date.now(),
  groupId = createSecureToken(8),
  inviteCode = createSecureToken(12)
}, storage = globalThis.localStorage) {
  const normalizedName = name.trim();
  if (!normalizedName) throw new Error('Enter a group name.');
  if (!memberId || !memberName?.trim()) throw new Error('A participant name is required.');

  const group = {
    id: groupId,
    name: normalizedName,
    createdAt: now,
    expiresAt: now + GROUP_LIFETIME_MS,
    creatorId: memberId,
    inviteCode,
    inviteExpiresAt: now + INVITATION_LIFETIME_MS,
    inviteRevoked: false,
    members: [{
      id: memberId,
      name: memberName.trim(),
      joinedAt: now,
      lastSeenAt: now,
      sharing: false,
      location: null
    }]
  };
  const groups = readGroups(storage);
  groups[groupId] = group;
  saveGroups(groups, storage);
  return group;
}

export function joinLocationGroup({
  inviteCode,
  memberId,
  memberName,
  now = Date.now()
}, storage = globalThis.localStorage) {
  if (!memberId || !memberName?.trim()) throw new Error('Enter a participant name.');
  const groups = readGroups(storage);
  const group = Object.values(groups).find((candidate) => candidate.inviteCode === inviteCode.trim().toUpperCase());
  requireActiveGroup(group, now);
  if (group.inviteRevoked) throw new Error('This invitation has been revoked.');
  if (group.inviteExpiresAt <= now) throw new Error('This invitation has expired.');
  if (group.members.some((member) => member.id === memberId)) return group;
  if (group.members.length >= MAX_GROUP_MEMBERS) {
    throw new Error(`This group has reached its ${MAX_GROUP_MEMBERS}-participant limit.`);
  }

  const updated = {
    ...group,
    members: [...group.members, {
      id: memberId,
      name: memberName.trim(),
      joinedAt: now,
      lastSeenAt: now,
      sharing: false,
      location: null
    }]
  };
  groups[group.id] = updated;
  saveGroups(groups, storage);
  return updated;
}

function updateMember(groupId, memberId, update, storage, now) {
  const groups = readGroups(storage);
  const group = groups[groupId];
  requireActiveGroup(group, now);
  const memberIndex = group.members.findIndex((member) => member.id === memberId);
  if (memberIndex === -1) throw new Error('You are no longer a member of this group.');

  const members = [...group.members];
  members[memberIndex] = { ...members[memberIndex], ...update, lastSeenAt: now };
  const updated = { ...group, members };
  groups[groupId] = updated;
  saveGroups(groups, storage);
  return updated;
}

export function setMemberSharing(groupId, memberId, sharing, {
  now = Date.now(),
  storage = globalThis.localStorage
} = {}) {
  return updateMember(
    groupId,
    memberId,
    { sharing, ...(sharing ? {} : { location: null }) },
    storage,
    now
  );
}

export function publishMemberLocation(groupId, memberId, location, {
  now = Date.now(),
  storage = globalThis.localStorage
} = {}) {
  const { latitude, longitude, accuracy, lastUpdatedAt } = location || {};
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
    !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
    !Number.isFinite(lastUpdatedAt)) {
    throw new Error('The location update is invalid.');
  }

  const groups = readGroups(storage);
  const group = groups[groupId];
  requireActiveGroup(group, now);
  const member = group.members.find((item) => item.id === memberId);
  if (!member) throw new Error('You are no longer a member of this group.');
  if (!member.sharing) throw new Error('Enable location sharing before publishing a location.');
  if (member.location && member.location.lastUpdatedAt > lastUpdatedAt) return group;

  return updateMember(groupId, memberId, {
    location: {
      latitude,
      longitude,
      accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null,
      lastUpdatedAt
    }
  }, storage, now);
}

export function touchGroupMember(groupId, memberId, {
  now = Date.now(),
  storage = globalThis.localStorage
} = {}) {
  return updateMember(groupId, memberId, {}, storage, now);
}

export function revokeLocationInvitation(groupId, memberId, {
  now = Date.now(),
  storage = globalThis.localStorage
} = {}) {
  const groups = readGroups(storage);
  const group = groups[groupId];
  requireActiveGroup(group, now);
  if (group.creatorId !== memberId) throw new Error('Only the group creator can revoke this invitation.');
  const updated = { ...group, inviteRevoked: true };
  groups[groupId] = updated;
  saveGroups(groups, storage);
  return updated;
}

export function leaveLocationGroup(groupId, memberId, {
  now = Date.now(),
  storage = globalThis.localStorage
} = {}) {
  const groups = readGroups(storage);
  const group = groups[groupId];
  requireActiveGroup(group, now);
  if (!group.members.some((member) => member.id === memberId)) {
    throw new Error('You are no longer a member of this group.');
  }
  if (group.creatorId === memberId) {
    delete groups[groupId];
    saveGroups(groups, storage);
    return null;
  }
  const updated = { ...group, members: group.members.filter((member) => member.id !== memberId) };
  groups[groupId] = updated;
  saveGroups(groups, storage);
  return updated;
}

export function endLocationGroup(groupId, memberId, {
  now = Date.now(),
  storage = globalThis.localStorage
} = {}) {
  const groups = readGroups(storage);
  const group = groups[groupId];
  requireActiveGroup(group, now);
  if (group.creatorId !== memberId) throw new Error('Only the group creator can end this group.');
  delete groups[groupId];
  saveGroups(groups, storage);
  return null;
}

export function getParticipantLocationStatus(member, now = Date.now()) {
  if (!member.sharing || !member.location) return 'waiting';
  return now - member.location.lastUpdatedAt > LOCATION_STALE_AFTER_MS ? 'stale' : 'live';
}
