const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');

async function main() {
  const output = await fs.mkdtemp(path.join(os.tmpdir(), 'xps-en-'));
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
  try {
    const context = await browser.newContext({offline:true, viewport:{width:1360,height:900}});
    const errors = [];
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
    const page = await context.newPage();
    const clean = text => assert.doesNotMatch(text, /\p{Script=Han}|\b(?:undefined|NaN)\b/u);
    const pagePath = path.resolve(__dirname, '../../XPS-Interpretation-EN.html');
    await page.goto(pathToFileURL(pagePath).href);
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
    assert.equal(await page.locator('aside .settings').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(45, 52, 54)');
    const raw = await fs.readFile(process.argv[2]);
    await page.click('#importBtn');
    await page.setInputFiles('#upload', {name:'measurement.vms', mimeType:'application/octet-stream', buffer:raw});
    await page.locator('#importDialog').waitFor({state:'hidden'});
    await page.click('[data-file="7"]');
    await page.click('[data-tab="fit"]');
    await page.click('#solve');
    assert.ok(await page.evaluate(() => Number.isFinite(current().result?.r2)));
    const tabs = await page.locator('#tabs button:visible').evaluateAll(buttons => buttons.map(button => button.dataset.tab));
    for (const tab of tabs) {
      await page.click(`[data-tab="${tab}"]`);
      clean(await page.locator('body').innerText());
    }
    await page.click('#watchBtn');
    await page.click('#addFocus');
    await page.selectOption('#focusPeak',{index:1});
    await page.click('#commitFocus');
    await page.locator('#focusDialog').waitFor({state:'hidden'});
    await page.click('[data-tab="peaks"]');
    await page.screenshot({path:path.join(output,'desktop.png')});
    async function download(id, report=false) {
      await page.click(report?'#reportBtn':'#exportBtn');
      const pending = page.waitForEvent('download');
      await page.click(id);
      const file = await pending;
      const saved = path.join(output,file.suggestedFilename());
      await file.saveAs(saved);
      const content = await fs.readFile(saved,'utf8');
      clean(content);
      if (report) assert.equal(content, await page.locator('#reportFrame').getAttribute('srcdoc'));
      await page.click(report?'#reportClose':'#exportDialog .close');
      return {saved,content};
    }
    const report = await download('#reportSave',true);
    const reopened = await context.newPage();
    await reopened.goto(pathToFileURL(report.saved).href);
    assert.equal(await reopened.locator('html').getAttribute('lang'),'en');
    assert.equal(await reopened.locator('script').count(),0);
    clean(await reopened.locator('body').innerText());
    for (const [id, header] of [['#csvPeaks','ranking_status'],['#csvFit','model_orbital'],['#csvData','BE_before_shift_eV'],['#exportFocus','selection_source']]) {
      const csv = (await download(id)).content;
      assert.ok(csv.split('\r\n')[0].includes(header));
      assert.ok(csv.split('\r\n').length > 1);
    }
    const project = await download('#saveProject');
    const original = JSON.parse(project.content);
    await page.click('#importBtn');
    await page.setInputFiles('#project',project.saved);
    await page.locator('#importDialog').waitFor({state:'hidden'});
    const restored = await page.evaluate(()=>JSON.parse(projectText()));
    for (const key of ['format','active','files','series','study','watch']) assert.deepEqual(restored[key],original[key]);
    const preserves = (expected, actual) => {
      if (expected === null || typeof expected !== 'object') return assert.equal(actual,expected);
      if (Array.isArray(expected)) assert.equal(actual.length,expected.length);
      for (const key of Object.keys(expected)) preserves(expected[key],actual[key]);
    };
    preserves(original.joint,restored.joint);
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    clean(await page.locator('body').innerText());
    assert.deepEqual(errors,[]);
    console.log(`Chrome ${browser.version()}: ${tabs.length} panels, fit, report, 4 CSVs and project round trip; 0 pageerrors. ${output}`);
  } finally {
    await browser.close();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
