import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SOURCE_STATUSES = new Set([
  'VERIFIED_FREE_NO_KEY',
  'VERIFIED_FREE_KEY_REQUIRED',
  'VERIFIED_FREE_TIER',
  'OPEN_DOWNLOAD_NO_API',
  'PERMITTED_PUBLIC_WEB_SOURCE',
  'REGISTRATION_OR_APPROVAL_REQUIRED',
  'LICENSE_RESTRICTED',
  'RATE_LIMITED',
  'UNVERIFIED',
  'UNAVAILABLE'
]);

const LICENSE_BOOLEAN_FIELDS = [
  'attributionRequired',
  'commercialUseAllowed',
  'redistributionAllowed',
  'derivativesAllowed'
];

function isOptionalHttpsUrl(value) {
  if (value === null) return true;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateSourceRegistry(registry) {
  const errors = [];
  if (!registry || typeof registry !== 'object' || Array.isArray(registry)) {
    return ['Registry must be a JSON object.'];
  }
  if (registry.schemaVersion !== '1.0') errors.push('schemaVersion must be "1.0".');
  if (!Array.isArray(registry.sources) || registry.sources.length === 0) {
    return [...errors, 'sources must be a non-empty array.'];
  }

  const sourceIds = new Set();
  registry.sources.forEach((source, index) => {
    const label = `sources[${index}]`;
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      errors.push(`${label} must be an object.`);
      return;
    }

    for (const field of ['sourceId', 'organization', 'datasetTitle', 'description', 'serviceType', 'authentication']) {
      if (typeof source[field] !== 'string' || source[field].trim() === '') {
        errors.push(`${label}.${field} must be a non-empty string.`);
      }
    }

    if (typeof source.sourceId === 'string') {
      if (sourceIds.has(source.sourceId)) errors.push(`${label}.sourceId duplicates "${source.sourceId}".`);
      sourceIds.add(source.sourceId);
    }

    if (!SOURCE_STATUSES.has(source.status)) errors.push(`${label}.status is not a supported source status.`);
    if (!isOptionalHttpsUrl(source.landingPageUrl)) errors.push(`${label}.landingPageUrl must be HTTPS or null.`);
    if (source.accessUrl !== null && typeof source.accessUrl !== 'string') {
      errors.push(`${label}.accessUrl must be a string or null.`);
    } else if (typeof source.accessUrl === 'string' &&
      !source.accessUrl.startsWith('/') &&
      !source.accessUrl.startsWith('src/') &&
      !source.accessUrl.startsWith('public/') &&
      !isOptionalHttpsUrl(source.accessUrl)) {
      errors.push(`${label}.accessUrl must be HTTPS, a repository-relative path under src/ or public/, or null.`);
    }

    if (!source.license || typeof source.license !== 'object' || Array.isArray(source.license)) {
      errors.push(`${label}.license must be an object.`);
    } else {
      if (typeof source.license.name !== 'string' || source.license.name.trim() === '') {
        errors.push(`${label}.license.name must describe the known or unknown license.`);
      }
      if (!isOptionalHttpsUrl(source.license.url)) errors.push(`${label}.license.url must be HTTPS or null.`);
      for (const field of LICENSE_BOOLEAN_FIELDS) {
        if (source.license[field] !== null && typeof source.license[field] !== 'boolean') {
          errors.push(`${label}.license.${field} must be boolean or null.`);
        }
      }
    }

    for (const field of ['geographicCoverage', 'qualityNotes', 'knownLimitations', 'verificationEvidence']) {
      if (!Array.isArray(source[field]) || source[field].some((item) => typeof item !== 'string')) {
        errors.push(`${label}.${field} must be an array of strings.`);
      }
    }

    if (typeof source.integrationStatus !== 'string' || source.integrationStatus.trim() === '') {
      errors.push(`${label}.integrationStatus must be a non-empty string.`);
    }

    if (source.status !== 'UNVERIFIED' && source.status !== 'UNAVAILABLE') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(source.lastVerifiedAt || '')) {
        errors.push(`${label}.lastVerifiedAt must be an ISO date for a verified source.`);
      }
      if (!Array.isArray(source.verificationEvidence) || source.verificationEvidence.length === 0) {
        errors.push(`${label}.verificationEvidence is required for a source not marked UNVERIFIED or UNAVAILABLE.`);
      }
    }
  });

  return errors;
}

async function runValidation() {
  const registryPath = new URL('../src/data/sources.json', import.meta.url);
  const registry = JSON.parse(await readFile(registryPath, 'utf8'));
  const errors = validateSourceRegistry(registry);
  if (errors.length > 0) {
    console.error(`Source registry validation failed:\n- ${errors.join('\n- ')}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Source registry valid (${registry.sources.length} entries).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runValidation().catch((error) => {
    console.error(`Source registry validation failed: ${error.message}`);
    process.exitCode = 1;
  });
}