import { describe, expect, it } from 'vitest'
import { cmsEnvironment, describedImage, digestFrom, pinnedImage, secret } from '../scripts/contract/lib.mjs'

// The variables of the CMS's environment that the suite reads (scripts/contract/lib.mjs has no types)
interface CmsSecrets {
  APP_KEYS: string
  API_TOKEN_SALT: string
  ADMIN_JWT_SECRET: string
  TRANSFER_TOKEN_SALT: string
  JWT_SECRET: string
  ENCRYPTION_KEY: string
  DATABASE_PASSWORD: string
  NODE_ENV: string
}

const DIGEST = `sha256:${'ab'.repeat(32)}`

describe('digestFrom', () => {
  it('reads the Digest line of `docker buildx imagetools inspect`', () => {
    const output = `Name:      ghcr.io/example/cms:latest\nMediaType: application/vnd.oci.image.index.v1+json\nDigest:    ${DIGEST}\n\nManifests:\n  Digest:    sha256:${'cd'.repeat(32)}\n`
    expect(digestFrom(output)).toBe(DIGEST)
  })

  it('answers null when there is no digest', () => {
    expect(digestFrom('ERROR: not found')).toBeNull()
    expect(digestFrom('Digest: sha256:short')).toBeNull()
  })
})

describe('pinnedImage', () => {
  it('replaces the tag with the digest', () => {
    expect(pinnedImage('ghcr.io/example/cms:latest', DIGEST)).toBe(`ghcr.io/example/cms@${DIGEST}`)
  })

  it('keeps a reference without a tag and the registry port', () => {
    expect(pinnedImage('ghcr.io/example/cms', DIGEST)).toBe(`ghcr.io/example/cms@${DIGEST}`)
    expect(pinnedImage('localhost:5000/cms:1.2', DIGEST)).toBe(`localhost:5000/cms@${DIGEST}`)
  })

  it('keeps a reference that already has a digest', () => {
    expect(pinnedImage(`ghcr.io/example/cms@${DIGEST}`, `sha256:${'ef'.repeat(32)}`)).toBe(`ghcr.io/example/cms@${DIGEST}`)
  })
})

describe('describedImage', () => {
  it('names the tag the run was given and the digest it ran', () => {
    expect(describedImage('ghcr.io/example/cms:edge', `ghcr.io/example/cms@${DIGEST}`)).toBe(`ghcr.io/example/cms:edge (ghcr.io/example/cms@${DIGEST})`)
  })

  it('names a reference once when it ran as it is', () => {
    expect(describedImage('cms:local', 'cms:local')).toBe('cms:local')
    expect(describedImage(`ghcr.io/example/cms@${DIGEST}`, `ghcr.io/example/cms@${DIGEST}`)).toBe(`ghcr.io/example/cms@${DIGEST}`)
  })
})

// The CMS stops in production when a secret has fewer than 32 characters, so each run must clear that bar, whatever the random bytes are
const CMS_MIN_SECRET_LENGTH = 32
const RUNS = 200

describe('secret', () => {
  it('is random, and safe to put in an environment file', () => {
    expect(secret()).not.toBe(secret())
    expect(secret(48)).toMatch(/^[A-Za-z0-9]+$/)
  })

  it('is as long as its bytes say, 48 characters by default, in every run', () => {
    for (let run = 0; run < RUNS; run++) {
      expect(secret()).toHaveLength(48)
      expect(secret(48)).toHaveLength(96)
      expect(secret(16)).toHaveLength(CMS_MIN_SECRET_LENGTH)
    }
  })
})

describe('cmsEnvironment', () => {
  const environment = cmsEnvironment({ databaseHost: 'db', databasePassword: 'pw', frontendToken: 'token', cmsUrl: 'http://127.0.0.1:1347', frontendUrl: 'http://127.0.0.1:3270' })

  it('points the CMS at Postgres, turns the demo seed on and hands over the frontend token', () => {
    expect(environment).toMatchObject({ DATABASE_CLIENT: 'postgres', DATABASE_HOST: 'db', DATABASE_PASSWORD: 'pw', MICELIO_DEMO: 'true', FRONTEND_API_TOKEN: 'token', URL: 'http://127.0.0.1:1347', FRONTEND_URL: 'http://127.0.0.1:3270' })
  })

  it('generates four app keys and distinct salts and secrets for each run', () => {
    expect(environment.APP_KEYS.split(',')).toHaveLength(4)
    const salts = [environment.API_TOKEN_SALT, environment.ADMIN_JWT_SECRET, environment.TRANSFER_TOKEN_SALT, environment.JWT_SECRET, environment.ENCRYPTION_KEY]
    expect(new Set(salts).size).toBe(salts.length)
    expect(cmsEnvironment({ databaseHost: 'db', databasePassword: 'pw', frontendToken: 'token', cmsUrl: 'u', frontendUrl: 'f' }).JWT_SECRET).not.toBe(environment.JWT_SECRET)
  })

  it('gives the CMS secrets it accepts in production: 32 characters or more, in 200 runs', () => {
    for (let run = 0; run < RUNS; run++) {
      const databasePassword = secret()
      const environmentOfRun: CmsSecrets = cmsEnvironment({ databaseHost: 'db', databasePassword, frontendToken: secret(48), cmsUrl: 'u', frontendUrl: 'f' })
      const { APP_KEYS, API_TOKEN_SALT, ADMIN_JWT_SECRET, TRANSFER_TOKEN_SALT, JWT_SECRET, ENCRYPTION_KEY, DATABASE_PASSWORD, NODE_ENV } = environmentOfRun
      expect(NODE_ENV).toBe('production')
      expect(APP_KEYS.split(',')).toHaveLength(4)
      for (const value of [...APP_KEYS.split(','), API_TOKEN_SALT, ADMIN_JWT_SECRET, TRANSFER_TOKEN_SALT, JWT_SECRET, ENCRYPTION_KEY]) {
        expect(value.length).toBeGreaterThanOrEqual(CMS_MIN_SECRET_LENGTH)
      }
      expect(DATABASE_PASSWORD).toBe(databasePassword)
      expect(DATABASE_PASSWORD).not.toBe('strapi')
    }
  })
})
