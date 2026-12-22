import type { z } from 'zod'
import type { AdmissionReportSchema } from './report'

/** An admission report as `theme:admit report` writes it. */
export type AdmissionReport = z.infer<typeof AdmissionReportSchema>

/** A file that fills a slot without a component, as the report lists it. */
export type AdmissionDeclarativeSlot = NonNullable<AdmissionReport['theme']['declarativeSlots']>[number]
