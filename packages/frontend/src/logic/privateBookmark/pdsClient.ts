import { PrivateBookmarkItem, SpaceCapabilityResult } from './types';

const SPACE_TYPE = 'blue.rito.space.bookmark';
const COLLECTION = 'blue.rito.private.feed.bookmark';
const SPACE_KEY = 'self';

export function getSpaceUri(did: string): string {
  return `at:space/${did}/${SPACE_TYPE}/${SPACE_KEY}`;
}

export function getRecordUri(did: string, rkey: string): string {
  return `at:space/${did}/${SPACE_TYPE}/${SPACE_KEY}/${did}/${COLLECTION}/${rkey}`;
}

const ACCOUNT_ERROR_CODES = new Set(['RepoTakendown', 'RepoDeactivated', 'AccountTakedown', 'AccountDeactivated']);
const NEEDS_SPACE_ERROR_CODES = new Set(['SpaceNotFound', 'SpaceDeleted']);
const NEEDS_AUTH_ERROR_CODES = new Set(['ScopeMissingError', 'AuthRequired', 'ExpiredToken']);
const UNSUPPORTED_ERROR_CODES = new Set(['MethodNotImplemented', 'MethodNotFound', 'XRPCNotSupported', 'PdsNotSupported']);

function classifySpaceError(httpStatus: number, error: unknown): SpaceCapabilityResult['status'] {
  const code = typeof error === 'string' ? error : '';
  if (ACCOUNT_ERROR_CODES.has(code)) return 'error';
  if (NEEDS_SPACE_ERROR_CODES.has(code)) return 'needs_space';
  if (httpStatus === 401 || httpStatus === 403 || NEEDS_AUTH_ERROR_CODES.has(code)) return 'needs_auth';
  if (httpStatus === 404 || httpStatus === 501 || UNSUPPORTED_ERROR_CODES.has(code)) return 'unsupported';
  return 'error';
}

async function fetchSpaceEndpoint(
  path: string,
  spaceUri: string,
): Promise<{ failure: SpaceCapabilityResult | null; data: Record<string, unknown> }> {
  const res = await fetch(path, { cache: 'no-store', headers: { 'Cache-Control': 'no-store' } });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const status = classifySpaceError(res.status, data.error);
    const errorCode = typeof data.error === 'string' && data.error ? data.error : res.status;
    const message = typeof data.message === 'string' && data.message
      ? data.message
      : `PDS returned ${errorCode}`;
    return { failure: { status, spaceUri, message }, data };
  }
  return { failure: null, data };
}

function isSelfOnlyMemberPolicy(policy: Record<string, unknown> | undefined): boolean {
  if (policy?.$type !== 'com.atproto.memberspace.policy') return false;
  const flags = [policy.publicRead, policy.publicWrite, policy.publishPolicy, policy.publishMembers];
  return flags.every((flag) => flag === undefined || flag === false) && policy.allowedApps === undefined;
}

function isValidSelfMember(member: unknown, did: string): boolean {
  if (!member || typeof member !== 'object') return false;
  const candidate = member as { did?: unknown; read?: unknown; write?: unknown };
  return candidate.did === did && typeof candidate.read === 'boolean' && typeof candidate.write === 'boolean';
}

function hasOnlySelfMembers(members: unknown, did: string): boolean {
  return Array.isArray(members) && members.every((member) => isValidSelfMember(member, did));
}

async function verifySelfOnlyMembers(spaceUri: string, did: string): Promise<SpaceCapabilityResult | null> {
  let cursor: string | undefined;
  const seen = new Set<string>();
  while (true) {
    const params = new URLSearchParams({ space: spaceUri, limit: '100' });
    if (cursor) params.set('cursor', cursor);
    const page = await fetchSpaceEndpoint(`/xrpc/com.atproto.memberspace.listMembers?${params}`, spaceUri);
    if (page.failure) return page.failure;
    if (!hasOnlySelfMembers(page.data.members, did)) {
      return { status: 'error', spaceUri, message: 'Private bookmark members could not be verified' };
    }
    const nextCursor = page.data.cursor;
    if (!nextCursor) return null;
    if (typeof nextCursor !== 'string' || seen.has(nextCursor)) {
      return { status: 'error', spaceUri, message: 'Invalid member pagination' };
    }
    seen.add(nextCursor);
    cursor = nextCursor;
  }
}

/**
 * Check if the user's PDS supports com.atproto.space.* and if the bookmark space exists.
 */
