import { models, db, pool } from '../../../src/logic/HandlePrismaClient';
import { all } from '@prisma/orm-postgres/orm-client';

async function main() {
  console.log('Seeding test database...');

  // Clear existing data
  await models.Like.where(all()).deleteAll();
  await models.BookmarkTag.where(all()).deleteAll();
  await models.Tag.where(all()).deleteAll();
  await models.Comment.where(all()).deleteAll();
  await models.Bookmark.where(all()).deleteAll();
  await models.UserDidHandle.where(all()).deleteAll();
  await models.JetstreamIndex.where(all()).deleteAll();

  // Create mock users
  const user = await models.UserDidHandle.create({
      did: 'did:plc:testuser',
      handle: 'rito.blue',
    });

  const user2 = await models.UserDidHandle.create({
      did: 'did:plc:testuser2',
      handle: 'rito2.blue',
    });

  // 固定の時刻を使用して、groupByのクエリでの不一致（ミリ秒の精度問題）を回避
  const baseDate = new Date();
  baseDate.setMilliseconds(0);

  // Create mock bookmarks
  const bookmark1 = await models.Bookmark.create({
      uri: 'at://did:plc:testuser/app.bsky.feed.post/123',
      did: user.did,
      handle: user.handle,
      subject: 'https://example.com/post/1',
      ogp_title: 'Test Post 1',
      ogp_description: 'This is a test post description 1',
      category: 'tech',
      created_at: baseDate,
    });

  const bookmark2 = await models.Bookmark.create({
      uri: 'at://did:plc:testuser2/app.bsky.feed.post/456',
      did: user2.did,
      handle: user2.handle,
      subject: 'https://example.com/post/2',
      ogp_title: 'Test Post 2',
      ogp_description: 'This is a test post description 2',
      category: 'general',
      created_at: new Date(baseDate.getTime() - 1000 * 60 * 60), // 1 hour ago
    });

  // Create tags
  const tag1 = await models.Tag.create({ name: 'Verified' });
  const tag2 = await models.Tag.create({ name: 'Tech' });

  await Promise.all([
      { bookmark_uri: bookmark1.uri, tag_id: tag1.id },
      { bookmark_uri: bookmark1.uri, tag_id: tag2.id },
      { bookmark_uri: bookmark2.uri, tag_id: tag1.id },
    ].map(row => models.BookmarkTag.create(row)));

  // Create comments
  await models.Comment.create({
      bookmark_uri: bookmark1.uri,
      lang: 'ja',
      title: 'テストタイトル1',
      comment: 'テストコメント1',
    });

  await models.Comment.create({
      bookmark_uri: bookmark2.uri,
      lang: 'ja',
      title: 'テストタイトル2',
      comment: 'テストコメント2',
    });

  // Create Like for bookmark1
  await models.Like.create({
      aturi: 'at://did:plc:otheruser/app.bsky.feed.like/999',
      subject: bookmark1.uri,
      did: 'did:plc:otheruser',
      created_at: new Date(),
    });

  // Create jetstream index
  await models.JetstreamIndex.create({
      service: 'rito',
      index: (Date.now() * 1000).toString(), // current time in microseconds
    });

  console.log('Seeding completed.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await db.close();
    await pool.end();
  });
