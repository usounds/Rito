/**
 * Database service module for Rito backend.
 * This module wraps Prisma operations for better testability.
 */

import 'dotenv/config';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './generated/contract.d.js';
import json from './generated/contract.json' with { type: 'json' };
import * as pg from "pg";
import pLimit from "p-limit";
import logger from './logger.js';
import { shouldUseDatabaseSsl } from './databaseSsl.js';

// Export the PLimit instance for external use
export const dbLimit = pLimit(5);

const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: shouldUseDatabaseSsl(process.env.DATABASE_URL) ? { rejectUnauthorized: false } : false
});
pool.on('error', error => logger.error(error.message));
const db = postgres({ contract: contractFromJson<Contract>(json), pg: pool });
export const prisma = db.orm.public;

export async function closeDatabase() {
    await db.close();
    await pool.end();
}

// Tag.name と Comment の複合キーは主キーではないため、競合対象を明示する。
export async function saveTag(name: string) {
    const result = await pool.query<{ id: number; name: string }>(
        'INSERT INTO "Tag" (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id, name',
        [name],
    );
    return result.rows[0];
}

export async function saveComment(data: CommentUpsertData) {
    await pool.query(
        `INSERT INTO "Comment" (bookmark_uri, lang, title, comment, moderation_result)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (bookmark_uri, lang) DO UPDATE SET
           title = COALESCE(EXCLUDED.title, "Comment".title),
           comment = COALESCE(EXCLUDED.comment, "Comment".comment),
           moderation_result = EXCLUDED.moderation_result`,
        [data.bookmarkUri, data.lang, data.title, data.comment, data.moderationResult],
    );
}

/**
 * Load cursor from JetstreamIndex
 */
export async function loadCursor(epochUsToDateTime: (cursor: string | number) => string): Promise<string> {
    try {
        const indexRecord = await prisma.JetstreamIndex.where({ service: 'rito' }).first();
        if (indexRecord && indexRecord.index) {
            const rawIndex = indexRecord.index;
            const cursorVal = rawIndex.includes(':') ? rawIndex.split(':')[0] : rawIndex;
            logger.info(`Cursor from DB: ${cursorVal} (${epochUsToDateTime(cursorVal)})`);
            return cursorVal;
        } else {
            const nowUs = (Date.now() * 1000).toString();
            logger.info(`No DB cursor found, using current time: ${nowUs} (${epochUsToDateTime(nowUs)})`);
            return nowUs;
        }
    } catch (err) {
        logger.error(`Failed to load cursor from DB: ${err}`);
        return (Date.now() * 1000).toString();
    }
}

/**
 * Upsert cursor to JetstreamIndex
 */
export async function upsertCursor(currentCursor: string): Promise<void> {
    await prisma.JetstreamIndex.upsert({
        update: { index: currentCursor },
        create: { service: 'rito', index: currentCursor },
    });
}

/**
 * Upsert user DID to handle mapping
 */
export async function upsertUserDidHandle(did: string, handle: string): Promise<void> {
    await dbLimit(() =>
        prisma.UserDidHandle.upsert({
            update: { handle },
            create: { did, handle },
        })
    );
}

/**
 * Upsert bookmark record
 */
export interface BookmarkUpsertData {
    uri: string;
    did: string;
    subject: string;
    ogpTitle?: string;
    ogpDescription?: string;
    ogpImage?: string;
    moderationResult: string | null;
    handle: string;
    category?: string | null;
    createdAt?: Date;
}

export async function upsertBookmarkRecord(data: BookmarkUpsertData): Promise<void> {
    await dbLimit(() =>
        prisma.Bookmark.upsert({
            update: {
                subject: data.subject,
                ogp_title: data.ogpTitle,
                ogp_description: data.ogpDescription,
                ogp_image: data.ogpImage,
                moderation_result: data.moderationResult,
                handle: data.handle,
                category: data.category,
                indexed_at: new Date(),
            },
            create: {
                uri: data.uri,
                did: data.did,
                subject: data.subject,
                ogp_title: data.ogpTitle,
                ogp_description: data.ogpDescription,
                ogp_image: data.ogpImage,
                moderation_result: data.moderationResult,
                handle: data.handle,
                category: data.category,
                created_at: data.createdAt ?? new Date(),
                indexed_at: new Date(),
            },
        })
    );
}

