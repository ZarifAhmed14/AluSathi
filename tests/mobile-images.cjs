const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4176';

async function imageGeometry(page, selector) {
  await page.locator(selector).first().scrollIntoViewIfNeeded();
  await page.locator(selector).evaluateAll(async images => {
    await document.fonts.ready;
    await Promise.all(images.map(image => image.decode().catch(() => {})));
  });
  return page.locator(selector).evaluateAll(images => images.map(image => {
    const rect = image.getBoundingClientRect(), parent = image.parentElement.getBoundingClientRect(), style = getComputedStyle(image);
    const natural = image.naturalWidth / image.naturalHeight, frame = rect.width / rect.height;
    const visible = style.objectFit === 'cover' ? Math.min(natural / frame, frame / natural) : 1;
    return { source: image.getAttribute('src'), naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight, x: rect.x, width: rect.width, height: rect.height, parentX: parent.x, parentWidth: parent.width, parentHeight: parent.height, fit: style.objectFit, position: style.objectPosition, visible };
  }));
}
function fullImages(images, width) {
  for (const image of images) {
    assert(image.naturalWidth && image.width && image.height, `Image did not load: ${JSON.stringify(image)}`);
    assert(image.x >= -1 && image.x + image.width <= width + 1, `Image is sidelined: ${JSON.stringify(image)}`);
    assert(image.visible >= .98, `Image is cropped: ${JSON.stringify(image)}`);
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    fs.mkdirSync('test-results', { recursive: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await page.addInitScript(() => {
      localStorage.setItem('alusathi-lang', 'bn');
      sessionStorage.setItem('alusathi-demo', 'true');
      sessionStorage.setItem('alusathi-role', 'farmer');
    });
    const homeImages = '.home-audience-farmer .workflow-art-wrap > img, .home-audience-buyer .business-art-wrap > img';
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    const desktop = (await imageGeometry(page, homeImages)).map(({ source, x, width, height, fit, position }) => ({ source, x, width, height, fit, position }));
    if (process.env.SAVE_IMAGE_BASELINE === '1') {
      fs.writeFileSync('test-results/mobile-images-desktop-before.json', JSON.stringify(desktop));
      console.log('Saved desktop image geometry before the mobile fix.');
      return;
    }
    if (fs.existsSync('test-results/mobile-images-desktop-before.json')) assert.deepEqual(desktop, JSON.parse(fs.readFileSync('test-results/mobile-images-desktop-before.json', 'utf8')), 'Desktop image layout must stay unchanged');
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(BASE);
      fullImages(await imageGeometry(page, homeImages), width);
      for (const audience of ['farmer', 'buyer']) {
        for (const index of [0, 1]) {
          await page.locator(`.${audience}-tools button`).nth(index).click();
          fullImages(await imageGeometry(page, homeImages), width);
        }
        if (width === 390) await page.locator(`.home-audience-${audience}`).screenshot({ path: `test-results/mobile-images-${audience}-after.png` });
      }
      for (const [path, selector] of [
        ['/farmer#season', '.farmer-season-banner img'],
        ['/farmer#market', '.farmer-market-banner'],
        ['/selling-preparation', '.farmer-selling-banner'],
      ]) {
        await page.goto(BASE + path);
        await page.locator(selector).waitFor();
        fullImages(await imageGeometry(page, selector), width);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Page overflow: ${path} at ${width}`);
        if (width === 390) await page.screenshot({ path: `test-results/mobile-banner-${path.split('#').pop().replaceAll('/', '')}-after.png` });
      }
      for (const [path, selector, ratio] of [
        ['/farmer#photos', '.farmer-photo-scene', 2170 / 278],
        ['/farmer#diary', '.farmer-ledger-banner', 2172 / 304],
      ]) {
        await page.goto(BASE + path);
        const box = await page.locator(selector).boundingBox();
        assert(box && Math.abs(box.width / box.height - ratio) < .03, `Banner cropped: ${path} at ${width}`);
      }
      await page.evaluate(() => sessionStorage.setItem('alusathi-role', 'buyer'));
      for (const hash of ['', '#buyer-plan', '#transport', '#notebook', '#saved']) {
        await page.goto(BASE + '/marketplace/buyer.html' + hash);
        await page.waitForTimeout(300);
        for (const frame of await page.locator('.buyer-market-banner, .buyer-offers-banner').all()) {
          if (!await frame.isVisible()) continue;
          const box = await frame.boundingBox();
          assert(Math.abs(box.width / box.height - 2172 / 304) < .1, `Buyer banner cropped at ${width}: ${hash}`);
          const content = await frame.contentFrame();
          fullImages(await imageGeometry(content, '.banner > img'), Math.round(box.width));
        }
        if (await page.locator('.buyer-transport-banner img').isVisible()) fullImages(await imageGeometry(page, '.buyer-transport-banner img'), width);
        for (const selector of ['.buyer-notebook-banner', '.buyer-purchases-banner img']) {
          if (await page.locator(selector).isVisible()) fullImages(await imageGeometry(page, selector), width);
        }
        if (!hash) {
          await page.locator('.catalogue-card-identity .lot-photo').evaluateAll(images => images.forEach(image => {
            const slide = image.closest('.catalogue-row-gallery-slide');
            const gallery = image.closest('.public-sample-gallery');
            if (!slide || [...slide.parentElement.children].indexOf(slide) === Number(gallery?.dataset.index || 0)) image.classList.add('image-check-active');
          }));
          const photos = page.locator('.image-check-active');
          assert(await photos.count(), 'Buyer listing photos must be checked');
          // Each row is scrolled into view separately; carousel siblings stay intentionally offscreen.
          for (const photo of await photos.all()) {
            await photo.scrollIntoViewIfNeeded();
            await photo.evaluate(image => image.classList.add('image-check-current'));
            fullImages(await imageGeometry(page, '.image-check-current'), width);
            await photo.evaluate(image => image.classList.remove('image-check-current'));
          }
        }
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `Buyer overflow at ${width}: ${hash}`);
        if (width === 390) await page.screenshot({ path: `test-results/mobile-buyer-${hash.slice(1) || 'listings'}-after.png` });
      }
      await page.evaluate(() => sessionStorage.setItem('alusathi-role', 'farmer'));
      console.log(`Mobile images and banners passed at ${width}px.`);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
