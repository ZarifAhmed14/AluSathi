"""Authenticated Agent 03 endpoints; no external provider is configured here."""
from __future__ import annotations

import asyncio
import re
from uuid import UUID
from fastapi import APIRouter, HTTPException, Request
from ml.auth import guard, call as auth_call
from ml.marketplace import api, current_user as cookie_user, text
from ml.agent03 import opening_message, review_thread, validate_interpretation, adapt_agent02_lead

router = APIRouter(prefix='/agent03')


def uuid(value: object) -> str:
    try:
        return str(UUID(str(value)))
    except (ValueError, TypeError, AttributeError):
        raise HTTPException(400, 'Invalid identifier') from None


async def current_user(request: Request):
    """Use the browser session token without exposing the auth refresh cookie."""
    authorization = request.headers.get("authorization")
    if authorization is None:
        return await cookie_user(request)
    match = re.fullmatch(r"Bearer ([A-Za-z0-9._~-]{16,8192})", authorization)
    if not match:
        raise HTTPException(401, "Sign in to continue")
    token = match.group(1)
    try:
        user = await asyncio.to_thread(auth_call, "user", token=token)
    except HTTPException as exc:
        if exc.status_code != 400:
            raise
        raise HTTPException(401, "Session expired") from None
    if not isinstance(user, dict) or not user.get("id"):
        raise HTTPException(401, "Sign in to continue")
    return user, token


async def operator(request: Request) -> tuple[dict, str]:
    user, token = await current_user(request)
    rows = await asyncio.to_thread(api, f"agent03_operators?user_id=eq.{uuid(user['id'])}&select=user_id", token=token)
    if not rows:
        raise HTTPException(403, 'Operator access required')
    return user, token


def rpc(name: str, token: str, body: dict):
    return api('rpc/' + name, token=token, method='POST', body=body)


@router.get('/admin')
async def admin(request: Request):
    _, token = await operator(request)
    paths = ['market_lots?published=eq.true&select=id,variety,quantity_kg,district&order=updated_at.desc&limit=100',
             'agent02_leads?select=id,lot_id,business_name,source_url,contact,channel,evidence,checked_at,opted_out&order=created_at.desc&limit=200',
             'agent03_conversations?select=id,lot_id,lead_id&order=created_at.desc&limit=200',
             'agent03_drafts?select=id,conversation_id,version,body,created_at&order=created_at.desc&limit=500',
             'agent03_approvals?select=draft_id,approved_at&order=approved_at.desc&limit=500',
             'agent03_messages?select=id,conversation_id,direction,body,received_at&order=received_at.desc&limit=500',
             'agent03_offers?select=id,conversation_id,terms&order=created_at.desc&limit=500',
             'agent03_send_attempts?select=id,draft_id,status,error_code,created_at&order=created_at.desc&limit=500']
    rows = await asyncio.gather(*(asyncio.to_thread(api, path, token=token) for path in paths))
    return dict(zip(('lots','leads','conversations','drafts','approvals','messages','offers','attempts'), rows)) | {'providerConfigured': False}


@router.post('/lead')
async def import_lead(request: Request):
    data = await guard(request)
    _, token = await operator(request)
    if data.get('channel') not in {'email','form','whatsapp'}:
        raise HTTPException(400, 'Invalid channel')
    body = {'p_lot_id':uuid(data.get('lotId')),'p_source_url':text(data.get('sourceUrl'),2048,'source'),
            'p_business_name':text(data.get('businessName'),180,'business'), 'p_channel':data['channel'],
            'p_contact':text(data.get('contact'),254,'contact'),'p_evidence':text(data.get('evidence'),2000,'evidence'),
            'p_checked_at':text(data.get('checkedAt'),40,'checked time')}
    return await asyncio.to_thread(rpc,'agent02_record_lead',token,body)


