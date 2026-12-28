import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookmarkRecord, CommitDeleteEvent, CommitPutEvent } from '../types.js';
import type { BlueRitoFeedLike, BlueRitoServiceSchema } from '../lexicons/index.js';

const mocks = vi.hoisted(() => {
    const query = {
        where: vi.fn(), include: vi.fn(), with: vi.fn(), select: vi.fn(), all: vi.fn(),
        first: vi.fn(), upsert: vi.fn(), create: vi.fn(), updateAll: vi.fn(),
        deleteAll: vi.fn(), deleteAndCount: vi.fn(),
    };
    return {
        query, saveComment: vi.fn(), saveTag: vi.fn(), moderation: vi.fn(), classify: vi.fn(),
        putRecord: vi.fn(), restore: vi.fn(), profile: vi.fn(),
        logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    };
});

vi.mock('../db.js', () => ({
    prisma: Object.fromEntries(['UserDidHandle', 'Bookmark', 'Comment', 'BookmarkTag', 'Like', 'Resolver', 'PostToBookmark'].map(name => [name, mocks.query])),
    saveComment: mocks.saveComment, saveTag: mocks.saveTag,
}));
vi.mock('../services/contentAnalysis.js', () => ({ checkModeration: mocks.moderation, classifyCategory: mocks.classify }));
vi.mock('../lib/HandleOauthClientNode.js', () => ({ client: { restore: mocks.restore } }));
vi.mock('../logger.js', () => ({ default: mocks.logger }));
vi.mock('@atproto/api', () => ({ Agent: class { com = { atproto: { repo: { putRecord: mocks.putRecord } } }; } }));
vi.mock('@atcute/client', () => ({ Client: class { get = mocks.profile; }, simpleFetchHandler: vi.fn() }));

import { upsertBookmark, deleteBookmark, queueUnclassifiedBookmarkAnalysis } from '../handlers/bookmark.js';
import { upsertLike, deleteLike } from '../handlers/like.js';
import { upsertPost } from '../handlers/post.js';
import { upsertResolver, deleteResolver } from '../handlers/resolver.js';
import { analysisQueue, enqueueTask, mainQueue } from '../runtime/queues.js';

const did = 'did:plc:alice';
const subject = 'https://alice.example/';
const fetchMock = vi.fn();
const response = (data: unknown, status = 200) => Response.json(data, { status });
const put = <T>(collection: string, record: T, rkey = 'abc'): CommitPutEvent<T> => ({
    did, seq: 1, kind: 'commit', commit: { operation: 'create', collection, rkey, rev: '1', cid: 'cid', record },
});
const del = (collection: string): CommitDeleteEvent => ({
    did, seq: 1, kind: 'commit', commit: { operation: 'delete', collection, rkey: 'abc', rev: '1' },
});

beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    for (const method of ['where', 'include', 'with', 'select'] as const) mocks.query[method].mockReturnValue(mocks.query);
    mocks.query.all.mockResolvedValue([]);
    mocks.moderation.mockResolvedValue([]);
    mocks.classify.mockResolvedValue('technology');
    mocks.saveTag.mockResolvedValue({ id: 2 });
    fetchMock.mockResolvedValue(response({ alsoKnownAs: ['at://alice.example'] }));
});

afterEach(async () => {
    await analysisQueue.onIdle();
    await mainQueue.onIdle();
    vi.unstubAllGlobals();
});

