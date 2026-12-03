import type { ContractUsage } from '../types'

/** The rule a package broke, for a caller to branch on (the message names the rule and the path). */
export type UnpackRule
  = | 'compressed-size' | 'ratio' | 'gzip' | 'trailing-data' | 'tar' | 'entry-type' | 'mode'
    | 'path' | 'path-length' | 'depth' | 'duplicate' | 'entries' | 'file-size' | 'unpacked-size'
    | 'allowlist' | 'magic' | 'svg' | 'json' | 'missing' | 'digest' | 'manifest'

/** A file of a package, as the manifest lists it. */
interface PackageFile {
  /** Path inside the package, with `/` separators. */
  path: string
  size: number
  /** Lowercase hex SHA-256 of the file. */
  sha256: string
}

/** `<id>-<version>.manifest.json`: what a package holds. Informative; the `.tgz` digest is the trust anchor (ADR 0009, section 3). */
export interface PackageManifest {
  id: string
  name: string
  version: string
  contract: Pick<ContractUsage, 'declared' | 'used'>
  license: string
  /** Whether the package ships code (a slot component or `templates/`; SVG and CSS files in `slots/` are not code) (ADR 0009, section 4). */
  code: boolean
  files: PackageFile[]
  /** Sum of the file sizes. */
  size: number
  /** The `theme:check` result the package passed with. */
  check: { errors: 0, warnings: string[] }
}

/** What `unpackTheme` accepts besides the bytes. */
export interface UnpackOptions {
  /** The `sha256:<hex>` of the `.tgz` the caller pinned (the trust anchor); a different digest is refused before decompression. */
  digest: string
  /** The sibling manifest, as read. When given, every file is checked against it. */
  manifest?: string | Uint8Array
}

/** A package that passed every rule. */
export interface UnpackedTheme {
  /** The files by path, as unpacked from the one buffer that was verified. */
  files: Map<string, Uint8Array>
  /** Decided from the files, never from the manifest: `templates/`, a file in `slots/` that is not a declarative slot file, or a code file anywhere (`isCodePath`). */
  code: boolean
  /** `sha256:<hex>` of the `.tgz` bytes. */
  digest: string
  /** Sum of the file sizes. */
  size: number
}

/** Who stands behind a theme (ADR 0008, decision 7); `local` is a package added from a file, vouched for by nobody. */
export type ThemeTier = 'official' | 'verified' | 'community' | 'local'

/** How a package is obtained: from the registry, from a license server (#320, not implemented) or from a local file. */
export type ThemeDistribution = 'public' | 'licensed' | 'file'

/** What a pin names: one exact version of one theme and the digest of its `.tgz` (ADR 0009, section 2). */
export interface ThemePin {
  id: string
  version: string
  /** `sha256:<hex>` of the `.tgz`. */
  digest: string
}

/** One entry of `themes.lock.json`: a pin and what was known when it was resolved. */
export interface LockEntry extends Omit<ThemePin, 'id'> {
  /** The contract the package declares, as `major.minor`. */
  contract: string
  tier: ThemeTier
  distribution: ThemeDistribution
  /** Where the entry was resolved (`MICELIO_THEME_REGISTRY` at that time), so a lock keeps its meaning when the variable changes; `null` for a file. */
  registry: string | null
  /** Whether the package ships code (a slot component or `templates/`; SVG and CSS files in `slots/` are not code), which only an image built with it can run (ADR 0009, section 4). */
  code: boolean
}

/** The content of `themes.lock.json`, by theme id. */
export type ThemeLock = Record<string, LockEntry>

/** What a failed pull, lock or pin check was about, for a caller to branch on. */
export type RegistryFailure
  = | 'pin' | 'lock' | 'network' | 'registry' | 'size' | 'digest' | 'identity' | 'contract' | 'not-found' | 'unsupported'
    | 'attestation' | 'signature' | 'trust-root' | 'listing' | 'signer'

/** The signer identities a registry's attestations must come from, each matched whole (ADR 0009, section 3). */
export interface SignerIdentity {
  /** The OIDC issuer of the signing certificate. */
  issuer: string
  /** The subject alternative name of the workflow that signs packages. */
  packages: string
  /** The subject alternative name of the workflow that signs the index. */
  index: string
}

