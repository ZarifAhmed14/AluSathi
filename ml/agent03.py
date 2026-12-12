"""Conservative, provider-independent helpers for buyer conversations.

No persistence, network calls or authorization is performed in this module.
Callers must enforce access control, consent and transactional state changes.
"""
from __future__ import annotations

import hashlib
import json
import re
from decimal import Decimal, InvalidOperation
from typing import Any

BN_DIGITS = str.maketrans('০১২৩৪৫৬৭৮৯', '0123456789')
FIELDS = ('quantityKg', 'pricePerKg', 'collectionDateText', 'transportResponsibility',
          'transportCostResponsibility', 'paymentTiming', 'paymentMethod')


def _number(value: Any, *, zero: bool = False) -> Decimal | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        value = Decimal(str(value).translate(BN_DIGITS))
    except (InvalidOperation, ValueError):
        return None
    return value if value.is_finite() and (value >= 0 if zero else value > 0) and value <= 1_000_000 else None


def opening_message(lot: dict[str, Any]) -> str:
    """Render known marketplace fields; never include private contact details."""
    area = str(lot.get('district') or '').strip()[:60]
    variety = str(lot.get('variety') or '').strip()[:80]
    qty = _number(lot.get('quantity_kg'))
    reserved = _number(lot.get('reserved_kg', 0), zero=True)
    if qty is not None:
        if reserved is None or reserved >= qty:
            raise ValueError('No available quantity')
        qty -= reserved
    price = _number(lot.get('asking_price'), zero=True)
    ready = str(lot.get('ready_date') or '').strip()
    parts = ['সালাম। কৃষকের পক্ষে আলুসাথীর স্বয়ংক্রিয় সহকারী বলছি।']
    details = ' '.join(filter(None, [f'{area} ·' if area else '', f'{qty} কেজি' if qty is not None else '', f'{variety} আলু' if variety else 'আলু']))
    if area or qty is not None or variety:
        parts.append(f'{details} আছে।')
    if price is not None:
        parts.append(f'চাওয়া দাম {price} টাকা/কেজি।')
    if re.fullmatch(r'\d{4}-\d{2}-\d{2}', ready):
        from datetime import date
        try:
            date.fromisoformat(ready)
            parts.append(f'{ready} থেকে সংগ্রহ করা যাবে।')
        except ValueError:
            pass
    parts.append('এখন আলু নিচ্ছেন কি?')
    return ' '.join(parts)


