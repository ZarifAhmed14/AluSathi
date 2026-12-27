// Proxy only the Agent 03 API. Refresh cookies remain on the authentication route.
export default async function handler(req,res,env=process.env,request=fetch) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Content-Type','application/json');
  const fail=(status,detail)=>{res.statusCode=status;res.end(JSON.stringify({detail}));};
  const url=new URL(req.url,'https://app.invalid');
  const action=url.pathname.startsWith('/api/agent03/') ? url.pathname.slice(13) : req.query?.action || url.searchParams.get('action');
  const read=['admin','offers'].includes(action);
  if(!read && !['language','lead','lead/from-agent02','conversations','draft','approve','send','decision','interpret','offer'].includes(action)) return fail(404,'Unknown action');
  if(req.method!==(read?'GET':'POST')) return fail(405,'Method not allowed');
  const {ALUSATHI_AGENT_URL:backend,ALUSATHI_SITE_ORIGIN:site}=env;
  try {
    const hosted = env.ALUSATHI_AGENT_STORE_SECRET && (action==='language' || !backend && ['offers','decision'].includes(action));
    if((!hosted && (!backend?.startsWith('https://') || new URL(backend).origin!==backend)) || !site?.startsWith('https://') || new URL(site).origin!==site)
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
    if (action==='language' && !hosted) return fail(503,'Language help unavailable');
    if (hosted) {
      const {store} = await import('../server/agent-cloud.mjs');
      const identity = await request(env.VITE_SUPABASE_URL+'/auth/v1/user', {
        headers:{authorization,apikey:env.VITE_SUPABASE_PUBLISHABLE_KEY},
        redirect:'error', signal:AbortSignal.timeout(6000)
      });
      if (!identity.ok) return fail(identity.status>=500 ? 503 : 401,'Session unavailable');
      const {id:account} = await identity.json();
      if (!account) return fail(401,'Sign in to continue');
      if (action==='language') {
        const {languageHelp}=await import('../server/agent-cloud.mjs');
        const result=await languageHelp(account,JSON.parse(body));
        res.statusCode=200;
        return res.end(JSON.stringify(result));
      }
      if (read) {
        const rows = await store('offers',{account});
        const offers = rows.map(({offer,...row})=>({...row,terms:{
          quantityKg:offer.quantityKg, pricePerKg:offer.priceKg,
          gross:offer.gross, sellingCost:'finalNet' in offer && offer.finalNet===null?null:offer.cost, net:'finalNet' in offer?offer.finalNet:offer.net,
          paymentMethod:offer.paymentMethod,farmerTransport:offer.farmerTransport,remainingKg:offer.remainingKg,
          conditions:offer.conditions,inherited:offer.inherited,evidence:offer.evidence, transportCost:offer.transportCost,
          transportCostResponsibility:offer.payer==='buyer'?'ক্রেতা':offer.payer==='farmer'?'কৃষক':null,
          collectionDateText:offer.collectionDate, buyerConfirmed:false,
          paymentTiming:offer.paymentDays == null ? null : offer.paymentDays===0 ? 'সংগ্রহের সময়' : offer.paymentDays+' দিনের মধ্যে',
          missingFields:offer.issues
        }}));
        res.statusCode=200;
        return res.end(JSON.stringify(offers));
      }
      const {uuid} = await import('../server/lot-validation.mjs');
      let input;
      try { input=JSON.parse(body); } catch { return fail(400,'Invalid decision'); }
      if (!uuid.test(input?.offerId) || !['discuss','not_now'].includes(input?.decision)) return fail(400,'Invalid decision');
      const code=await store('decision',{account,id:input.offerId,decision:input.decision});
      if (code!==200) return fail(404,'Offer unavailable');
      res.statusCode=200;
      return res.end('{"ok":true}');
    }
    const result=await request(backend+'/agent03/'+action,{method:req.method,headers,body,redirect:'error',signal:AbortSignal.timeout(18000)});
    if(!result.headers.get('content-type')?.includes('application/json')) return fail(502,'Invalid agent response');
    res.statusCode=result.status;
    res.end(await result.text());
  } catch {return fail(503,'Agent service unavailable');}
}