/**
 * Upsert comment record
 */
export interface CommentUpsertData {
    bookmarkUri: string;
    lang: string;
    title?: string;
    comment?: string;
    moderationResult: string | null;
}

export async function upsertComment(data: CommentUpsertData): Promise<void> {
    await dbLimit(() =>
        saveComment(data)
    );
}

/**
 * Delete comments not in the given language list
 */
export async function deleteCommentsNotInLangs(bookmarkUri: string, langs: string[]): Promise<void> {
    await prisma.Comment.where({ bookmark_uri: bookmarkUri })
        .with(q => langs.length > 0 && q.where(c => c.lang.notIn(langs))).deleteAll();
}

/**
 * Upsert tag
 */
export async function safeUpsertTag(name: string): Promise<{ id: number; name: string } | null> {
    try {
        return await dbLimit(() =>
            saveTag(name)
        );
    } catch (err) {
        console.error(`Tag upsert failed for "${name}":`, err);
        return null;
    }
}

/**
 * Get existing tag IDs for a bookmark
 */
export async function getBookmarkTagIds(bookmarkUri: string): Promise<number[]> {
    const tags = await prisma.BookmarkTag.where({ bookmark_uri: bookmarkUri }).select('tag_id').all();
    return tags.map((r: { tag_id: number }) => r.tag_id);
}

/**
 * Delete bookmark tags by IDs
 */
export async function deleteBookmarkTags(bookmarkUri: string, tagIds: number[]): Promise<void> {
    await dbLimit(() =>
        prisma.BookmarkTag.where({ bookmark_uri: bookmarkUri }).where(t => t.tag_id.in(tagIds)).deleteAll()
    );
}

/**
 * Create bookmark tag
 */
export async function createBookmarkTag(bookmarkUri: string, tagId: number): Promise<void> {
    await dbLimit(() =>
        prisma.BookmarkTag.create({ bookmark_uri: bookmarkUri, tag_id: tagId })
    );
}

/**
 * Find postToBookmark record
 */
export async function findPostToBookmark(sub: string): Promise<{ sub: string; lang?: string } | null> {
    return await prisma.PostToBookmark.where({ sub }).first();
}

/**
 * Find existing bookmark by did and subject
 */
export async function findExistingBookmark(did: string, subject: string): Promise<{ uri: string } | null> {
    return await prisma.Bookmark.where({ did, subject }).first();
}

/**
 * Upsert resolver record
 */
export async function upsertResolverRecord(nsid: string, did: string, schema: string, verified: boolean): Promise<void> {
    await dbLimit(() =>
        prisma.Resolver.upsert({
            update: { schema, verified, indexed_at: new Date() },
            create: { nsid, did, schema, verified, indexed_at: new Date() },
        })
    );
}

/**
 * Upsert like record
 */
export async function upsertLikeRecord(aturi: string, subject: string, did: string, createdAt: Date): Promise<void> {
    await dbLimit(() =>
        prisma.Like.upsert({
            update: { created_at: createdAt },
            create: { aturi, subject, did, created_at: createdAt },
        })
    );
}

/**
 * Delete bookmark
 */
export async function deleteBookmark(uri: string): Promise<{ count: number }> {
    return { count: await dbLimit(() => prisma.Bookmark.where({ uri }).deleteAndCount()) };
}

/**
 * Delete like
 */
export async function deleteLike(aturi: string): Promise<{ count: number }> {
    return { count: await dbLimit(() => prisma.Like.where({ aturi }).deleteAndCount()) };
}

/**
 * Delete resolver
 */
export async function deleteResolver(nsid: string, did: string): Promise<{ count: number }> {
    return { count: await dbLimit(() => prisma.Resolver.where({ nsid, did }).deleteAndCount()) };
}
/**
 * Get user preferences
 */
export async function getUserPreferences(did: string) {
    const record = await prisma.UserDidHandle.where({ did }).first();
    return record;
}

/**
 * Update user preferences
 */
export async function updateUserPreferences(did: string, unblurModerationCategories: string[]) {
    await dbLimit(() =>
        prisma.UserDidHandle.where({ did }).updateFirst({ unblur_moderation_categories: unblurModerationCategories })
    );
}