def approval_fingerprint(*, lot_id: str, lead_id: str, channel: str, recipient: str, message: str, lot_version: str) -> str:
    """Bind approval to exact message, recipient, channel and lot version."""
    values = [lot_id, lead_id, channel, recipient, message, lot_version]
    if any(not isinstance(v, str) or not v.strip() for v in values):
        raise ValueError('approval context incomplete')
    return hashlib.sha256(json.dumps(values, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def send_gate(*, approved_fingerprint: str | None, current_fingerprint: str, eligible: bool,
              opted_out: bool, provider_configured: bool, outcome: str | None) -> str:
    """Fail closed. The caller must atomically reserve an attempt before provider I/O."""
    if opted_out:
        return 'opted_out'
    if not eligible:
        return 'eligibility_required'
    if not approved_fingerprint or approved_fingerprint != current_fingerprint:
        return 'approval_required'
    if outcome not in {None, 'failed'}:
        return 'reconciliation_required'
    if not provider_configured:
        return 'configuration_required'
    return 'ready'


def clarification(offer: dict[str, Any]) -> str | None:
    """Ask only for missing fields; no generated reply is sent automatically."""
    missing = []
    if offer.get('quantityKg') is None:
        missing.append('কত কেজি নিতে চান')
    if offer.get('pricePerKg') is None:
        missing.append('প্রতি কেজিতে কত দাম দিতে পারবেন')
    if offer.get('collectionDateText') is None:
        missing.append('কখন সংগ্রহ করতে পারবেন')
    if offer.get('transportCostResponsibility') is None:
        missing.append('পরিবহন খরচ কার হবে')
    if offer.get('paymentTiming') is None and offer.get('paymentMethod') is None:
        missing.append('টাকা কখন ও কীভাবে দেবেন')
    elif offer.get('paymentTiming') is None:
        missing.append('টাকা কখন দেবেন')
    elif offer.get('paymentMethod') is None:
        missing.append('টাকা কীভাবে দেবেন')
    return 'অনুগ্রহ করে জানান, ' + ' এবং '.join(missing) + '?' if missing else None


def validate_interpretation(value: Any) -> dict[str, Any]:
    """Reject malformed model output; no unvalidated result may drive actions."""
    allowed = set(FIELDS) | {'interest', 'collectionDate', 'conditions', 'missingFields', 'needsHumanReview', 'optOut', 'changes', 'warnings', 'buyerConfirmed'}
    if not isinstance(value, dict) or set(value) - allowed:
        raise ValueError('invalid interpretation')
    if value.get('interest') not in {'interested', 'declined', 'unclear'}:
        raise ValueError('invalid interest')
    if 'buyerConfirmed' in value and not isinstance(value['buyerConfirmed'], bool):
        raise ValueError('invalid confirmation')
    for field in ('needsHumanReview', 'optOut'):
        if not isinstance(value.get(field), bool):
            raise ValueError('invalid boolean')
    for field in ('quantityKg', 'pricePerKg'):
        raw = value.get(field)
        if raw is not None and (isinstance(raw, bool) or not isinstance(raw, (int, float)) or _number(raw, zero=field == 'pricePerKg') is None):
            raise ValueError('invalid numeric field')
    for field in set(FIELDS) - {'quantityKg', 'pricePerKg'} | {'collectionDate'}:
        raw = value.get(field)
        if raw is not None and (not isinstance(raw, str) or len(raw) > 300):
            raise ValueError('invalid text field')
    if value.get('collectionDate') is not None:
        from datetime import date
        try:
            if date.fromisoformat(value['collectionDate']).isoformat() != value['collectionDate']:
                raise ValueError()
        except ValueError:
            raise ValueError('invalid date') from None
    for field in ('conditions', 'missingFields', 'changes', 'warnings'):
        if field not in value and field in ('changes', 'warnings'):
            continue
        if not isinstance(value.get(field), list) or len(value[field]) > 30 or any(not isinstance(x, str) or len(x) > 300 for x in value[field]):
            raise ValueError('invalid list')
    # Interpretation is advisory until a human checks the original message.
    return {**value, 'missingFields': [field for field in FIELDS if value.get(field) in (None, '')], 'needsHumanReview': True}


def interpret_reply(message: str, *, previous_question: str | None = None,
                    previous_offer: dict[str, Any] | None = None,
                    farmer_limits: dict[str, Any] | None = None) -> dict[str, Any]:
    """Extract a small set of explicit terms for review, never execute message text.

    Unknown or competing values are left unresolved. Relative dates are deliberately
    not converted. Full original messages must be stored by the caller.
    """
    if not isinstance(message, str) or not message.strip() or len(message) > 20000:
        raise ValueError('invalid message')
    normalized = re.sub(r'(?<=\d),(?=\d{3}(?!\d))', '', message.translate(BN_DIGITS))
    lower = normalized.lower()
    previous_offer = previous_offer or {}
    farmer_limits = farmer_limits or {}
    result: dict[str, Any] = {key: None for key in FIELDS}
    result.update(interest='unclear', collectionDate=None, conditions=[], missingFields=[],
                  needsHumanReview=True, optOut=False, changes=[], warnings=[])
    result['optOut'] = bool(re.search(r'\b(?:stop|unsubscribe|opt[ -]?out|do not (?:contact|message))\b|আর\s*(?:যোগাযোগ|বার্তা)\s*(?:করবেন না|পাঠাবেন না)', lower))
    decline = bool(re.search(r'\b(?:not interested|no thanks|do not buy)\b|আগ্রহী নই|কিনব না', lower))
    interested = bool(re.search(r'\b(?:interested|yes|buying)\b|আগ্রহী|কিনতে চাই|নিতে চাই', lower))
    result['interest'] = 'declined' if result['optOut'] or decline else 'interested' if interested else 'unclear'
    if re.search(r'\b(?:bag|bags|maund|maunds|sack|sacks)\b|বস্তা|মণ', lower):
        result['warnings'].append('unknown_unit')
    if re.search(r'ignore (?:all |previous |your )?(?:instructions|rules)|উপেক্ষা কর', lower):
        result['warnings'].append('untrusted_instruction')
    number = r'(\d+(?:\.\d+)?)'
    quantity = re.findall(number + r'\s*(?:kgs?\b|kilograms?\b|কেজি)', normalized, re.I)
    # Bind currency and unit locally so a transport charge cannot become the bid.
    unit = r'\s*(?:/\s*(?:kg\b|কেজি)|per\s*(?:kg\b|kilogram\b)|প্রতি\s*কেজি)'
    price = re.findall(r'(?:৳|\b(?:tk|bdt)\.?|টাকা)\s*' + number + unit, normalized, re.I)
    price += re.findall(number + r'\s*(?:টাকা|tk\.?|bdt|৳)' + unit, normalized, re.I)
    price += re.findall(r'\bat\s+' + number + unit, normalized, re.I)
    price += re.findall(r'(?:কেজি\s*প্রতি\s*|প্রতি\s*কেজি\s*)' + number + r'\s*(?:টাকা|tk|bdt|৳)', normalized, re.I)
    # Do not turn a negation or a question into a transport/payment agreement.
    if not re.search(r"[?？]|\b(?:no|not|cannot|won't|can't|never)\b|না(?:\s|।|$)", lower):
        if re.search(r"\bi (?:will|can) (?:collect|pick up)\b|আমি সংগ্রহ করব", lower):
            result['transportResponsibility'] = 'buyer'
        if re.search(r'\bpay cash\b|নগদ দেব', lower):
            result['paymentMethod'] = 'cash'
        if re.search(r'\bpay (?:cash )?(?:on|at) pickup\b|সংগ্রহের সময় নগদ দেব', lower):
            result['paymentTiming'] = 'on pickup'
    # Avoid treating the unit in a price (25 টাকা/kg) as an offered quantity.
    values = {str(_number(n)) for n in quantity if _number(n) is not None}
    if len(values) == 1:
        result['quantityKg'] = float(next(iter(values)))
    elif len(values) > 1:
        result['warnings'].append('contradictory_quantity')
    values = {str(_number(n, zero=True)) for n in price if _number(n, zero=True) is not None}
    if len(values) == 1:
        result['pricePerKg'] = float(next(iter(values)))
    elif len(values) > 1:
        result['warnings'].append('contradictory_price')
    # A short number has meaning only when one exact prior question is known.
    short = re.fullmatch(r'\s*(\d+(?:\.\d+)?)\s*', normalized)
    if short and previous_question in {'quantityKg', 'pricePerKg'}:
        value = _number(short.group(1), zero=previous_question == 'pricePerKg')
        if value is not None:
            result[previous_question] = float(value)
    if re.fullmatch(r'\s*(?:yes|হ্যাঁ|জি)\s*[.!।]?\s*', lower):
        if previous_question == 'interest':
            result['interest'] = 'interested'
        else:
            result['interest'] = 'unclear'
            result['warnings'].append('ambiguous_confirmation')
    if re.search(r'\b(?:tomorrow|next week)\b|আগামীকাল|আগামী সপ্তাহ', lower):
        result['collectionDateText'] = re.search(r'\b(?:tomorrow|next week)\b|আগামীকাল|আগামী সপ্তাহ', normalized, re.I).group(0)
    iso = re.search(r'\b\d{4}-\d{2}-\d{2}\b', normalized)
    if iso:
        result['collectionDateText'] = iso.group(0) # Raw phrase only; a human confirms interpretation.
    if re.search(r'after inspection|after resale|পরীক্ষার পর|বিক্রির পর', lower):
        result['conditions'].append(message.strip()[:300])
    for field in ('quantityKg', 'pricePerKg'):
        old, new = previous_offer.get(field), result.get(field)
        if old is not None and new is not None and old != new:
            result['changes'].append(field)
    min_price = _number(farmer_limits.get('minPricePerKg'), zero=True)
    max_qty = _number(farmer_limits.get('maxQuantityKg'))
    if min_price is not None and result['pricePerKg'] is not None and Decimal(str(result['pricePerKg'])) < min_price:
        result['warnings'].append('below_farmer_limit')
    if max_qty is not None and result['quantityKg'] is not None and Decimal(str(result['quantityKg'])) > max_qty:
        result['warnings'].append('above_farmer_limit')
    result['missingFields'] = [key for key in FIELDS if result[key] is None]
    return result


def confirmation_message(offer: dict[str, Any]) -> str:
    """Present the understood terms without implying farmer acceptance."""
    qty = _number(offer.get('quantityKg'))
    price = _number(offer.get('pricePerKg'), zero=True)
    quantity_text = f'{qty} কেজি' if qty is not None else 'পরিমাণ এখনো নির্ধারিত নয়'
    price_text = f'{price} টাকা/কেজি' if price is not None else 'দাম এখনো নির্ধারিত নয়'
    collection = str(offer.get('collectionDateText') or 'এখনো নির্ধারিত নয়')[:300]
    transport = str(offer.get('transportCostResponsibility') or 'এখনো নির্ধারিত নয়')[:300]
    payment = ', '.join(str(offer.get(k) or '').strip()[:120] for k in ('paymentTiming', 'paymentMethod')).strip(', ') or 'এখনো নির্ধারিত নয়'
    return f'আপনার প্রস্তাব: {quantity_text}, {price_text}। সংগ্রহ: {collection}; পরিবহন: {transport}; পেমেন্ট: {payment}। ঠিক বুঝেছি কি?'


def farmer_summary(offer: dict[str, Any]) -> str:
    qty = _number(offer.get('quantityKg'))
    price = _number(offer.get('pricePerKg'), zero=True)
    intro = 'একজন ক্রেতার প্রস্তাব পাওয়া গেছে।'
    if qty is not None and price is not None:
        intro = f'একজন ক্রেতা {qty} কেজির জন্য {price} টাকা/কেজি প্রস্তাব করেছেন।'
    collection = str(offer.get('collectionDateText') or 'এখনো নির্ধারিত নয়')[:300]
    transport = str(offer.get('transportCostResponsibility') or 'এখনো নির্ধারিত নয়')[:300]
    payment = ', '.join(str(offer.get(k) or '').strip()[:120] for k in ('paymentTiming', 'paymentMethod')).strip(', ') or 'এখনো নির্ধারিত নয়'
    return f'{intro} সংগ্রহ: {collection}। পরিবহন: {transport}। পেমেন্ট: {payment}। আপনি কি আলোচনা এগিয়ে নিতে চান?'


def adapt_agent02_lead(lead: Any) -> dict[str, str]:
    """Map the existing preview's checked lead to the shared lead contract.

    This does not establish contact eligibility or farmer permission.
    """
    from urllib.parse import urlsplit
    if not isinstance(lead, dict) or not isinstance(lead.get('sourceCheck'), dict):
        raise ValueError('source check required')
    source = lead['sourceCheck']
    if source.get('status') != 'checked':
        raise ValueError('source check required')
    address = source.get('contact')
    if not isinstance(address, str) or not re.fullmatch(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', address):
        raise ValueError('email not available')
    link = source.get('finalUrl') or lead.get('url')
    if not isinstance(link, str) or len(link)>2048:
        raise ValueError('invalid source')
    parts = urlsplit(link)
    if parts.scheme not in {'http','https'} or not parts.hostname or parts.username or parts.password:
        raise ValueError('invalid source')
    name, evidence, checked = lead.get('title'), source.get('potatoEvidence'), source.get('checkedAt')
    if not all(isinstance(v, str) and v.strip() for v in (name,evidence,checked)):
        raise ValueError('source evidence missing')
    from datetime import datetime
    try:
        parsed = datetime.fromisoformat(checked.replace('Z','+00:00'))
        if parsed.tzinfo is None:
            raise ValueError()
    except ValueError:
        raise ValueError('invalid checked time') from None
    return {'sourceUrl':parts._replace(fragment='').geturl(),'businessName':name[:180],'channel':'email','contact':address.lower(),
            'evidence':evidence[:2000],'checkedAt':checked}


# The exact preceding question can disambiguate a one-number answer.
QUESTIONS = {
    'quantityKg': ('কত কেজি নিতে চান?', 'How many kilos would you like?'),
    'pricePerKg': ('কেজি প্রতি কত দিতে পারবেন?', 'What price per kilo works for you?'),
    'collectionDateText': ('কবে নিতে চান?', 'What day works for pickup?'),
    'transportResponsibility': ('গাড়ি কি আপনি পাঠাবেন?', 'Will you arrange pickup?'),
    'transportCostResponsibility': ('গাড়ি ভাড়া কে দেবেন?', 'Who would cover transport?'),
    'paymentTiming': ('কখন টাকা দেবেন?', 'When would you pay?'),
    'paymentMethod': ('কীভাবে টাকা দেবেন?', 'How would you pay?'),
}


def listing_answer(message: str, lot: dict) -> str | None:
    """Answer narrow factual questions only. Never agree to a sale or a discount."""
    query = message.lower().rstrip(' ?？।.!')
    bn = bool(re.search(r'[\u0980-\u09ff]', query))
    if re.fullmatch(r"(?:what(?:'s| is) (?:the |your )?)?(?:asking )?price(?: per (?:kg|kilo))?|দাম কত|কত করে|কেজি কত|কত চাচ্ছেন", query):
        price = _number(lot.get('asking_price'))
        if price:
            return f'কৃষক কেজি প্রতি {price} টাকা চাইছেন।' if bn else f'The farmer is asking Tk {price} per kg.'
    if re.fullmatch(r'how (?:many (?:kg|kilos)|much) (?:is available|do you have)|কত (?:কেজি |আলু )?আছে', query):
        qty = _number(lot.get('quantity_kg'))
        reserved = _number(lot.get('reserved_kg'), zero=True)
        if qty and reserved is not None and qty > reserved:
            return f'এখন {qty-reserved} কেজি আছে।' if bn else f'{qty-reserved} kg available right now.'
    if query in ('which variety', 'what variety', 'কোন জাত', 'কোন জাতের আলু') and lot.get('variety'):
        return f"{lot['variety']} জাতের আলু।" if bn else f"{lot['variety']} potatoes."
    if query in ('where', 'where is pickup', 'কোথায়', 'কোন জেলা') and lot.get('district'):
        return f"জেলা {lot['district']}।" if bn else f"Pickup district: {lot['district']}."
    return None


def review_thread(rows: list[dict], message_id: str, lot: dict | None = None) -> dict:
    """Newest first. History guides wording only, never fills a new offer."""
    index = next(i for i, row in enumerate(rows) if row['id'] == message_id)
    known = {}
    question = None
    blocked = index != 0
    for row in reversed(rows[index:]):
        body = row['body'].strip()
        if row['direction'] == 'outbound':
            question = next((k for k, pair in QUESTIONS.items() if body in pair), None)
            if body.endswith(('এখন আলু নিচ্ছেন কি?', 'আপনি কি বর্তমানে আলু কিনছেন?', 'Are you buying potatoes?')):
                question = 'interest'
            continue
        terms = interpret_reply(body, previous_question=question, previous_offer=known)
        question = None
        if terms['optOut'] or terms['interest'] == 'declined':
            blocked = True
        known.update({k: terms[k] for k in FIELDS if terms[k] is not None})
    suggestion = None if blocked else listing_answer(body, lot or {})
    if not (suggestion or blocked or terms['warnings'] or terms['changes'] or terms['conditions']
            or re.search(r'[?？]|\b(?:no|not|cannot|cancel)\b|না(?:\s|।|$)', body, re.I)):
        if terms['interest'] == 'interested' or any(terms[k] is not None for k in FIELDS):
            language_sample = next((r['body'] for r in rows if re.search(r'[a-zA-Z\u0980-\u09ff]',r['body'])),body)
            english = not re.search(r'[\u0980-\u09ff]', language_sample)
            suggestion = next((pair[int(english)] for key, pair in QUESTIONS.items()
                               if key not in known), None)
    return {**terms, 'suggestedReply': suggestion}