export async function checkSpaceCapability(did: string): Promise<SpaceCapabilityResult> {
  const spaceUri = getSpaceUri(did);
  try {
    const space = await fetchSpaceEndpoint(`/xrpc/com.atproto.space.getSpace?space=${encodeURIComponent(spaceUri)}`, spaceUri);
    if (space.failure) return space.failure;

    const policy = space.data.policy as Record<string, unknown> | undefined;
    const personal = policy?.$type === 'com.atproto.personalspace.policy';
    const migrated = isSelfOnlyMemberPolicy(policy);
    if (space.data.space !== spaceUri || (!personal && !migrated)) {
      return { status: 'error', spaceUri, message: 'Private bookmark access policy could not be verified' };
    }

    if (migrated) {
      const memberFailure = await verifySelfOnlyMembers(spaceUri, did);
      if (memberFailure) return memberFailure;
    }

    const records = await fetchSpaceEndpoint(
      `/xrpc/com.atproto.space.listRecords?${new URLSearchParams({ space: spaceUri, repo: did, collection: COLLECTION, limit: '1' })}`,
      spaceUri,
    );
    if (records.failure) return records.failure;
    return { status: 'ready', spaceUri };
  } catch {
    return { status: 'error', spaceUri, message: 'Unable to check PDS space capability' };
  }
}

/**
 * Initiate Step-up OAuth authorization for private bookmark space
 */
export async function requestPrivateAuthorization(returnTo?: string): Promise<void> {
  const targetReturnTo = returnTo || (typeof window !== 'undefined' ? window.location.href : '/my/bookmark');
  const csrf = await fetch('/api/csrf').then((r) => r.json());
  const res = await fetch('/api/oauth/authorize-private', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      returnTo: targetReturnTo,
      csrf: csrf.csrfToken,
    }),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const err = data.error || data.message || `HTTP ${res.status}`;
    throw new Error(err);
  }

  const { url } = await res.json();
  if (typeof url !== 'string') {
    throw new TypeError('Invalid authorization URL');
  }
  if (typeof window !== 'undefined') {
    const parsed = new URL(url, window.location.origin);
    const isLocalDevHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (
      (parsed.protocol !== 'https:' && !isLocalDevHttp) ||
      parsed.username ||
      parsed.password
    ) {
      throw new Error('Unsafe redirect URL');
    }
    window.location.assign(parsed.href);
  }
}

async function getCsrfToken(): Promise<string> {
  try {
    const res = await fetch('/api/csrf');
    const data = await res.json();
    return data.csrfToken || '';
  } catch {
    return '';
  }
}

/**
 * Initialize self-only space on user's PDS
 */
export async function initializeSpace(did: string): Promise<{ success: boolean; error?: string }> {
  try {
    const csrfToken = await getCsrfToken();
    const res = await fetch('/xrpc/com.atproto.space.createSpace', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        spaceType: SPACE_TYPE,
        skey: SPACE_KEY,
        policy: { $type: 'com.atproto.personalspace.policy' },
      }),
    });

    if (res.ok) {
      const capability = await checkSpaceCapability(did);
      return { success: capability.status === 'ready', error: capability.message };
    }

    const data = await res.json().catch(() => ({}));
    if (data.error === 'SpaceAlreadyExists') {
      const capability = await checkSpaceCapability(did);
      return { success: capability.status === 'ready', error: capability.message };
    }

    return { success: false, error: data.message || `Failed to create space (${res.status})` };
  } catch (err: unknown) {
    return { success: false, error: (err instanceof Error ? err.message : '') || 'Network error initializing space' };
  }
}

/**
 * Delete the current user's private bookmark space from their PDS.
 */
export async function deletePrivateBookmarkSpace(did: string): Promise<{ success: boolean; error?: string }> {
  try {
    const csrfToken = await getCsrfToken();
    const res = await fetch('/xrpc/com.atproto.space.deleteSpace', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        space: getSpaceUri(did),
      }),
    });

    if (res.ok) {
      return { success: true };
    }

    const data = await res.json().catch(() => ({}));
    if (data.error === 'SpaceNotFound' || data.error === 'SpaceDeleted') {
      return { success: true };
    }

    return { success: false, error: data.message || `Failed to delete space (${res.status})` };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error deleting space',
    };
  }
}

/**
 * List private bookmark records from user PDS space
 */
