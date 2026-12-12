const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL || 'http://127.0.0.1:4182';

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    const result = await page.evaluate(async () => {
      const { modelAssets, loadModel } = await import('/src/lib/model-assets.ts');
      const { potatoImageTensor } = await import('/src/lib/potato-image.ts');
      const { scanPotatoVarietyOffline } = await import('/src/lib/variety-offline-model.ts');
      const { scanPotatoLeafOffline } = await import('/src/lib/leaf-offline-model.ts');
      const { scanPotatoLeafOffline: disease } = await import('/src/lib/disease-leaf-offline-model.ts');
      const photo = async url => new File([await (await fetch(url)).blob()], 'photo.jpg', { type: 'image/jpeg' });
      const potato = await photo('/tests/fixtures/potato-diamant.jpg');
      const leaf = await photo('/tests/fixtures/leaf-field-potato.jpg');
      const session = await loadModel('potato_variety.onnx');
      const output = await session.run({ [session.inputNames[0]]: await potatoImageTensor(potato) });
      return {
        plantHash: modelAssets['potato_leaf.onnx'].sha256,
        diseaseHash: modelAssets['potato_leaf_disease.onnx'].sha256,
        plant: await scanPotatoLeafOffline(leaf), disease: await disease(leaf),
        variety: await scanPotatoVarietyOffline(potato, true),
        rejected: await scanPotatoVarietyOffline(potato, false),
        varietyClasses: output.logits.data.length, knownOutputs: output.known_logit.data.length,
      };
    });
    assert.notEqual(result.plantHash, result.diseaseHash);
    assert.equal(result.plant.label, 'potato_plant');
    assert.equal(result.disease.label, 'unknown');
    assert(result.disease.rejection_reasons.includes('field_validation_pending'));
    assert.equal(result.varietyClasses, 3);
    assert.equal(result.knownOutputs, 1);
    assert.equal(result.rejected, null);
    assert(result.variety === null || ['diamant', 'asterix', 'lal_pakri'].includes(result.variety.label));
    console.log('PASS: distinct plant/disease models, disease validation guard and three-variety rejection model all execute.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
