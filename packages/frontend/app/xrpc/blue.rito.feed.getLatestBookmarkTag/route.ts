import { prisma } from '@/logic/HandlePrismaClient';
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const selectedTagsParam = searchParams.get('tags');
    const actorParam = searchParams.get('actor'); // DID or handle
    const selectedTags = selectedTagsParam ? selectedTagsParam.split(',').filter(t => t.trim()) : [];

    const relationshipParam = searchParams.get('relationship'); // "following", "followers", "mutual"

    let actors = actorParam?.split(',').filter(a => a.trim()) ?? [];
    if (actorParam?.startsWith('did:') && relationshipParam && !['all', 'specified'].includes(relationshipParam)) {
      const following = relationshipParam === 'followers' ? [] :
        (await prisma.socialGraph.following(actorParam)).map(row => row.targetDid);
      if (relationshipParam === 'followers' || relationshipParam === 'mutual') {
        const followers = (await prisma.socialGraph.followers(actorParam)).map(row => row.observerDid);
        const ids = new Set(followers);
        actors = relationshipParam === 'followers' ? followers : following.filter(id => ids.has(id));
      } else {
        actors = following;
      }
      actors.push(actorParam);
    }

    if (selectedTags.length || actorParam || (relationshipParam && relationshipParam !== 'all')) {
      const bookmarksWithAllTags = await prisma.bookmark.matchingUris(actors, selectedTags);
      const bookmarkUris = bookmarksWithAllTags.map(b => b.uri);

      if (bookmarkUris.length === 0) {
        return NextResponse.json([], { status: 200 });
      }

      // それらのブックマークに付いているタグを集計
      const tagCounts = await prisma.bookmarkTag.counts(bookmarkUris);

      // tag_id から名前を取得
      const tagIds = tagCounts.map(tc => tc.tag_id);
      const tags = await prisma.tag.names(tagIds);
      const tagIdToName = new Map(tags.map(t => [t.id, t.name]));

      const tagsWithCount = tagCounts
        .map(tc => ({
          tag: tagIdToName.get(tc.tag_id) ?? '',
          count: tc.count,
        }))
        .filter(t => t.tag !== '' && !selectedTags.includes(t.tag))
        .sort((a, b) => b.count - a.count);

      return NextResponse.json(tagsWithCount, {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    // 選択タグがない場合は従来の処理（直近80件から取得）
    const recentBookmarks = await prisma.bookmark.recentTags();
    const tagIdToName = new Map<number, string>();
    for (const bookmark of recentBookmarks) {
      for (const bt of bookmark.tags) {
        tagIdToName.set(bt.tag.id, bt.tag.name);
      }
    }

    const tagCounts = await prisma.bookmarkTag.totals([...tagIdToName.keys()]);
    const tagsWithCount = tagCounts
      .map(tc => ({
        tag: tagIdToName.get(tc.tag_id) ?? '',
        count: tc.count,
      }))
      .filter(t => t.tag !== '')
      .sort((a, b) => b.count - a.count);

    return NextResponse.json(tagsWithCount, {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  } catch (err) {
    console.error("Error fetching tags:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
