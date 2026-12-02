export async function readSharedLots(id) {
  const response = await fetch(`/api/public-listings${id ? `/${encodeURIComponent(id)}` : ''}`, {cache:'no-store',signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error('shared_read_failed');
  const data = await response.json();
  return id ? [data] : data;
}
