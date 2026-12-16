import { z } from 'zod';
import { checkUniqueIds, kebabIdSchema, sourceIdSchema, textSchema } from './ids.ts';
import { type Entities, partialDateSchema, periodFirstDay, periodLastDay } from './research.ts';
import { TRANSLATION_LANGUAGES, TRANSLATION_STATES } from './translations.ts';

/*
 * The licence catalogue (PP-M4 of the platform; licences/README.md): the display names of the
 * regimes a contracting entity's licences name (`licences/regimes.yaml`) and of the regulated
 * activities a licence covers (`licences/services.yaml`), in English, German and Spanish. The
 * research desk writes the labels and the founder approves them (`state`); only approved labels
 * reach readers. A release carries the catalogue in `library.licences`, and every
 * `licences[].regime` and `licences[].services` id of a product names an entry of it.
 */

/**
 * What an entry in a regime's register means: an `authorisation` to carry on the business (MiCA,
 * BitLicense, VARA), a `registration` with a supervisor (FCA, AUSTRAC), or a `register-entry` that
 * authorises nothing (Poland's Register of Virtual Currency Activities). A reader sees each in its
 * own words, never all as "licence".
 */
export const LICENCE_KINDS = ['authorisation', 'registration', 'register-entry'] as const;
export type LicenceKind = (typeof LICENCE_KINDS)[number];

/** `official`: the regulator's or the law's own term; `desk`: the research desk's translation. */
export const LABEL_TRANSLATIONS = ['official', 'desk'] as const;

/** The service families: the ten crypto-asset services of MiCA, and the other regimes' types. */
export const SERVICE_FAMILIES = ['mica', 'other'] as const;

/** The jurisdiction of a regime: an ISO 3166-1 code, `EU`, or an ISO 3166-2 subdivision. */
export const REGIME_JURISDICTION = /^(?:[A-Z]{2}|[A-Z]{2}-[A-Z0-9]{1,3})$/;

/** An ISO 3166-2 subdivision (`US-TX`, `AE-DU`). */
export const SUBDIVISION = /^[A-Z]{2}-[A-Z0-9]{1,3}$/;

const perLanguage = <T extends z.ZodType>(value: T) =>
  z.strictObject(
    Object.fromEntries(TRANSLATION_LANGUAGES.map((language) => [language, value])) as Record<
      (typeof TRANSLATION_LANGUAGES)[number],
      T
    >,
  );

const labelFields = {
  /** The full name in each language. */
  label: perLanguage(textSchema),
  /** The desk's short name for chips and table cells. */
  short_label: perLanguage(textSchema),
  translation: perLanguage(z.enum(LABEL_TRANSLATIONS)),
  /** Where a language's term comes from another source than `source`. */
  label_sources: z
    .strictObject(
      Object.fromEntries(
        TRANSLATION_LANGUAGES.map((language) => [language, sourceIdSchema.optional()]),
      ) as Record<(typeof TRANSLATION_LANGUAGES)[number], z.ZodOptional<typeof sourceIdSchema>>,
    )
    .optional(),
  state: z.enum(TRANSLATION_STATES),
};

export const licenceRegimeSchema = z
  .strictObject({
    id: kebabIdSchema,
    jurisdiction: z
      .string()
      .regex(REGIME_JURISDICTION, { error: 'must be an ISO 3166 code, EU, or a subdivision' }),
    kind: z.enum(LICENCE_KINDS),
    /** When the regime began to apply, where an official source says so. */
    from: partialDateSchema.optional(),
    /** When it ended (a legacy regime), where an official source says so; never guessed. */
    until: partialDateSchema.optional(),
    ...labelFields,
    /** The law or register page the term is taken from. */
    source: sourceIdSchema,
  })
  .superRefine((regime, ctx) => {
    if (
      regime.from !== undefined &&
      regime.until !== undefined &&
      periodFirstDay(regime.from) > periodLastDay(regime.until)
    ) {
      ctx.addIssue({ code: 'custom', message: 'from is after until', path: ['until'] });
    }
  });

export const licenceServiceSchema = z.strictObject({
  id: kebabIdSchema,
  /** `mica`: a crypto-asset service of Art. 3(1)(16) MiCA; `other`: another regime's type. */
  regime: z.enum(SERVICE_FAMILIES),
  /** The article that lists the service ("Art. 3(1)(16)(a) Regulation (EU) 2023/1114"). */
  article: textSchema.optional(),
  /** The article that defines it. */
  defined_in: textSchema.optional(),
  ...labelFields,
  /** Optional: the desk's own labels of other regimes' types cite none. */
  source: sourceIdSchema.optional(),
});

export const licenceRegimesFileSchema = z
  .strictObject({ regimes: z.array(licenceRegimeSchema).min(1) })
  .superRefine((file, ctx) => checkUniqueIds(file.regimes, ctx, ['regimes']))
  .meta({ title: 'Licence regimes', description: 'licences/regimes.yaml' });

