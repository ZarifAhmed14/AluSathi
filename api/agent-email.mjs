import {replyText, route, verifiedEvent} from '../server/agent-email.mjs';
import {handleHosted, store} from '../server/agent-cloud.mjs';
import {uuid} from '../server/lot-validation.mjs';

export const config = {api:{bodyParser:false}};

export default async function handler(req,res) {
  const end = status => res.status(status).end();
  if (req.method!=='POST') return end(405);
  const {RESEND_WEBHOOK_SECRET:secret,RESEND_RECEIVE_KEY:key}=process.env;
  if (!secret?.startsWith('whsec_') || !key || !process.env.ALUSATHI_REPLY_DOMAIN) return end(503);
  try {
    const chunks=[];
    let size=0;
    for await (const chunk of req) {
      size+=chunk.length;
      if (size>131072) return end(413);
      chunks.push(chunk);
    }
    const event=verifiedEvent(req.headers,Buffer.concat(chunks),secret);
    if (!event) return end(401);
    if (event.type!=='email.received') return end(204);
    const runId=route(event.data);
    const message=event.data?.email_id;
    if (!runId || !uuid.test(message)) return end(204);
    const {state}=await store('read',{id:runId});
    if (state?.status==='sending') return end(503);
    if (!state?.emailReplyEnabled || state.receivedIds?.includes(message) || state.status==='stopped') return end(204);
    if (['queued','running'].includes(state.status)) return end(503);
    const response=await fetch('https://api.resend.com/emails/receiving/'+message,{
      headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(8000)
    });
    if (!response.ok) return end(503);
    const mail=await response.json();
    if (mail.id!==message || route(mail)!==runId) return end(204);
    const text=replyText(mail);
    if (!text) return end(204);
    const result=await handleHosted('/api/local-agents',{method:'POST',
      emailEvent:{message,receivedAt:Date.parse(mail.created_at || event.created_at)},
      body:JSON.stringify({action:'reply',runId,text})});
    return end(result.ok ? 204 : 503);
  } catch { return end(503); }
}
