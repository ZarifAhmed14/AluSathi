import unittest
from unittest.mock import AsyncMock, patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from ml.agent03_api import router

app=FastAPI();app.include_router(router)
USER={'id':'11111111-1111-4111-8111-111111111111'}

class Agent03ApiTests(unittest.TestCase):
    def setUp(self): self.client=TestClient(app)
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

if __name__=='__main__': unittest.main()