export const licenceServicesFileSchema = z
  .strictObject({ services: z.array(licenceServiceSchema).min(1) })
  .superRefine((file, ctx) => checkUniqueIds(file.services, ctx, ['services']))
  .meta({ title: 'Licence services', description: 'licences/services.yaml' });

/** The catalogue in a bundle (`library.licences`): both files, entries in file order. */
export const licenceCatalogueSchema = z
  .strictObject({
    regimes: z.array(licenceRegimeSchema),
    services: z.array(licenceServiceSchema),
  })
  .superRefine((catalogue, ctx) => {
    checkUniqueIds(catalogue.regimes, ctx, ['regimes']);
    checkUniqueIds(catalogue.services, ctx, ['services']);
  });

export type LicenceRegime = z.infer<typeof licenceRegimeSchema>;
export type LicenceService = z.infer<typeof licenceServiceSchema>;
export type LicenceCatalogue = z.infer<typeof licenceCatalogueSchema>;
export type LicenceRegimesFile = z.infer<typeof licenceRegimesFileSchema>;
export type LicenceServicesFile = z.infer<typeof licenceServicesFileSchema>;

/** The source ids a catalogue entry cites, with their path inside its file. */
export function catalogueSourceRefs(
  entries: readonly (LicenceRegime | LicenceService)[],
  key: 'regimes' | 'services',
): { readonly id: string; readonly path: readonly PropertyKey[] }[] {
  return entries.flatMap((entry, index) => [
    ...(entry.source === undefined ? [] : [{ id: entry.source, path: [key, index, 'source'] }]),
    ...Object.entries(entry.label_sources ?? {}).flatMap(([language, id]) =>
      id === undefined ? [] : [{ id, path: [key, index, 'label_sources', language] }],
    ),
  ]);
}

/** A MiCA regime (`mica`, `mica-art60-notification`): its licences list the MiCA services. */
export const isMicaRegime = (id: string): boolean => id === 'mica' || id.startsWith('mica-');

export interface CatalogueIssue {
  readonly level: 'error' | 'warning';
  readonly path: readonly PropertyKey[];
  readonly message: string;
}

/**
 * The licences of an `entities` block against the catalogue: every regime and service is in it, a
 * MiCA licence lists MiCA services and any other licence the other types, a subdivision belongs to
 * its regime's country, and a licence's `since` within its regime's `from` and `until` (a
 * warning: a licence may be dated by the register's entry, not the regime's start).
 */
export function licenceCatalogueIssues(
  entities: Entities | undefined,
  catalogue: Pick<LicenceCatalogue, 'regimes' | 'services'>,
): CatalogueIssue[] {
  const regimes = new Map(catalogue.regimes.map((regime) => [regime.id, regime]));
  const services = new Map(catalogue.services.map((service) => [service.id, service]));
  const out: CatalogueIssue[] = [];
  (entities?.contracting ?? []).forEach((entry, e) => {
    (entry.licences ?? []).forEach((licence, l) => {
      const at = ['entities', 'contracting', e, 'licences', l];
      const regime = regimes.get(licence.regime);
      if (regime === undefined) {
        out.push({
          level: 'error',
          path: [...at, 'regime'],
          message: `regime ${JSON.stringify(licence.regime)} is not in licences/regimes.yaml`,
        });
      }
      const family = isMicaRegime(licence.regime) ? 'mica' : 'other';
      (licence.services ?? []).forEach((id, s) => {
        const service = services.get(id);
        if (service === undefined) {
          out.push({
            level: 'error',
            path: [...at, 'services', s],
            message: `service ${JSON.stringify(id)} is not in licences/services.yaml`,
          });
        } else if (service.regime !== family) {
          out.push({
            level: 'error',
            path: [...at, 'services', s],
            message:
              family === 'mica'
                ? `a MiCA licence lists MiCA services; ${JSON.stringify(id)} is another regime's`
                : `${JSON.stringify(id)} is a MiCA service, and ${JSON.stringify(licence.regime)} is not a MiCA regime`,
          });
        }
      });
      if (regime === undefined) return;
      if (licence.subdivision !== undefined) {
        if (regime.jurisdiction === 'EU' || !/^[A-Z]{2}$/.test(regime.jurisdiction)) {
          out.push({
            level: 'error',
            path: [...at, 'subdivision'],
            message: `only under a regime of one country; ${regime.id} is ${regime.jurisdiction}`,
          });
        } else if (!licence.subdivision.startsWith(`${regime.jurisdiction}-`)) {
          out.push({
            level: 'error',
            path: [...at, 'subdivision'],
            message: `must be a subdivision of ${regime.jurisdiction}`,
          });
        }
      }
      if (licence.since !== undefined) {
        const before =
          regime.from !== undefined && periodLastDay(licence.since) < periodFirstDay(regime.from);
        const after =
          regime.until !== undefined && periodFirstDay(licence.since) > periodLastDay(regime.until);
        if (before || after) {
          out.push({
            level: 'warning',
            path: [...at, 'since'],
            message: `${licence.since} is outside the regime ${regime.id} (${regime.from ?? '…'} to ${regime.until ?? '…'})`,
          });
        }
      }
    });
  });
  return out;
}
