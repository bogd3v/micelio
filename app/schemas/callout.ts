import { z } from 'zod'
import type { CalloutSection, StrapiCallout } from '~/interfaces'
import { optionResponseShape } from './blockOptions'
import { responseSchema } from './response'

const calloutKind = z.enum(['note', 'tip', 'warning', 'danger'])

/** The `callout` block of an article (`shared.callout`). */
export const calloutBlockSchema = responseSchema<StrapiCallout>()(
  z.strictObject({
    id: z.int(),
    __component: z.literal('shared.callout'),
    blockId: z.string().nullish(),
    ...optionResponseShape('shared.callout'),
    kind: calloutKind.nullish(),
    title: z.string().nullish(),
    body: z.string().nullish(),
    icon: z.string().nullish(),
    html: z.string().optional(),
  }).meta({ id: 'CalloutBlock', description: 'A note, a tip or a warning: its kind, an optional title, the Markdown of its text as stored with its sanitized HTML, and the name of its icon, the default one of the kind when none is stored.' }),
)

/** The `callout` block of a page. */
export const calloutSectionSchema = responseSchema<CalloutSection>()(
  z.strictObject({
    __component: z.literal('shared.callout'),
    ...optionResponseShape('shared.callout'),
    blockId: z.string().optional(),
    kind: calloutKind,
    title: z.string().optional(),
    html: z.string().meta({ description: 'Sanitized HTML of the Markdown body.' }),
    icon: z.string().meta({ description: 'The name of an icon of the catalogue, drawn as decoration: the default one of the kind when the editor chose none.' }),
  }).meta({ id: 'CalloutSection', description: 'The `callout` block in a page: a note, a tip or a warning that stands out from the text, as in an article.' }),
)
