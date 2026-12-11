import unittest
from ml.agent03 import opening_message, approval_fingerprint, send_gate, clarification, validate_interpretation

class Agent03Tests(unittest.TestCase):
    def test_opening_uses_only_known_fields(self):
        msg = opening_message({'district':'ঢাকা', 'quantity_kg':500, 'variety':'ডায়মন্ড', 'asking_price':25, 'ready_date':'2026-12-20', 'mobile':'private'})
        self.assertIn('500 কেজি', msg); self.assertIn('25 টাকা', msg)
        self.assertNotIn('private', msg); self.assertNotIn('[', msg)
        self.assertNotIn('সংগ্রহ করা যাবে', opening_message({'ready_date':'invalid'}))
    def test_approval_changes_with_message_and_recipient(self):
        args = dict(lot_id='l',lead_id='b',channel='email',recipient='a@example.test',message='one',lot_version='1')
        approved = approval_fingerprint(**args)
        args['message']='two'
        self.assertNotEqual(approved, approval_fingerprint(**args))
        self.assertEqual(send_gate(approved_fingerprint=approved,current_fingerprint=approval_fingerprint(**args),eligible=True,opted_out=False,provider_configured=True,outcome=None),'approval_required')
    def test_gates(self):
        kw=dict(approved_fingerprint='x',current_fingerprint='x',eligible=True,opted_out=False,provider_configured=False,outcome=None)
        self.assertEqual(send_gate(**kw),'configuration_required')
        self.assertEqual(send_gate(**{**kw,'opted_out':True}),'opted_out')
        self.assertEqual(send_gate(**{**kw,'eligible':False}),'eligibility_required')
        self.assertEqual(send_gate(**{**kw,'outcome':'uncertain','provider_configured':True}),'reconciliation_required')
        self.assertEqual(send_gate(**{**kw,'outcome':'sending','provider_configured':True}),'reconciliation_required')
    def test_clarification_only_asks_missing(self):
        text=clarification({'quantityKg':500,'pricePerKg':25})
        self.assertNotIn('কত কেজি',text);self.assertNotIn('কত দাম',text)
        self.assertIn('পরিবহন',text)
        self.assertNotIn('কীভাবে', clarification({'paymentMethod':'cash'}))
        self.assertNotIn('কখন ও', clarification({'paymentTiming':'today'}))
    def test_invalid_or_truncated_output_rejected(self):
        with self.assertRaises(ValueError): validate_interpretation({'interest':'interested'})
        with self.assertRaises(ValueError): validate_interpretation('truncated')
        value={'interest':'unclear','needsHumanReview':False,'optOut':False,'conditions':['payment after resale'],'missingFields':['quantityKg']}
        self.assertTrue(validate_interpretation(value)['needsHumanReview'])
        with self.assertRaises(ValueError): validate_interpretation({**value,'quantityKg':float('nan')})

if __name__ == '__main__': unittest.main()