describe('bookmark events', () => {
    const record: BookmarkRecord = { $type: 'blue.rito.feed.bookmark', subject, tags: ['tag', 'verified', ' '], comments: [{ lang: 'ja', title: 'Title', comment: 'Comment' }], ogpTitle: 'Title', createdAt: '2025-01-01T00:00:00Z' };
    it('saves verified bookmarks, replaces stale tags and analyzes comments', async () => {
        mocks.query.all.mockResolvedValueOnce([{ tag_id: 1 }]);
        mocks.saveTag.mockResolvedValueOnce({ id: 2 }).mockResolvedValueOnce({ id: 3 });
        mocks.moderation.mockResolvedValue(['violence']);
        await upsertBookmark(put('blue.rito.feed.bookmark', record));
        await analysisQueue.onIdle();
        expect(mocks.saveTag.mock.calls).toEqual([['tag'], ['Verified']]);
        expect(mocks.saveComment).toHaveBeenCalledWith(expect.objectContaining({ lang: 'ja', comment: 'Comment' }));
        expect(mocks.query.deleteAll).toHaveBeenCalledTimes(2);
        expect(mocks.query.create).toHaveBeenCalledTimes(2);
        expect(mocks.query.updateAll).toHaveBeenCalledWith({ category: 'technology', moderation_result: 'violence' });
    });
    it('handles unavailable handle and failed tag upsert', async () => {
        fetchMock.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(response({}, 503));
        mocks.saveTag.mockRejectedValueOnce(new Error('tag failure'));
        await upsertBookmark(put('blue.rito.feed.bookmark', { ...record, subject: 'invalid' }));
        await analysisQueue.onIdle();
        expect(mocks.query.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: { did, handle: 'no handle' } }));
        expect(mocks.logger.error).toHaveBeenCalledWith(expect.stringContaining('Tag upsert failed'));
        expect(mocks.query.updateAll).toHaveBeenCalledWith({ category: 'technology', moderation_result: null });
    });
    it('recovers unclassified bookmarks and prioritizes Japanese comments', async () => {
        mocks.query.all.mockResolvedValueOnce([{ uri: 'at://bookmark', tags: [{ tag: { name: 'tech' } }], comments: [{ id: 1, lang: 'en', comment: 'English' }, { id: 2, lang: 'ja', comment: 'Japanese' }] }]);
        await queueUnclassifiedBookmarkAnalysis();
        await analysisQueue.onIdle();
        expect(mocks.classify).toHaveBeenCalledWith('', '', 'Japanese', ['tech']);
        expect(mocks.query.updateAll).toHaveBeenCalledTimes(3);
    });
    it('handles recovery without comments and logs failed analysis', async () => {
        mocks.query.all.mockResolvedValueOnce([{ uri: 'at://bookmark', tags: [], comments: [] }]);
        mocks.classify.mockRejectedValueOnce(new Error('analysis'));
        await queueUnclassifiedBookmarkAnalysis();
        await analysisQueue.onIdle();
        expect(mocks.classify).toHaveBeenCalledWith('', '', '', []);
        expect(mocks.logger.error).toHaveBeenCalledWith(expect.stringContaining('Recovery analysis failed'));
    });
    it('logs write and analysis failures without rejecting event processing', async () => {
        mocks.query.upsert.mockRejectedValueOnce(new Error('db'));
        await upsertBookmark(put('blue.rito.feed.bookmark', record));
        expect(mocks.logger.error).toHaveBeenCalledWith(expect.stringContaining('Error in upsert'));
        mocks.moderation.mockRejectedValueOnce(new Error('analysis'));
        await upsertBookmark(put('blue.rito.feed.bookmark', { ...record, comments: [], tags: [] }));
        await analysisQueue.onIdle();
        expect(mocks.logger.error).toHaveBeenCalledWith(expect.stringContaining('Async analysis failed'));
    });
    it('deletes by record URI and handles database failures', async () => {
        await deleteBookmark(del('blue.rito.feed.bookmark'));
        expect(mocks.query.where).toHaveBeenCalledWith({ uri: `at://${did}/blue.rito.feed.bookmark/abc` });
        mocks.query.deleteAndCount.mockRejectedValueOnce(new Error('db'));
        await deleteBookmark(del('blue.rito.feed.bookmark'));
        expect(mocks.logger.error).toHaveBeenCalled();
    });
});

describe('like events', () => {
    it.each(['at://post', { uri: 'at://post' }])('persists subject %j and deletes the like', async subjectValue => {
        const record = { $type: 'blue.rito.feed.like', subject: subjectValue, createdAt: '2025-01-01T00:00:00Z' } as unknown as BlueRitoFeedLike.Main;
        await upsertLike(put('blue.rito.feed.like', record));
        expect(mocks.query.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ subject: 'at://post', did }) }));
        await deleteLike(del('blue.rito.feed.like'));
        expect(mocks.query.deleteAndCount).toHaveBeenCalled();
    });
    it('logs failures', async () => {
        mocks.query.upsert.mockRejectedValueOnce(new Error('db'));
        mocks.query.deleteAndCount.mockRejectedValueOnce(new Error('db'));
        await upsertLike(put<BlueRitoFeedLike.Main>('blue.rito.feed.like', { $type: 'blue.rito.feed.like', subject: 'at://post', createdAt: '2025-01-01' }));
        await deleteLike(del('blue.rito.feed.like'));
        expect(mocks.logger.error).toHaveBeenCalledTimes(2);
    });
});

