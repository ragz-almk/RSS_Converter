import { XMLParser } from 'fast-xml-parser';

const escapeXml = (str = '') =>
  String(str).replace(/[<>&'"]/g, (c) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    "'": '&apos;',
    '"': '&quot;',
  }[c]));

export default async function handler(req, res) {
  const { id, mode = 'regular', limit = '5' } = req.query;

  if (!id) {
    return res.status(400).send('Parameter ?id=CHANNEL_ID wajib diisi.');
  }

  // Batas bawaan 5, minimal 1, dan dikunci maksimal 5 item per pemanggilan
  const parsedLimit = parseInt(limit, 10);
  const maxItems = Math.min(Math.max(Number.isNaN(parsedLimit) ? 5 : parsedLimit, 1), 5);

  const ytUrl =
    mode === 'all'
      ? `https://www.youtube.com/feeds/videos.xml?channel_id=${id}`
      : `https://www.youtube.com/feeds/videos.xml?playlist_id=${id.replace(/^UC/, 'UULF')}`;

  try {
    const response = await fetch(ytUrl);
    if (!response.ok) {
      return res.status(response.status).send('Gagal mengambil feed dari YouTube.');
    }

    const xmlText = await response.text();
    const parser = new XMLParser({ ignoreAttributes: false });
    const data = parser.parse(xmlText);
    const feed = data.feed;

    const allEntries = Array.isArray(feed.entry)
      ? feed.entry
      : [feed.entry].filter(Boolean);

    // Ambil maksimal 5 item terbaru
    const entries = allEntries.slice(0, maxItems);

    const itemsXml = entries
      .map((entry) => {
        const videoId = entry['yt:videoId'];
        const title = escapeXml(entry.title);
        const link = `https://www.youtube.com/watch?v=${videoId}`;
        const pubDate = new Date(entry.published).toUTCString();
        const thumb = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;

        const rawDesc = entry['media:group']?.['media:description'] || '';
        const cleanDesc = rawDesc
          .split(/Host\s*:|Jangan lupa ikuti|Support kami|Sawer disini/i)[0]
          .trim()
          .replace(/\n/g, '<br/>');

        return `
    <item>
      <title>${title}</title>
      <link>${link}</link>
      <guid isPermaLink="true">${link}</guid>
      <pubDate>${pubDate}</pubDate>
      <enclosure url="${thumb}" length="0" type="image/jpeg" />
      <description><![CDATA[<img src="${thumb}" /><br/><p>${cleanDesc}</p>]]></description>
    </item>`;
      })
      .join('');

    const rssOutput = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(feed.title)}</title>
    <link>https://www.youtube.com/channel/${id}</link>
    <description>RSS Feed YouTube - ${escapeXml(feed.title)}</description>
    ${itemsXml}
  </channel>
</rss>`;

    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=600');
    return res.status(200).send(rssOutput);
  } catch (err) {
    return res.status(500).send(`Error: ${err.message}`);
  }
}
