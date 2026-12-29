#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/cd24d563e08d2cc6a1adb8c008f796dc23802be6f51383e39c38611964bc76c9/contract.js';
import endContract from '../../snapshots/cd24d563e08d2cc6a1adb8c008f796dc23802be6f51383e39c38611964bc76c9/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'public' }),
      this.createTable({
        schema: 'public',
        table: 'Bookmark',
        columns: [
          col('category', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('did', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('handle', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('indexed_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('moderation_result', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('ogp_description', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('ogp_image', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('ogp_title', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('subject', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('uri', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['uri'], { name: 'Bookmark_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'BookmarkTag',
        columns: [
          col('bookmark_uri', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('tag_id', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['bookmark_uri', 'tag_id'], { name: 'BookmarkTag_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'Comment',
        columns: [
          col('bookmark_uri', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('comment', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('lang', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('moderation_result', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'], { name: 'Comment_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'Like',
        columns: [
          col('aturi', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('did', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('subject', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['aturi'], { name: 'Like_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'NodeOAuthSession',
        columns: [
          col('key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('session', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['key'], { name: 'NodeOAuthSession_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'NodeOAuthState',
        columns: [
          col('key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('state', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['key'], { name: 'NodeOAuthState_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'OAuthState',
        columns: [
          col('code_verifier', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('redirect_uri', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('return_to', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('state', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['state'], { name: 'OAuthState_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'Post',
        columns: [
          col('did', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('handle', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('indexed_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('lang', 'text[]', { codecRef: { codecId: 'pg/text@1', many: true } }),
          col('moderation_result', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('text', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('uri', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['uri'], { name: 'Post_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'PostToBookmark',
        columns: [
          col('lang', 'text', {
            notNull: true,
            default: lit('ja'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('sub', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['sub'], { name: 'PostToBookmark_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'PostUri',
        columns: [
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('postUri', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('uri', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'], { name: 'PostUri_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'SocialGraph',
        columns: [
          col('indexedAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('observerDid', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('targetDid', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['observerDid', 'targetDid'], { name: 'SocialGraph_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'Tag',
        columns: [
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'], { name: 'Tag_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'UserDidHandle',
        columns: [
          col('did', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('handle', 'text', {
            notNull: true,
            default: lit('unknown'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('unblur_moderation_categories', 'text[]', {
            default: lit([]),
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
        ],
        constraints: [primaryKey(['did'], { name: 'UserDidHandle_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'jetstreamindex',
        columns: [
          col('index', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('service', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['service'], { name: 'jetstreamindex_pkey' })],
      }),
      this.createTable({
        schema: 'public',
        table: 'resolver',
        columns: [
          col('did', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('indexed_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('nsid', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('schema', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('verified', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
        ],
        constraints: [primaryKey(['nsid', 'did'], { name: 'resolver_pkey' })],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Bookmark',
        index: 'Bookmark_did_created_at_idx',
        columns: ['did', { name: 'created_at', direction: 'desc' }],
      }),
      this.createIndex({
        schema: 'public',
        table: 'BookmarkTag',
        index: 'BookmarkTag_bookmark_uri_idx',
        columns: ['bookmark_uri'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Comment',
        index: 'Comment_bookmark_uri_idx',
        columns: ['bookmark_uri'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Comment',
        index: 'Comment_bookmark_uri_lang_key',
        columns: ['bookmark_uri', 'lang'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'Like',
        index: 'Like_subject_idx',
        columns: ['subject'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PostToBookmark',
        index: 'PostToBookmark_sub_idx',
        columns: ['sub'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PostUri',
        index: 'PostUri_postUri_idx',
        columns: ['postUri'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SocialGraph',
        index: 'SocialGraph_observerDid_idx',
        columns: ['observerDid'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'SocialGraph',
        index: 'SocialGraph_targetDid_idx',
        columns: ['targetDid'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Tag',
        index: 'Tag_name_key',
        columns: ['name'],
        extras: { unique: true },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Bookmark',
        foreignKey: {
          name: 'Bookmark_did_fkey',
          columns: ['did'],
          references: { schema: 'public', table: 'UserDidHandle', columns: ['did'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'BookmarkTag',
        foreignKey: {
          name: 'BookmarkTag_bookmark_uri_fkey',
          columns: ['bookmark_uri'],
          references: { schema: 'public', table: 'Bookmark', columns: ['uri'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'BookmarkTag',
        foreignKey: {
          name: 'BookmarkTag_tag_id_fkey',
          columns: ['tag_id'],
          references: { schema: 'public', table: 'Tag', columns: ['id'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Comment',
        foreignKey: {
          name: 'Comment_bookmark_uri_fkey',
          columns: ['bookmark_uri'],
          references: { schema: 'public', table: 'Bookmark', columns: ['uri'] },
          onDelete: 'cascade',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Post',
        foreignKey: {
          name: 'Post_did_fkey',
          columns: ['did'],
          references: { schema: 'public', table: 'UserDidHandle', columns: ['did'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'PostUri',
        foreignKey: {
          name: 'PostUri_postUri_fkey',
          columns: ['postUri'],
          references: { schema: 'public', table: 'Post', columns: ['uri'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
    ];
  }
}

void MigrationCLI.run(import.meta.url, M);