@router.post('/conversations')
async def create_conversation(request: Request):
    data=await guard(request); _,token=await operator(request)
    return await asyncio.to_thread(rpc,'agent03_create_conversation',token,{'p_lot_id':uuid(data.get('lotId')),'p_lead_id':uuid(data.get('leadId'))})


@router.post('/draft')
async def draft(request: Request):
    data=await guard(request); _,token=await operator(request)
    conversation_id=uuid(data.get('conversationId'))
    body=data.get('body')
    if body is None:
        # One joined read, restricted to the fields used in the opening.
        fields='quantity_kg,reserved_kg,variety,district,ready_date,asking_price'
        rows=await asyncio.to_thread(api,
            f'agent03_conversations?id=eq.{conversation_id}&select=market_lots!inner({fields})&market_lots.published=eq.true',
            token=token)
        if not rows: raise HTTPException(404,'Published lot not found')
        try: body=opening_message(rows[0]['market_lots'])
        except ValueError as exc: raise HTTPException(409,str(exc)) from exc
    return await asyncio.to_thread(rpc,'agent03_save_draft',token,{'p_conversation_id':conversation_id,'p_body':text(body,4000,'message')})


@router.post('/approve')
async def approve(request: Request):
    data=await guard(request); _,token=await operator(request)
    if data.get('farmerPermission') is not True:
        raise HTTPException(400,'Farmer permission required')
    return await asyncio.to_thread(rpc,'agent03_approve_draft',token,{'p_draft_id':uuid(data.get('draftId')),'p_eligibility_evidence':text(data.get('eligibilityEvidence'),1000,'eligibility evidence'),'p_farmer_permission':True})


@router.post('/send')
async def send(request: Request):
    await guard(request); await operator(request)
    raise HTTPException(503,'Messaging provider is not configured')


@router.get('/offers')
async def farmer_offers(request: Request):
    _,token=await current_user(request)
    return await asyncio.to_thread(rpc,'agent03_farmer_offers',token,{})


@router.post('/decision')
async def farmer_decision(request: Request):
    data=await guard(request); _,token=await current_user(request)
    if data.get('decision') not in {'discuss','not_now'}: raise HTTPException(400,'Invalid decision')
    return await asyncio.to_thread(rpc,'agent03_farmer_decide',token,{'p_offer_id':uuid(data.get('offerId')),'p_decision':data['decision']})


@router.post('/interpret')
async def interpret(request: Request):
    data=await guard(request); _,token=await operator(request)
    message_id=uuid(data.get('messageId'))
    context=await asyncio.to_thread(rpc,'agent03_reply_context',token,{'p_message':message_id})
    if not context: raise HTTPException(404,'Reply not found')
    return review_thread(context['messages'],message_id,context.get('lot'))


@router.post('/offer')
async def offer(request: Request):
    data=await guard(request); _,token=await operator(request)
    if data.get('reviewed') is not True: raise HTTPException(400,'Human review required')
    try: terms=validate_interpretation(data.get('terms'))
    except ValueError: raise HTTPException(400,'Invalid offer terms') from None
    if terms['optOut'] or terms['interest']=='declined': raise HTTPException(400,'Buyer declined or opted out')
    return await asyncio.to_thread(rpc,'agent03_review_offer',token,{'p_message_id':uuid(data.get('messageId')),'p_terms':terms})


@router.post('/lead/from-agent02')
async def import_agent02(request: Request):
    data=await guard(request); _,token=await operator(request)
    try: lead=adapt_agent02_lead(data.get('lead'))
    except ValueError as error: raise HTTPException(400,str(error)) from None
    return await asyncio.to_thread(rpc,'agent02_record_lead',token,{'p_lot_id':uuid(data.get('lotId')),'p_source_url':lead['sourceUrl'],'p_business_name':lead['businessName'],'p_channel':lead['channel'],'p_contact':lead['contact'],'p_evidence':lead['evidence'],'p_checked_at':lead['checkedAt']})