export async function listPrivateBookmarks(
  did: string,
  cursor?: string | null,
  limit = 30
): Promise<{ bookmarks: PrivateBookmarkItem[]; cursor: string | null; error?: string }> {
  const spaceUri = getSpaceUri(did);
  const params = new URLSearchParams({
    space: spaceUri,
    collection: COLLECTION,
    repo: did,
    limit: String(limit),
  });
  if (cursor) {
    params.set('cursor', cursor);
  }

  try {
    const res = await fetch(`/xrpc/com.atproto.space.listRecords?${params.toString()}`, {
      method: 'GET',
      headers: {
        'Cache-Control': 'no-store',
      },
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { bookmarks: [], cursor: null, error: errData.message || `Failed to fetch private bookmarks (${res.status})` };
    }

    type RawSpaceRecord = {
      uri?: string;
      cid?: string;
      rkey?: string;
      value?: {
        subject?: string;
        comments?: PrivateBookmarkItem['comments'];
        tags?: string[];
        ogpTitle?: string;
        ogpDescription?: string;
        ogpImage?: string;
        createdAt?: string;
      };
    };

    const data = await res.json();
    const records: RawSpaceRecord[] = Array.isArray(data.records) ? data.records : [];
    const nextCursor = data.cursor || null;

    const bookmarks: PrivateBookmarkItem[] = records.map((item) => {
      const val = item.value || {};
      const rkey = (item.uri ? item.uri.split('/').pop() : item.rkey) || '';
      return {
        uri: item.uri || getRecordUri(did, rkey),
        cid: item.cid,
        rkey,
        subject: val.subject || '',
        comments: val.comments || [],
        tags: val.tags || [],
        ogpTitle: val.ogpTitle,
        ogpDescription: val.ogpDescription,
        ogpImage: val.ogpImage,
        createdAt: val.createdAt || new Date().toISOString(),
      };
    });

    return { bookmarks, cursor: nextCursor };
  } catch (err: unknown) {
    return { bookmarks: [], cursor: null, error: (err instanceof Error ? err.message : '') || 'Failed to list records' };
  }
}

/**
 * Get a single private bookmark record from user PDS space
 */
export async function getPrivateBookmarkRecord(
  did: string,
  rkey: string
): Promise<{ bookmark: PrivateBookmarkItem | null; error?: string }> {
  const spaceUri = getSpaceUri(did);
  const params = new URLSearchParams({
    space: spaceUri,
    collection: COLLECTION,
    repo: did,
    rkey,
  });

  try {
    const res = await fetch(`/xrpc/com.atproto.space.getRecord?${params.toString()}`, {
      method: 'GET',
      headers: {
        'Cache-Control': 'no-store',
      },
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { bookmark: null, error: errData.message || `Failed to fetch record (${res.status})` };
    }

    const data = await res.json();
    const val = data.value || {};
    const recordRkey = data.uri ? data.uri.split('/').pop() : rkey;

    return {
      bookmark: {
        uri: data.uri || getRecordUri(did, recordRkey),
        cid: data.cid,
        rkey: recordRkey,
        subject: val.subject || '',
        comments: val.comments || [],
        tags: val.tags || [],
        ogpTitle: val.ogpTitle,
        ogpDescription: val.ogpDescription,
        ogpImage: val.ogpImage,
        createdAt: val.createdAt || new Date().toISOString(),
      },
    };
  } catch (err: unknown) {
    return { bookmark: null, error: (err instanceof Error ? err.message : '') || 'Network error fetching record' };
  }
}

/**
 * Create a new private bookmark record
 */
export async function createPrivateBookmarkRecord(
  did: string,
  record: {
    subject: string;
    comments: { lang: 'ja' | 'en'; title: string; comment?: string }[];
    tags: string[];
    ogpTitle?: string;
    ogpDescription?: string;
    ogpImage?: string;
    createdAt?: string;
  },
  rkey?: string
): Promise<{ success: boolean; uri?: string; rkey?: string; error?: string }> {
  const spaceUri = getSpaceUri(did);
  const targetRkey = rkey || (await import('@atcute/tid')).now();
  const endpoint = rkey ? '/xrpc/com.atproto.space.putRecord' : '/xrpc/com.atproto.space.createRecord';
  try {
    const csrfToken = await getCsrfToken();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        space: spaceUri,
        collection: COLLECTION,
        repo: did,
        rkey: targetRkey,
        record: {
          $type: COLLECTION,
          subject: record.subject,
          comments: record.comments,
          tags: record.tags.length > 0 ? record.tags : undefined,
          ogpTitle: record.ogpTitle || undefined,
          ogpDescription: record.ogpDescription || undefined,
          ogpImage: record.ogpImage || undefined,
          createdAt: record.createdAt || new Date().toISOString(),
        },
      }),
    });

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        success: true,
        uri: data.uri || getRecordUri(did, targetRkey),
        rkey: targetRkey,
      };
    }

    const errData = await res.json().catch(() => ({}));
    return {
      success: false,
      error: errData.message || errData.error || `Failed to create private bookmark (${res.status})`,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: (err instanceof Error ? err.message : '') || 'Network error creating private bookmark',
    };
  }
}

/**
 * Delete a private bookmark record
 */
export async function deletePrivateBookmarkRecord(
  did: string,
  rkey: string
): Promise<{ success: boolean; error?: string }> {
  const spaceUri = getSpaceUri(did);
  try {
    const csrfToken = await getCsrfToken();
    const res = await fetch('/xrpc/com.atproto.space.deleteRecord', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        space: spaceUri,
        collection: COLLECTION,
        rkey,
        repo: did,
      }),
    });

    if (res.ok) {
      return { success: true };
    }
    const data = await res.json().catch(() => ({}));
    return { success: false, error: data.message || `Failed to delete record (${res.status})` };
  } catch (err: unknown) {
    return { success: false, error: (err instanceof Error ? err.message : '') || 'Network error deleting record' };
  }
}
