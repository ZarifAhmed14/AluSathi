import { isIP } from 'node:net';

export async function searchBuyers(district, key, request = fetch) {
  const response = await request('https://api.tavily.com/search', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5500),
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: 'Bangladesh potato procurement wholesale buyers processors purchasing potatoes ' + district,
      search_depth: 'basic', max_results: 5, auto_parameters: false,
      include_answer: false, include_raw_content: false, include_images: false
    })
  });
  if (!response.ok) throw Error('Search unavailable');
  const { results } = await response.json();
  if (!Array.isArray(results)) throw Error('Invalid search response');
  const leads = new Map();
  for (const row of results.slice(0, 5)) {
    if (typeof row?.title !== 'string' || typeof row.content !== 'string' ||
        typeof row.url !== 'string' || row.url.length > 1500 || !URL.canParse(row.url)) continue;
    const url = new URL(row.url);
    if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.') ||
        isIP(url.hostname) || url.hostname.startsWith('[') || /\.(local|localhost|internal)\.?$/i.test(url.hostname)) continue;
    url.hash = '';
    leads.set(url.href, {title: row.title.slice(0, 140), url: url.href, description: row.content.slice(0, 420)});
  }
  return [...leads.values()];
}
