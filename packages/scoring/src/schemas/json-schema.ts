import { z } from 'zod';
import { bundleSchema } from './bundle.ts';
import { changesFileSchema } from './changes.ts';
import { committeeFrontMatterSchema } from './committee.ts';
import { conflictEntrySchema } from './conflicts.ts';
import {
  countryCatalogueSchema,
  countryEventsFileSchema,
  countryFactsFileSchema,
  countryRowSchema,
  countrySharedRecordSchema,
} from './countries.ts';
import { sourceSchema } from './library.ts';
import { licenceRegimesFileSchema, licenceServicesFileSchema } from './licences.ts';
import { categorySchema, criterionSchema, methodVersionSchema, weightsSchema } from './method.ts';
import { offerFileSchema } from './offer.ts';
import {
  assessmentSchema,
  evidenceFileSchema,
  evidenceItemSchema,
  productSchema,
} from './product.ts';
import {
  eventsFileSchema,
  measurementFileSchema,
  measurementProtocolSchema,
  trafficFileSchema,
} from './research.ts';
import { methodTranslationsSchema } from './translations.ts';
import { wordingListSchema } from './wording.ts';

/** Every published file format, by the name of its JSON Schema file (`schemas/<name>.schema.json`). */
export const FILE_SCHEMAS = {
  assessment: assessmentSchema,
  bundle: bundleSchema,
  category: categorySchema,
  changes: changesFileSchema,
  'committee-front-matter': committeeFrontMatterSchema,
  'conflict-entry': conflictEntrySchema,
  'country-catalogue': countryCatalogueSchema,
  'country-events': countryEventsFileSchema,
  'country-facts': countryFactsFileSchema,
  'country-row': countryRowSchema,
  'country-shared-record': countrySharedRecordSchema,
  criterion: criterionSchema,
  events: eventsFileSchema,
  evidence: evidenceFileSchema,
  'evidence-item': evidenceItemSchema,
  'licence-regimes': licenceRegimesFileSchema,
  'licence-services': licenceServicesFileSchema,
  measurement: measurementFileSchema,
  'measurement-protocol': measurementProtocolSchema,
  'method-translations': methodTranslationsSchema,
  'method-version': methodVersionSchema,
  offer: offerFileSchema,
  product: productSchema,
  source: sourceSchema,
  traffic: trafficFileSchema,
  weights: weightsSchema,
  'wording-list': wordingListSchema,
} as const satisfies Record<string, z.ZodType>;

export type FileSchemaName = keyof typeof FILE_SCHEMAS;

/**
 * JSON Schema (draft 2020-12) of one file format, describing the input as written in YAML/JSON
 * (fields with defaults are optional). Cross-field rules that JSON Schema cannot express (unique
 * ids, sums, id/date agreement) are enforced by the Zod parsers only.
 */
export function toJsonSchema(name: FileSchemaName): Record<string, unknown> {
  const { $schema, title, description, ...rest } = z.toJSONSchema(FILE_SCHEMAS[name], {
    target: 'draft-2020-12',
    io: 'input',
    unrepresentable: 'throw',
    reused: 'inline',
    cycles: 'throw',
  });
  // Header first: $schema, title, description, then the body in schema definition order.
  return { $schema, title, description, ...rest };
}

/** File name → file content, for every schema: two-space JSON with a trailing newline. */
export function renderJsonSchemas(): Map<string, string> {
  const files = new Map<string, string>();
  for (const name of Object.keys(FILE_SCHEMAS).sort() as FileSchemaName[]) {
    files.set(`${name}.schema.json`, `${JSON.stringify(toJsonSchema(name), null, 2)}\n`);
  }
  return files;
}