describe('post events', () => {
    const record = { $type: 'app.bsky.feed.post', text: 'Hello #rito.blue', facets: [{ features: [{ $type: 'app.bsky.richtext.facet#tag', tag: 'rito.blue' }, { $type: 'app.bsky.richtext.facet#tag', tag: 'tech' }] }], embed: { $type: 'app.bsky.embed.external', external: { uri: subject, description: 'Embed' } } };
    function prepare(domainBlocked = false) {
        mocks.query.first.mockResolvedValueOnce({ lang: 'en' }).mockResolvedValueOnce(null);
        fetchMock.mockResolvedValueOnce(response({ alsoKnownAs: ['at://alice.example'] })).mockResolvedValueOnce(response({ result: domainBlocked })).mockResolvedValueOnce(response({ result: { ogTitle: 'Title', ogDescription: 'Description', ogImage: [{ url: 'image' }] } }));
    }
    it('creates a bookmark using the post key and external embed', async () => {
        prepare();
        await upsertPost(put('app.bsky.feed.post', record));
        expect(mocks.putRecord).toHaveBeenCalledWith(expect.objectContaining({ repo: did, rkey: 'abc', record: expect.objectContaining({ subject, ogpDescription: 'Embed', tags: ['tech'], comments: [{ lang: 'en', title: 'Title', comment: 'Hello' }] }) }));
    });
    it.each([null, {}, { ...record, facets: [] }, { ...record, via: 'Rito' }, { ...record, embed: undefined }])('ignores ineligible records %j', async value => {
        await upsertPost(put('app.bsky.feed.post', value));
        expect(mocks.putRecord).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
    });
    it('skips blocked domains and existing bookmarks', async () => {
        prepare(true);
        await upsertPost(put('app.bsky.feed.post', record));
        expect(mocks.putRecord).not.toHaveBeenCalled();
        fetchMock.mockReset(); mocks.query.first.mockReset();
        prepare(); mocks.query.first.mockReset().mockResolvedValueOnce({}).mockResolvedValueOnce({ uri: 'existing' });
        await upsertPost(put('app.bsky.feed.post', record));
        expect(mocks.putRecord).not.toHaveBeenCalled();
    });
    it('falls back when OGP or handle resolution fails', async () => {
        fetchMock.mockReset().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(response({}, 503)).mockResolvedValueOnce(response({ result: false })).mockRejectedValueOnce(new Error('ogp'));
        mocks.query.first.mockResolvedValueOnce({}).mockResolvedValueOnce(null);
        await upsertPost(put('app.bsky.feed.post', record));
        expect(mocks.putRecord).toHaveBeenCalledWith(expect.objectContaining({ record: expect.objectContaining({ ogpTitle: '', comments: [{ lang: 'ja', title: '', comment: 'Hello' }] }) }));
    });
    it('logs failures from storage', async () => {
        mocks.query.first.mockRejectedValueOnce(new Error('db'));
        await upsertPost(put('app.bsky.feed.post', record));
        expect(mocks.logger.error).toHaveBeenCalledWith(expect.stringContaining('Error in upsertPost'));
    });
});

describe('resolver events', () => {
    const record: BlueRitoServiceSchema.Main = { $type: 'blue.rito.service.schema', schema: 'at://schema' };
    const event = put('blue.rito.service.schema', record, 'example.alice.test');
    it('verifies DNS TXT records', async () => {
        fetchMock.mockResolvedValueOnce(response({ Answer: [{ data: `"${did}"` }] }));
        await upsertResolver(event);
        expect(mocks.query.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ did, verified: true }) }));
    });
    it('verifies handle when DNS is absent and falls back to public profile', async () => {
        fetchMock.mockResolvedValueOnce(response({ Answer: [] })).mockResolvedValueOnce(response({}));
        mocks.profile.mockResolvedValueOnce({ ok: true, data: { handle: 'alice.example' } });
        await upsertResolver(event);
        expect(mocks.profile).toHaveBeenCalled();
        expect(mocks.query.upsert).toHaveBeenCalled();
    });
    it('rejects mismatched handles and missing identifiers', async () => {
        fetchMock.mockRejectedValueOnce(new Error('DNS')).mockResolvedValueOnce(response({ alsoKnownAs: ['at://other.example'] }));
        await upsertResolver(event);
        await upsertResolver({ ...event, did: '' });
        expect(mocks.query.upsert).not.toHaveBeenCalled();
    });
    it('deletes resolvers and logs persistence failures', async () => {
        fetchMock.mockResolvedValueOnce(response({ Answer: [{ data: did }] }));
        mocks.query.upsert.mockRejectedValueOnce(new Error('db'));
        await upsertResolver(event);
        await deleteResolver(del('blue.rito.service.schema'));
        mocks.query.deleteAndCount.mockRejectedValueOnce(new Error('db'));
        await deleteResolver(del('blue.rito.service.schema'));
        expect(mocks.logger.error).toHaveBeenCalledTimes(2);
    });
});

it('runs queued tasks and reports rejected work', async () => {
    const task = vi.fn().mockRejectedValue(new Error('queue failed'));
    enqueueTask('main', mainQueue, task);
    await mainQueue.onIdle();
    expect(task).toHaveBeenCalled();
    expect(mocks.logger.error).toHaveBeenCalledWith('main queue task failed: queue failed');
});