/** One version of a theme in the index. */
export interface IndexVersion {
  /** The `sha256:` digest of the `.tgz`, which is also the digest of the package artifact's layer. */
  digest: string
  /** The theme contract the version declares, as `major.minor`. */
  contract: string
  /** The SPDX id (or `LicenseRef-*`) from the package's `theme.json`. */
  license: string
  tier: Exclude<ThemeTier, 'local'>
  distribution: Exclude<ThemeDistribution, 'file'>
  /** `yanked` stays pullable for locks that pin it and is never resolved for a new range. */
  status: 'published' | 'yanked' | 'incompatible'
  /** Whether the package ships code (a slot component or `templates/`; SVG and CSS files in `slots/` are not code). */
  code: boolean
  /** The `sha256:` digest of the admission report attached to the package artifact as a referrer. */
  report?: string | undefined
  /** Why and when the version was yanked; present only with status `yanked`. */
  yank?: { reason: string, at: string } | undefined
  /** From which core, why and when the version was marked incompatible; present only with status `incompatible` (#314). Without it the version is incompatible with every core. */
  incompatible?: { core: string, reason: string, at: string } | undefined
}

/** The index: `themes[id].versions[version]`. */
export interface RegistryIndex {
  version: 1
  themes: Record<string, { versions: Record<string, IndexVersion> }>
}

/** The digest a signed statement must name. */
export interface BundleSubject {
  algorithm: 'sha256' | 'sha512'
  /** Lowercase hex. */
  hex: string
}

/** What `verifyBundle` checks a bundle against. */
export interface VerifyBundleOptions {
  subject: BundleSubject
  /** The exact subject alternative name of the signing certificate. */
  san: string
  /** The exact OIDC issuer of the signing certificate. */
  issuer: string
  /** The Sigstore trusted root to verify against; the one shipped with Micelio when not given. */
  root?: unknown
}

/** A function that verifies a bundle, so callers can be tested without real signatures. */
export type BundleVerifier = (bundle: Uint8Array, options: VerifyBundleOptions) => void

/** A theme version the index offers, resolved to what a lock entry needs. */
export interface ResolvedTheme extends ThemePin, Pick<LockEntry, 'contract' | 'tier' | 'distribution' | 'code'> {
  /** The registry the entry was resolved against, as set. */
  registry: string
  /** Newer versions in the range that were left out because the index marks them incompatible with this core, one sentence each (#314). */
  skipped: string[]
}

/** A package the registry served and whose attestation verified. */
export interface FetchedPackage {
  /** The `.tgz`, at most 2 MiB, whose sha256 equals the pin's digest. */
  data: Buffer
  /** The Sigstore bundle that vouches for it, to keep next to the package. */
  bundle: Buffer
}

/** The registry behind one interface, so a server, the static builder and the CLI share it. */
export interface ThemeRegistry {
  /** The highest published version of `id` that satisfies `range` (default `*`) and this core's contract. */
  resolve: (id: string, range?: string) => Promise<ResolvedTheme>
  /** The versions of `id` newer than `current` that this core can install, highest first. */
  newer: (id: string, current: string) => Promise<string[]>
  /**
   * What the index (read and verified first) says about the exact version a pin names, or `undefined` when it lists none or lists another digest.
   * A server reads the tier, the status and `code` of a pin before it downloads anything.
   */
  listed: (pin: ThemePin) => Promise<IndexVersion | undefined>
  /**
   * The package a pin names with its attestation, after the index lists it with the same digest and status `published`, or
   * `yanked` or `incompatible` when `locked` (the digest is this site's own pin), and the attestation verifies.
   */
  fetch: (pin: ThemePin, options?: { locked?: boolean }) => Promise<FetchedPackage>
  /** The whole index, read once per client after its signature verifies; a failed read is not kept, so the next call tries again. */
  index: () => Promise<RegistryIndex>
  /**
   * The bytes of the admission report that the index names by `digest` for theme `id`: the blob of the report referrer in the theme's repository, at most 1 MiB, whose sha256 is checked against `digest` before it is returned.
   *
   * @throws `RegistryError` (`registry`) when `digest` is not a sha256 digest, (`signer`) when no signer identity is known, and the failures of a blob read.
   */
  report: (id: string, digest: string) => Promise<Buffer>
  /** Verifies, with no network, the attestation bundle of a package that was kept (for example in the cache). */
  verify: (pin: ThemePin, bundle: Uint8Array) => void
}
