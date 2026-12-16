/**
 * @whatthechain/scoring/schemas: Zod schemas for every reference file format, parsers with
 * readable error paths, and adapters from parsed files to the scoring core's inputs.
 *
 * Inputs are plain data already decoded from YAML (YAML 1.2 core schema, so dates stay strings)
 * or JSON. Every `parseX(input, source?)` applies defaults and throws a SchemaError listing each
 * offending path, prefixed with `source` (for example the file name).
 */
import { bundleSchema } from './bundle.ts';
import { changesFileSchema } from './changes.ts';
import { committeeDocumentSchema, committeeFrontMatterSchema } from './committee.ts';
import { conflictEntrySchema } from './conflicts.ts';
import {
  countryCatalogueSchema,
  countryEventsFileSchema,
  countryFactsFileSchema,
  countryRowSchema,
  countrySharedRecordSchema,
} from './countries.ts';
import { parseWith } from './errors.ts';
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

export * from './adapters.ts';
export * from './bundle.ts';
export * from './changes.ts';
export * from './committee.ts';
export * from './conflicts.ts';
export * from './countries.ts';
export * from './errors.ts';
export * from './ids.ts';
export * from './json-schema.ts';
export * from './library.ts';
export * from './licences.ts';
export * from './links.ts';
export * from './method.ts';
export * from './offer.ts';
export * from './product.ts';
export * from './reasons.ts';
export * from './research.ts';
export * from './semver.ts';
export * from './translations.ts';
export * from './wording.ts';

export const parseMethodVersion = (input: unknown, source?: string) =>
  parseWith(methodVersionSchema, input, source);
export const parseCategory = (input: unknown, source?: string) =>
  parseWith(categorySchema, input, source);
export const parseCriterion = (input: unknown, source?: string) =>
  parseWith(criterionSchema, input, source);
export const parseWeights = (input: unknown, source?: string) =>
  parseWith(weightsSchema, input, source);
export const parseProduct = (input: unknown, source?: string) =>
  parseWith(productSchema, input, source);
export const parseEvidence = (input: unknown, source?: string) =>
  parseWith(evidenceFileSchema, input, source);
export const parseEvidenceItem = (input: unknown, source?: string) =>
  parseWith(evidenceItemSchema, input, source);
export const parseAssessment = (input: unknown, source?: string) =>
  parseWith(assessmentSchema, input, source);
export const parseSource = (input: unknown, source?: string) =>
  parseWith(sourceSchema, input, source);
export const parseConflictEntry = (input: unknown, source?: string) =>
  parseWith(conflictEntrySchema, input, source);
export const parseWordingList = (input: unknown, source?: string) =>
  parseWith(wordingListSchema, input, source);
export const parseMethodTranslations = (input: unknown, source?: string) =>
  parseWith(methodTranslationsSchema, input, source);
export const parseBundle = (input: unknown, source?: string) =>
  parseWith(bundleSchema, input, source);
export const parseChanges = (input: unknown, source?: string) =>
  parseWith(changesFileSchema, input, source);
export const parseCommitteeFrontMatter = (input: unknown, source?: string) =>
  parseWith(committeeFrontMatterSchema, input, source);
export const parseCommitteeDocument = (input: unknown, source?: string) =>
  parseWith(committeeDocumentSchema, input, source);
export const parseEvents = (input: unknown, source?: string) =>
  parseWith(eventsFileSchema, input, source);
export const parseMeasurementProtocol = (input: unknown, source?: string) =>
  parseWith(measurementProtocolSchema, input, source);
export const parseMeasurement = (input: unknown, source?: string) =>
  parseWith(measurementFileSchema, input, source);
export const parseOffer = (input: unknown, source?: string) =>
  parseWith(offerFileSchema, input, source);
export const parseTraffic = (input: unknown, source?: string) =>
  parseWith(trafficFileSchema, input, source);
export const parseCountryCatalogue = (input: unknown, source?: string) =>
  parseWith(countryCatalogueSchema, input, source);
export const parseCountryRow = (input: unknown, source?: string) =>
  parseWith(countryRowSchema, input, source);
export const parseCountryFacts = (input: unknown, source?: string) =>
  parseWith(countryFactsFileSchema, input, source);
export const parseCountryEvents = (input: unknown, source?: string) =>
  parseWith(countryEventsFileSchema, input, source);
export const parseCountrySharedRecord = (input: unknown, source?: string) =>
  parseWith(countrySharedRecordSchema, input, source);
export const parseLicenceRegimes = (input: unknown, source?: string) =>
  parseWith(licenceRegimesFileSchema, input, source);
export const parseLicenceServices = (input: unknown, source?: string) =>
  parseWith(licenceServicesFileSchema, input, source);
