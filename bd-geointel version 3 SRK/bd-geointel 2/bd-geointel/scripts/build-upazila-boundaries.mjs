import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_URL = 'http://drip.plancomm.gov.bd/js/maps/map_data/upaz.js';
const DISTRICT_PATH = resolve(PROJECT_ROOT, 'src/data/bangladeshDistrictBoundaries.json');
const OUTPUT_DIRECTORY = resolve(PROJECT_ROOT, 'public/data/upazilas');
const MAPSHAPER_CLI = resolve(PROJECT_ROOT, 'node_modules/mapshaper/bin/mapshaper');
const MAX_SOURCE_BYTES = 12 * 1024 * 1024;

const NAME_VARIANTS = new Map([
  ['bogra', 'bogura'],
  ['comilla', 'cumilla'],
  ['chittagong', 'chattogram'],
  ['coxsbazar', 'coxsbazar']
]);

function normalizeJoinName(value) {
  const normalized = String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase('en')
    .replace(/[\s.'’_-]+/g, '');
  return NAME_VARIANTS.get(normalized) ?? normalized;
}

async function readResponseBodyLimited(response) {
  if (!response.ok) throw new Error(`Source request failed (${response.status}).`);
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_SOURCE_BYTES) {
    throw new Error(`Source response exceeds the ${MAX_SOURCE_BYTES} byte limit.`);
  }
  if (!response.body) throw new Error('Source response did not include a body.');

  const chunks = [];
  let byteLength = 0;
  for await (const chunk of response.body) {
    byteLength += chunk.byteLength;
    if (byteLength > MAX_SOURCE_BYTES) {
      throw new Error(`Source response exceeds the ${MAX_SOURCE_BYTES} byte limit.`);
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function parseWrappedCollection(sourceText) {
  const start = sourceText.indexOf('{');
  const end = sourceText.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Source does not contain a GeoJSON object.');

  const collection = JSON.parse(sourceText.slice(start, end + 1));
  if (collection?.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
    throw new Error('Source does not contain a GeoJSON FeatureCollection.');
  }
  return collection;
}

function findDistrictLookup(collection) {
  return new Map(collection.features.map((feature) => [
    String(feature.properties.dist_code),
    feature.properties
  ]));
}

function normalizeFeature(feature, districtByCode) {
  const source = feature?.properties ?? {};
  const districtCode = String(source.dist_code ?? '');
  const district = districtByCode.get(districtCode);
  const code = String(source.upaz_code ?? '');
  const name = String(source.upaz_name ?? '').trim();
  const districtName = String(source.dist_name ?? '').trim();

  if (!district) return { orphanDistrictCode: districtCode, code, name, districtName };
  if (!code || !name || !['Polygon', 'MultiPolygon'].includes(feature.geometry?.type)) {
    throw new Error(`Upazila ${code || '(missing code)'} has missing properties or invalid geometry.`);
  }

  return {
    type: 'Feature',
    id: code,
    geometry: feature.geometry,
    properties: {
      ...source,
      feature_id: `${districtCode}:${code}:${normalizeJoinName(name)}`,
      upazila_code: code,
      name_en: name,
      name_bn: source.upaz_name_bn ?? source.name_bn ?? null,
      district_code: districtCode,
      district_name: String(district.dist_name),
      division_name: String(district.div_name),
      source_district_name: districtName,
      division_code: String(source.div_code ?? '')
    }
  };
}

async function simplifyCollection(inputPath, outputPath) {
  const result = spawnSync(process.execPath, [
    MAPSHAPER_CLI,
    inputPath,
    '-simplify',
    '10%',
    'keep-shapes',
    '-o',
    'format=geojson',
    outputPath
  ], {
    cwd: PROJECT_ROOT,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Mapshaper simplification failed:\n${result.stderr || result.stdout}`);
  }
  return JSON.parse(await readFile(outputPath, 'utf8'));
}

async function writeGzipJson(path, value) {
  await writeFile(path, gzipSync(Buffer.from(`${JSON.stringify(value)}\n`), { level: 9 }));
}

async function loadSource() {
  const response = await fetch(SOURCE_URL, { signal: AbortSignal.timeout(25_000) });
  return parseWrappedCollection(await readResponseBodyLimited(response));
}

async function build() {
  const [source, districtCollection] = await Promise.all([
    loadSource(),
    readFile(DISTRICT_PATH, 'utf8').then(JSON.parse)
  ]);
  const districtByCode = findDistrictLookup(districtCollection);
  const normalized = source.features.map((feature) => normalizeFeature(feature, districtByCode));
  const orphaned = normalized.filter((feature) => feature.orphanDistrictCode);
  const invalidNames = normalized.filter((feature) => !feature.properties);
  if (orphaned.length > 0 || invalidNames.length > 0) {
    for (const feature of orphaned) {
      console.error(`Orphan upazila ${feature.code} "${feature.name}": district code ${feature.orphanDistrictCode} is not in the district layer.`);
    }
    for (const feature of invalidNames) {
      console.error(`Invalid upazila source feature ${feature.code}: "${feature.name}" → "${feature.districtName}".`);
    }
    throw new Error(`Join validation failed: ${orphaned.length} orphan(s), ${invalidNames.length} invalid feature(s).`);
  }

  const nameMismatches = [];
  for (const feature of normalized) {
    const sourceName = feature.properties.source_district_name;
    const joinedName = feature.properties.district_name;
    if (normalizeJoinName(sourceName) !== normalizeJoinName(joinedName)) {
      nameMismatches.push({ code: feature.properties.upazila_code, sourceName, joinedName });
    } else if (sourceName !== joinedName) {
      console.warn(`District spelling variant in upazila ${feature.properties.upazila_code}: "${sourceName}" → "${joinedName}".`);
    }
  }
  for (const mismatch of nameMismatches) {
    console.error(`District name mismatch in upazila ${mismatch.code}: "${mismatch.sourceName}" != "${mismatch.joinedName}".`);
  }
  if (nameMismatches.length > 0) {
    throw new Error(`Join validation failed: ${nameMismatches.length} district-name mismatch(es).`);
  }

  const featureIds = new Set(normalized.map(({ properties }) => properties.feature_id));
  if (featureIds.size !== normalized.length) {
    throw new Error('Source contains duplicate district/code/name combinations.');
  }
  const codeCounts = new Map();
  for (const { properties } of normalized) {
    codeCounts.set(properties.upazila_code, (codeCounts.get(properties.upazila_code) ?? 0) + 1);
  }
  const duplicateCodes = [...codeCounts].filter(([, count]) => count > 1);
  for (const [code, count] of duplicateCodes) {
    const names = normalized
      .filter(({ properties }) => properties.upazila_code === code)
      .map(({ properties }) => `${properties.name_en} (${properties.district_name})`)
      .join('; ');
    console.warn(`Duplicate source upazila code ${code} appears ${count} times: ${names}.`);
  }
  const joinedDistrictCodes = new Set(normalized.map(({ properties }) => properties.district_code));
  const uncoveredDistrictCodes = [...districtByCode.keys()]
    .filter((code) => !joinedDistrictCodes.has(code));
  if (uncoveredDistrictCodes.length > 0) {
    console.error(`Districts with no upazilas: ${uncoveredDistrictCodes.join(', ')}.`);
    throw new Error(`${uncoveredDistrictCodes.length} district(s) had no upazila features.`);
  }

  const temporaryDirectory = await mkdtemp(resolve(tmpdir(), 'bd-geointel-upazila-'));
  try {
    const fullPath = resolve(temporaryDirectory, 'upazilas-full.geojson');
    const simplifiedPath = resolve(temporaryDirectory, 'upazilas-simplified.geojson');
    const fullCollection = { type: 'FeatureCollection', features: normalized };
    await writeFile(fullPath, `${JSON.stringify(fullCollection)}\n`);
    const simplifiedCollection = await simplifyCollection(fullPath, simplifiedPath);
    const simplifiedByCode = new Map(simplifiedCollection.features.map((feature) => [
      String(feature.properties.feature_id),
      feature
    ]));
    if (simplifiedByCode.size !== normalized.length) {
      throw new Error('Simplification changed the number of upazila features.');
    }

    await mkdir(OUTPUT_DIRECTORY, { recursive: true });
    const manifest = {
      source: SOURCE_URL,
      retrievedAt: new Date().toISOString().slice(0, 10),
      sourceLicense: 'Unknown; not stated by the source publisher',
      authoritative: false,
      featureCount: normalized.length,
      districtCount: districtByCode.size,
      districts: [...districtByCode.entries()]
        .map(([code, district]) => ({
          district_code: code,
          district_name: String(district.dist_name),
          division_name: String(district.div_name),
          upazilas: normalized
            .filter(({ properties }) => properties.district_code === code)
            .map(({ properties }) => ({
              upazila_code: properties.upazila_code,
              feature_id: properties.feature_id,
              name_en: properties.name_en,
              name_bn: properties.name_bn
            }))
            .sort((left, right) => left.name_en.localeCompare(right.name_en, 'en'))
        }))
        .sort((left, right) => left.district_name.localeCompare(right.district_name, 'en'))
    };

    for (const district of manifest.districts) {
      const safeCode = district.district_code.replace(/[^a-zA-Z0-9_-]/g, '');
      if (!safeCode) throw new Error(`Unsafe district code: ${district.district_code}.`);
      const fullFeatures = normalized.filter(({ properties }) =>
        properties.district_code === district.district_code
      );
      const simplifiedFeatures = fullFeatures.map(({ properties }) => {
        const simplified = simplifiedByCode.get(properties.feature_id);
        if (!simplified) throw new Error(`Simplified geometry missing upazila ${properties.upazila_code}.`);
        return { ...simplified, properties };
      });

      const metadata = {
        district_code: district.district_code,
        district_name: district.district_name,
        feature_count: fullFeatures.length
      };
      await Promise.all([
        writeGzipJson(resolve(OUTPUT_DIRECTORY, `${safeCode}.simplified.json.gz`), {
          ...metadata,
          type: 'FeatureCollection',
          features: simplifiedFeatures
        }),
        writeGzipJson(resolve(OUTPUT_DIRECTORY, `${safeCode}.full.json.gz`), {
          ...metadata,
          type: 'FeatureCollection',
          features: fullFeatures
        })
      ]);
    }
    await writeGzipJson(resolve(OUTPUT_DIRECTORY, 'manifest.json.gz'), manifest);

    const generatedNames = new Set([
      'manifest.json.gz',
      ...manifest.districts.flatMap(({ district_code }) => {
        const safeCode = district_code.replace(/[^a-zA-Z0-9_-]/g, '');
        return [`${safeCode}.simplified.json.gz`, `${safeCode}.full.json.gz`];
      })
    ]);
    for (const file of await readdir(OUTPUT_DIRECTORY)) {
      if (file.endsWith('.json.gz') && !generatedNames.has(file)) {
        await rm(resolve(OUTPUT_DIRECTORY, file));
      }
    }

    console.log(`Validated ${normalized.length} upazila features (${featureIds.size} unique internal IDs) across ${joinedDistrictCodes.size} districts.`);
    console.log(`Duplicate source upazila codes: ${duplicateCodes.length}.`);
    console.log(`District code orphans: ${orphaned.length}; district name mismatches: ${nameMismatches.length}.`);
    console.log(`Built ${manifest.districts.length} simplified/full district shard pairs and one manifest in ${basename(OUTPUT_DIRECTORY)}.`);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

build().catch((error) => {
  console.error(`Upazila boundary build failed: ${error.message}`);
  process.exitCode = 1;
});
