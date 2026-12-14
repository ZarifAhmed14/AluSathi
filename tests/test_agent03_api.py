import unittest
from unittest.mock import AsyncMock, patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from ml.agent03_api import router

app=FastAPI();app.include_router(router)
USER={'id':'11111111-1111-4111-8111-111111111111'}

class Agent03ApiTests(unittest.TestCase):
    def setUp(self): self.client=TestClient(app)
    def test_session_token_is_verified_and_scopes_farmer_offers(self):
        token = "test-access-token-123"
        with patch("ml.agent03_api.auth_call",return_value=USER) as verify, patch("ml.agent03_api.api",return_value=[]) as query:
            response=self.client.get("/agent03/offers", headers={"Authorization":"Bearer "+token})
            self.assertEqual(response.status_code,200)
            verify.assert_called_once_with("user", token=token)
            self.assertEqual(query.call_args.kwargs["token"],token)
        self.assertEqual(self.client.get("/agent03/offers",headers={"Authorization":"Bearer bad"}).status_code,401)

    def test_non_operator_cannot_read_admin_data(self):
        with patch('ml.agent03_api.current_user',new=AsyncMock(return_value=(USER,'token'))), patch('ml.agent03_api.api',return_value=[]):
            self.assertEqual(self.client.get('/agent03/admin').status_code,403)
    def test_missing_provider_is_blocked(self):
        with patch('ml.agent03_api.guard',new=AsyncMock(return_value={})), patch('ml.agent03_api.operator',new=AsyncMock(return_value=(USER,'token'))):
            r=self.client.post('/agent03/send',json={});self.assertEqual(r.status_code,503);self.assertIn('not configured',r.json()['detail'])
    def test_approval_requires_explicit_farmer_permission(self):
        with patch('ml.agent03_api.guard',new=AsyncMock(return_value={'farmerPermission':False})), patch('ml.agent03_api.operator',new=AsyncMock(return_value=(USER,'token'))):
            self.assertEqual(self.client.post('/agent03/approve',json={}).status_code,400)
    def test_invalid_offer_is_not_published(self):
        with patch('ml.agent03_api.guard',new=AsyncMock(return_value={'reviewed':True,'terms':{'interest':'interested'}})), patch('ml.agent03_api.operator',new=AsyncMock(return_value=(USER,'token'))):
            self.assertEqual(self.client.post('/agent03/offer',json={}).status_code,400)

    def test_draft_uses_one_joined_read(self):
        lot = {'quantity_kg':1000,'reserved_kg':200,'variety':'Diamond'}
        with (patch('ml.agent03_api.guard',new=AsyncMock(return_value={'conversationId':USER['id']})),
              patch('ml.agent03_api.operator',new=AsyncMock(return_value=(USER,'token'))),
              patch('ml.agent03_api.api',return_value=[{'market_lots':lot}]) as lookup,
              patch('ml.agent03_api.rpc',return_value={}) as save):
            self.assertEqual(self.client.post('/agent03/draft',json={}).status_code,200)
            lookup.assert_called_once()
            self.assertIn('market_lots!inner',lookup.call_args.args[0])
            self.assertIn('800 কেজি',save.call_args.args[2]['p_body'])

if __name__=='__main__': unittest.main()
