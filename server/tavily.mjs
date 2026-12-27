import { webSources } from './buyer-match.mjs';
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
  const { results } = await boundedJson(response);
  if (!Array.isArray(results)) throw Error('Invalid search response');
  return webSources(results);
}

export async function boundedJson(response) {
  const reader=response.body.getReader(), chunks=[];
  let bytes=0;
  for (;;) {
    const {done,value}=await reader.read();
    if (done) return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    bytes+=value.length;
    if (bytes>150000) { await reader.cancel(); throw Error('Response too large'); }
    chunks.push(value);
  }
}
