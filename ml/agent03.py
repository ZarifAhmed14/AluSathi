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
    price = _number(lot.get('asking_price'), zero=True)
    ready = str(lot.get('ready_date') or '').strip()
    parts = ['আসসালামু আলাইকুম। আমি আলুসাথীর স্বয়ংক্রিয় সহকারী, একজন কৃষকের পক্ষে যোগাযোগ করছি।']
    details = ' '.join(filter(None, [f'{area}-তে' if area else '', f'{qty} কেজি' if qty is not None else '', f'{variety} আলু' if variety else 'আলু']))
    if area or qty is not None or variety:
        parts.append(f'তাঁর কাছে {details} আছে।')
    if price is not None:
        parts.append(f'চাওয়া দাম {price} টাকা/কেজি।')
    if re.fullmatch(r'\d{4}-\d{2}-\d{2}', ready):
        from datetime import date
        try:
            date.fromisoformat(ready)
            parts.append(f'{ready} থেকে সংগ্রহ করা যাবে।')
        except ValueError:
            pass
    parts.append('আপনি কি বর্তমানে আলু কিনছেন?')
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
    allowed = set(FIELDS) | {'interest', 'collectionDate', 'conditions', 'missingFields', 'needsHumanReview', 'optOut'}
    if not isinstance(value, dict) or set(value) - allowed:
        raise ValueError('invalid interpretation')
    if value.get('interest') not in {'interested', 'declined', 'unclear'}:
        raise ValueError('invalid interest')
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
    for field in ('conditions', 'missingFields'):
        if not isinstance(value.get(field), list) or len(value[field]) > 30 or any(not isinstance(x, str) or len(x) > 300 for x in value[field]):
            raise ValueError('invalid list')
    # Interpretation is advisory until a human checks the original message.
    return {**value, 'needsHumanReview': True}
