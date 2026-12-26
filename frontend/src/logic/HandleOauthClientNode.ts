// HandleOauthClientNode.ts
import { NodeOAuthClient, NodeSavedState, NodeSavedSession } from '@atproto/oauth-client-node'
import { JoseKey } from '@atproto/jwk-jose'
import { models } from '@/logic/HandlePrismaClient'
import { SCOPE, ALL_SCOPES } from "@/type/OauthConstants"
export { verifySignedDid } from './signedDid'

export async function getOAuthClient() {
  const key1 = await JoseKey.fromImportable(process.env.OAUTH_PRIVATE_JWK || '', 'key1')

  const stateStore = {
    async set(key: string, internalState: NodeSavedState) {
      await models.NodeOAuthState.upsert({ create: { key, state: JSON.stringify(internalState) }, update: { state: JSON.stringify(internalState) } })
    },
    async get(key: string) {
      const record = await models.NodeOAuthState.where({ key }).first()
      if (!record) return undefined
      try {
        return JSON.parse(record.state) as NodeSavedState
      } catch {
        return undefined
      }
    },
    async del(key: string) {
      await models.NodeOAuthState.where({ key }).deleteFirst().catch(() => { })
    },
  }

  const sessionStore = {
    async set(sub: string, session: NodeSavedSession) {
      await models.NodeOAuthSession.upsert({ create: { key: sub, session: JSON.stringify(session), updatedAt: new Date() }, update: { updatedAt: new Date(), session: JSON.stringify(session) } })
    },
    async get(sub: string) {
      const record = await models.NodeOAuthSession.where({ key: sub }).first()
      if (!record) return undefined
      try {
        return JSON.parse(record.session) as NodeSavedSession
      } catch {
        return undefined
      }
    },
    async del(sub: string) {
      await models.NodeOAuthSession.where({ key: sub }).deleteFirst().catch(() => { })
    },
  }

  return new NodeOAuthClient({
    clientMetadata: {
      client_id: `${process.env.NEXT_PUBLIC_URL}/api/client-metadata.json`,
      client_name: 'Rito',
      client_uri: `${process.env.NEXT_PUBLIC_URL}`,
      logo_uri: `${process.env.NEXT_PUBLIC_URL}/favicon.ico`,
      tos_uri: `${process.env.NEXT_PUBLIC_URL}/tos`,
      policy_uri: `${process.env.NEXT_PUBLIC_URL}/privacy`,
      redirect_uris: [`${process.env.NEXT_PUBLIC_URL}/api/oauth/callback`],
      grant_types: ['authorization_code', 'refresh_token'],
      scope: ALL_SCOPES.join(" "),
      response_types: ['code'],
      application_type: 'web',
      token_endpoint_auth_method: 'private_key_jwt',
      token_endpoint_auth_signing_alg: 'RS256',
      dpop_bound_access_tokens: true,
      jwks_uri: `${process.env.NEXT_PUBLIC_URL}/api/jwks.json`,
    },
    keyset: [key1],
    stateStore,
    sessionStore,
    requestLock: async (_key, fn) => await fn(),
  })
}
