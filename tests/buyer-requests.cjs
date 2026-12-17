const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4193';

(async () => {
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? { channel:process.env.PLAYWRIGHT_CHANNEL } : {});
  try {
    const buyer = await browser.newContext({serviceWorkers:'block'});
    await buyer.addInitScript(() => {
      localStorage.setItem('alusathi-lang','en');
      localStorage.setItem('alusathi-buyer-profile-v1', JSON.stringify({businessName:'Test buyer', phone:'00000000000'}));
    });
    const farmer = await browser.newContext({serviceWorkers:'block'});
    await farmer.addInitScript(() => {
      localStorage.setItem('alusathi-lang','en');
      sessionStorage.setItem('alusathi-role','farmer');
      sessionStorage.setItem('alusathi-demo','true');
    });
    const buyerPage = await buyer.newPage(), farmerPage = await farmer.newPage();
    await buyerPage.goto(base+'/marketplace/buyer.html');
    await buyerPage.getByRole('link',{name:'Post a potato request'}).click();
    const form = buyerPage.locator('#buyer-need-form');
    const date = new Date(Date.now() + 3*86400000).toLocaleDateString('sv-SE', { timeZone:'Asia/Dhaka' });
    async function fill() {
      await form.locator('[name=variety]').fill('Integration Diamant');
      await form.locator('[name=quantity]').fill('760');
      await form.locator('[name=district]').selectOption('Rangpur');
      await form.locator('[name=readyDate]').fill(date);
    }
    await fill();
    await form.getByRole('button',{name:'Save privately'}).click();
    await form.getByText('Saved privately.',{exact:true}).waitFor();
    const endpoint = base+'/api/buyer-requests';
    assert(!(await (await farmer.request.get(endpoint)).json()).some(row=>row.variety==='Integration Diamant'));
    await buyerPage.getByRole('button',{name:'Edit',exact:true}).first().click();
    await form.locator('[name=share]').check();
    await form.getByRole('button',{name:'Publish request'}).click();
    await form.getByText('Request published.',{exact:true}).waitFor();
    await farmerPage.goto(base+'/farmer#profile');
    const card = farmerPage.locator('.profile-sale-section').filter({hasText:'Buyer requests'});
    await card.getByRole('heading',{name:/Integration Diamant/}).waitFor();
    assert.equal(await card.getByRole('link',{name:/Call buyer/}).getAttribute('href'),'tel:00000000000');
    const request = (await (await farmer.request.get(endpoint)).json()).find(row=>row.variety==='Integration Diamant');
    const headers = {'Origin':base,'X-AluSathi-Request':'1','Content-Type':'application/json'};
    assert.equal((await farmer.request.delete(endpoint+'?id='+request.id,{headers})).status(),404);
    await buyerPage.getByRole('button',{name:'Pause',exact:true}).click();
    await form.getByText('Request closed.',{exact:true}).waitFor();
    await farmerPage.reload();
    await card.getByText('No active buyer requests yet.').waitFor();
    console.log('PASS: private draft, opted-in publication, separate farmer profile, owner-only close, and removal.');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
