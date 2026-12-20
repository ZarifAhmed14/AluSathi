import {createHmac, timingSafeEqual} from 'node:crypto';
import {uuid} from './lot-validation.mjs';

export function replyAddress(id, email) {
  const domain = process.env.ALUSATHI_REPLY_DOMAIN?.trim().toLowerCase();
  if (!domain || !process.env.RESEND_WEBHOOK_SECRET || !process.env.RESEND_RECEIVE_KEY) return undefined;
  const tag = createHmac('sha256', process.env.ALUSATHI_AGENT_STORE_SECRET)
    .update('reply:'+id+':'+email.toLowerCase()).digest('hex').slice(0,26);
  return id+'.'+tag+'@'+domain;
}

export function verifiedEvent(headers, raw, secret) {
  const timestamp = headers['svix-timestamp'];
  const id = headers['svix-id'];
  if (!id || !/^\d+$/.test(timestamp) || Math.abs(Date.now()/1000-Number(timestamp))>300) return null;
  const expected = createHmac('sha256', Buffer.from(secret.slice(6),'base64'))
    .update(id+'.'+timestamp+'.').update(raw).digest();
  const valid = String(headers['svix-signature']).split(' ').some(part=>{
    if (!part.startsWith('v1,')) return false;
    const signature = Buffer.from(part.slice(3),'base64');
    return signature.length===expected.length && timingSafeEqual(signature,expected);
  });
  if (!valid) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export function route(mail) {
  if (!Array.isArray(mail?.to) || mail.to.length!==1 || typeof mail.from!=='string') return null;
  const sender = mail.from.match(/^(?:[^<>]*<([^<>\s]+)>|([^<>\s]+))$/);
  const address = String(mail.to[0]).toLowerCase();
  const id = address.split('.')[0];
  if (!sender || !uuid.test(id) || replyAddress(id,sender[1]||sender[2])!==address) return null;
  return id;
}

export function replyText(mail) {
  if (typeof mail.text!=='string' || Object.entries(mail.headers||{}).some(([k,v])=>
    k.toLowerCase()==='auto-submitted' && v!=='no')) return '';
  const text=mail.text.replace(/\r/g,'').split(/^(?:>|On [^\n]{1,350}(?:\n[^\n]{1,250})? wrote:|-----Original Message-----|From: )/im)[0].trim();
  return text.length<=4000 && !text.includes('Are you interested? Please confirm') ? text : '';
}
