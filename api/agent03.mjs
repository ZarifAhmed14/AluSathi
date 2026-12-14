// Proxy only the Agent 03 API. Refresh cookies remain on the authentication route.
export default async function handler(req,res,env=process.env,request=fetch) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Content-Type','application/json');
  const fail=(status,detail)=>{res.statusCode=status;res.end(JSON.stringify({detail}));};
  const url=new URL(req.url,'https://app.invalid');
  const action=url.pathname.startsWith('/api/agent03/') ? url.pathname.slice(13) : req.query?.action || url.searchParams.get('action');
  const read=['admin','offers'].includes(action);
  if(!read && !['lead','lead/from-agent02','conversations','draft','approve','send','decision','interpret','offer'].includes(action)) return fail(404,'Unknown action');
  if(req.method!==(read?'GET':'POST')) return fail(405,'Method not allowed');
  const {ALUSATHI_AGENT_URL:backend,ALUSATHI_SITE_ORIGIN:site}=env;
  try {
    if(!backend?.startsWith('https://') || new URL(backend).origin!==backend || !site?.startsWith('https://') || new URL(site).origin!==site)
      return fail(503,'Agent service not configured');
    const authorization=req.headers.authorization;
    if(!/^Bearer [A-Za-z0-9._~-]{16,8192}$/.test(authorization||'')) return fail(401,'Sign in to continue');
    const headers={authorization};
    let body;
    if(!read){
      if(req.headers.origin!==site || req.headers['x-alusathi-request']!=='1') return fail(403,'Request not allowed');
      if(req.headers['content-type']?.split(';')[0]!=='application/json') return fail(415,'JSON required');
      Object.assign(headers,{origin:site,'x-alusathi-request':'1','content-type':'application/json'});
      body=typeof req.body==='string'?req.body:JSON.stringify(req.body||{});
      if(Buffer.byteLength(body)>4096) return fail(413,'Request too large');
    }
    const result=await request(backend+'/agent03/'+action,{method:req.method,headers,body,redirect:'error',signal:AbortSignal.timeout(18000)});
    if(!result.headers.get('content-type')?.includes('application/json')) return fail(502,'Invalid agent response');
    res.statusCode=result.status;
    res.end(await result.text());
  } catch {return fail(503,'Agent service unavailable');}
}
