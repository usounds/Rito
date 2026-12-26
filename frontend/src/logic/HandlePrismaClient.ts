import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from '../generated/contract.d';
import json from '../generated/contract.json' with { type: 'json' };
import pg from 'pg';
import { or, not } from '@prisma/orm-postgres/orm-client';
import { databasePoolOptions } from './databasePoolOptions';

function connect() {
  const pool = new pg.Pool(databasePoolOptions(process.env.DATABASE_URL));
  pool.on('error', error => console.error('Idle PostgreSQL connection error', error.message));
  const db = postgres({ contract: contractFromJson<Contract>(json), pg: pool });
  return { db, pool };
}

const globals = globalThis as typeof globalThis & { ritoDb?: ReturnType<typeof connect> };
const connection = globals.ritoDb ?? connect();
if (process.env.NODE_ENV !== 'production') globals.ritoDb = connection;
export const { db, pool } = connection;
export const models = db.orm.public;

export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, '\\$&');
}

const detailed = models.Bookmark.include('comments').include('tags', t => t.include('tag'));

export type SearchFilters = {
  did?: string;
  dids?: string[];
  handles: string[];
  excludeHandles: string[];
  tags: string[];
  excludeTags: string[];
};

function filtered(filters: SearchFilters) {
  const { did, dids, handles, excludeHandles, tags, excludeTags } = filters;
  let query = models.Bookmark.where(b => b.subject.neq(''));
  if (did) query = query.where({ did });
  else if (dids) query = query.where(b => b.did.in(dids));
  if (handles.length) query = query.where(b => b.handle.in(handles));
  if (excludeHandles.length) query = query.where(b => b.handle.notIn(excludeHandles));
  for (const tag of tags) {
    query = query.where(b => b.tags.some(t => t.tag.some(a => a.name.ilike(escapeLike(tag)))));
  }
  for (const tag of excludeTags) {
    query = query.where(b => not(b.tags.some(t => t.tag.some(a => a.name.ilike(escapeLike(tag))))));
  }
  return query;
}

export const prisma = {
  socialGraph: {
    following: (observerDid: string) => models.SocialGraph.where({ observerDid, _type: 'follow' }).select('targetDid').all(),
    followers: (targetDid: string) => models.SocialGraph.where({ targetDid, _type: 'follow' }).select('observerDid').all(),
  },
  bookmarkTag: {
    counts: (uris: string[]) => models.BookmarkTag.where(t => t.bookmark_uri.in(uris))
      .groupBy('tag_id').aggregate(a => ({ count: a.count() })),
    totals: (ids: number[]) => models.BookmarkTag.where(t => t.tag_id.in(ids))
      .groupBy('tag_id').aggregate(a => ({ count: a.count() })),
  },
  tag: {
    names: (ids: number[]) => models.Tag.where(t => t.id.in(ids)).all(),
  },
  bookmark: {
    search: async (filters: SearchFilters, order: 'created_at' | 'indexed_at', take: number, skip: number) =>
      filtered(filters).orderBy(b => b[order].desc()).limit(take).offset(skip)
        .include('comments').include('tags', t => t.include('tag')).all(),
    count: async (filters: SearchFilters) => (await filtered(filters).aggregate(a => ({ total: a.count() }))).total,
    recentTags: () => models.Bookmark.orderBy(b => b.indexed_at.desc()).limit(80)
      .include('tags', t => t.include('tag')).all(),
    matchingUris: (actors: string[], tags: string[]) => {
      const base = models.Bookmark.select('uri');
      let q = base.with(c => actors.length > 0 && c.where(b => or(
        b.did.in(actors.filter(a => a.startsWith('did:'))),
        b.handle.in(actors.filter(a => !a.startsWith('did:'))),
      )));
      for (const name of tags) q = q.where(b => b.tags.some(t => t.tag.some({ name })));
      return q.all();
    },
    list: (where: { did?: string; handle?: string; uri?: string; subject?: string }) =>
      detailed.where(where).orderBy(b => b.indexed_at.desc()).all(),
    latest: () => models.Bookmark.orderBy(b => b.indexed_at.desc()).limit(10)
      .include('comments').include('tags').all(),
    subjects: (variants: string[], prefixes: string[]) => models.Bookmark
      .where(b => or(b.subject.in(variants), ...prefixes.map(url => b.subject.like(escapeLike(url) + '%'))))
      .select('uri', 'subject').all(),
    category: (category: string, take: number, skip = 0) => detailed
      .where(b => category === 'general' ? or(b.category.eq(category), b.category.isNull()) : b.category.eq(category))
      .orderBy(b => b.created_at.desc()).limit(take).offset(skip).all(),
    async discover() {
      // DB 内で時刻を比較し、マイクロ秒精度と同時刻の投稿を保持する。
      const { rows } = await pool.query<{ uri: string }>(`
        SELECT b.uri FROM "Bookmark" b
        JOIN (SELECT did, max(created_at) AS created_at FROM "Bookmark" GROUP BY did) latest
          USING (did, created_at)
        ORDER BY created_at DESC, did, uri DESC LIMIT 12`);
      return detailed.where(b => b.uri.in(rows.map(row => row.uri)))
        .orderBy([b => b.created_at.desc(), b => b.did.asc(), b => b.uri.desc()]).all();
    },
    liked: (subjects: string[]) => detailed.where(b => or(b.uri.in(subjects), b.subject.in(subjects))).all(),
  },
  like: {
    byActor: (did: string) => models.Like.where({ did }).orderBy(l => l.created_at.desc()).all(),
    subjects: (targets: string[]) => models.Like.where(l => l.subject.in(targets)).select('subject', 'aturi').all(),
  },
  userDidHandle: {
    byHandle: (handle: string) => models.UserDidHandle.where({ handle }).first(),
    preferences: (did: string) => models.UserDidHandle.where({ did }).select('unblur_moderation_categories').first(),
    save: (did: string, categories: string[]) => models.UserDidHandle.upsert({
      create: { did, unblur_moderation_categories: categories },
      update: { unblur_moderation_categories: categories },
    }),
  },
  postToBookmark: {
    get: (sub: string) => models.PostToBookmark.where({ sub }).first(),
    save: (sub: string, lang: string) => models.PostToBookmark.upsert({ create: { sub, lang }, update: { lang } }),
    remove: (sub: string) => models.PostToBookmark.where({ sub }).deleteAll(),
  },
  jetstreamIndex: {
    current: () => models.JetstreamIndex.where({ service: 'rito' }).first(),
  },
};
