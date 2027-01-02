import type { FeatureBadge, PageMedia, StrapiBadge, StrapiMediaFile, StrapiProject } from '../interfaces'

function mark(file: StrapiMediaFile): PageMedia {
  return { url: file.url, ...(file.width && { width: file.width }), ...(file.height && { height: file.height }) }
}

/** A badge without the fields the CMS left empty, and without the text of its mark, which is decorative beside the label. */
function badgeOf({ label, icon, customIcon, url }: StrapiBadge): FeatureBadge {
  return { label, ...(icon && { icon }), ...(customIcon && { customIcon: mark(customIcon) }), ...(url && { url }) }
}

/** The badges of a project, whichever shape stored them: its `badges` or, when it has none, the names of its `stack` as labels, which is what the CMS stored before it had badges. */
export function projectBadges({ badges, stack }: Pick<StrapiProject, 'badges' | 'stack'>): FeatureBadge[] {
  return badges?.length ? badges.map(badgeOf) : (stack ?? []).map(({ name }) => ({ label: name }))
}
