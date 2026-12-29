import { expect, test } from '@playwright/test';

// スタブを経由せず、テスト用 PostgreSQL のシードを API から検証する。
test('投稿者のブックマークにコメントとタグが含まれる', async ({ request }) => {
  const response = await request.get('/xrpc/blue.rito.feed.getActorBookmarks?actor=did:plc:testuser');
  expect(response.ok()).toBeTruthy();
  expect(await response.json()).toMatchObject([{
    subject: 'https://example.com/post/1',
    tags: expect.arrayContaining(['Verified', 'Tech']),
    comments: [expect.objectContaining({ lang: 'ja', title: 'テストタイトル1' })],
  }]);
});

test('選択中のタグを集計から除外し、共通の投稿だけを数える', async ({ request }) => {
  const response = await request.get('/xrpc/blue.rito.feed.getLatestBookmarkTag?tags=Tech');
  expect(response.ok()).toBeTruthy();
  expect(await response.json()).toEqual([{ tag: 'Verified', count: 1 }]);
});

test('タグの大文字小文字と除外条件を検索に反映する', async ({ page }) => {
  await page.goto('/ja/bookmark/search?tag=verified,-tech');
  await expect(page.getByText('テストタイトル2', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('テストタイトル1', { exact: true })).toHaveCount(0);
});
