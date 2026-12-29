import { finished } from 'node:stream/promises';
import { SAXParser } from 'parse5-sax-parser';

function imageUrl(value: string, base: string) {
  try {
    const url = new URL(value, base);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch {
    // 不正な画像 URL があっても、残りのメタデータは利用する。
  }
}

// 取得済みの HTML だけを解析する。リダイレクト後の URL を相対パスの基準にする。
export async function extractOgp(html: string, finalUrl: string) {
  const parser = new SAXParser();
  const meta = new Map<string, string>();
  const images = new Set<string>();
  let fallbackImage: string | undefined;
  let title = '';
  let inTitle = false;

  parser.on('startTag', ({ tagName, attrs }) => {
    if (tagName === 'title' && !title) inTitle = true;
    if (tagName !== 'meta' && tagName !== 'img') return;
    const attr = (key: string) => attrs.find(a => a.name === key)?.value.trim();

    if (tagName === 'img') {
      const src = attr('src');
      if (src && !images.size && !fallbackImage) fallbackImage = imageUrl(src, finalUrl);
      return;
    }

    const key = (attr('property') || attr('name') || attr('itemprop'))?.toLowerCase();
    const content = attr('content');
    if (!key || !content) return;
    if (key === 'og:image' || key === 'og:image:url' || key === 'og:image:secure_url') {
      const url = imageUrl(content, finalUrl);
      if (url) images.add(url);
    } else if (!meta.has(key) && /^(?:(?:og:|twitter:)?(?:title|description)|twitter:image(?::src)?)$/.test(key)) {
      meta.set(key, content);
    }
  });
  parser.on('text', ({ text }) => {
    if (inTitle) title = (title + text).slice(0, 255);
  });
  parser.on('endTag', ({ tagName }) => {
    if (tagName === 'title') inTitle = false;
  });

  const done = finished(parser);
  parser.end(html);
  await done;

  if (!images.size) {
    const twitter = meta.get('twitter:image') || meta.get('twitter:image:src');
    const url = (twitter && imageUrl(twitter, finalUrl)) || fallbackImage;
    if (url) images.add(url);
  }
  return {
    ogTitle: (meta.get('og:title') || title.trim() || meta.get('title') || meta.get('twitter:title'))?.slice(0, 255),
    ogDescription: (meta.get('og:description') || meta.get('description') || meta.get('twitter:description'))?.slice(0, 255),
    ogImage: Array.from(images, url => ({ url })),
  };
}
