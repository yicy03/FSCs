// Run from the repository root with Playwright and Chromium installed.
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const targets={'JV-Interpretation':2,'EQE-Interpretation':2,'JV-EQE-Studio':2,'GIWAXS-Interpretation':2,
  'PL-EL-Interpretation':4,'XRD-Interpretation':3,'IR-Raman-Interpretation':2,'IR-Interpretation':2,
  'NMR-Interpretation':3,'XPS-Interpretation':2};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PW_BROWSER||undefined});
 let errors=0;
 const fail=(...msg)=>{console.error('FAIL',...msg);errors++};
 const width=Number(process.env.WIDTH||1320);
 const page=await browser.newPage({viewport:{width,height:850},reducedMotion:width<700?'reduce':'no-preference'});
 page.setDefaultTimeout(2200);
 page.on('pageerror',e=>fail(page.url(),e.message.slice(0,130)));
 const capture=async name=>{
   if(process.env.CAPTURE) await page.screenshot({path:`${process.env.CAPTURE}/${width}-${name}.png`});
 };
 for(const lang of ['zh','en']){
   await page.goto(pathToFileURL('Analysis-Tools.html')+'?lang='+lang);
   const links=await page.locator('a.guide-link').evaluateAll(links=>links.map(a=>a.href));
   assert.equal(links.length,10);
   assert(links.includes('https://yicy03.github.io/FSCs/PV-Tools'+(lang==='en'?'-EN':'')+'.html#guide'));
   assert(await page.locator('a.guide-link').evaluateAll(links=>links.every(a=>{
     a.scrollIntoView({block:'center'});
     const r=a.getBoundingClientRect();
     return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===a;
   })), 'guide link hit testing');
   await page.evaluate(()=>window.scrollTo(0,0));
   await capture(lang);
   for(const [name,count] of Object.entries(targets)){
    const file=name+(lang==='en'?'-EN':'')+'.html';
    const url=pathToFileURL(file)+'#guide';
    try{
      if(name!=='IR-Interpretation')assert(links.includes(url)||links.includes('https://yicy03.github.io/FSCs/'+file+'#guide'),url);
      await page.goto(url);
      const g=page.locator('#fscs-guide-root'), dlg=g.locator('dialog'), tabs=g.locator('nav button');
      await dlg.waitFor();
      assert.equal(await dlg.getAttribute('lang'),lang);
      assert.equal(await tabs.count(),count);
      const time=()=>g.locator('svg').evaluate(s=>s.getCurrentTime());
      for(let i=0;i<count;i++){
        await tabs.nth(i).click();
        assert.equal(await tabs.nth(i).getAttribute('aria-pressed'),'true');
        assert.equal(await g.locator('p').count(),5);
        assert(await g.locator('animateMotion').count()>0);
        assert(await dlg.evaluate(d=>d.scrollWidth<=d.clientWidth+1),'overflow');
        if(i===0&&await g.locator('svg').evaluate(s=>s.animationsPaused())!==(width<700))fail(file,'motion');
        if(process.env.CAPTURE&&(i===0||name==='PL-EL-Interpretation'))await capture(file+i);
      }
      const range=g.locator('input');
      await range.fill('240');
      assert(Math.abs(await time()-2.4)<.05);
      await g.locator('#replay').click();
      await page.waitForTimeout(100);
      await g.locator('#toggle').click();
      const t=await time();
      assert(t>0&&t<2.4);
      await page.waitForTimeout(40);
      assert.equal(await time(),t);
      await g.locator('#back').click();
      await dlg.waitFor({state:'hidden'});
      await page.waitForTimeout(60);
      await capture(file);
      const launch=page.locator('.fscs-guide:visible').first();
      const snapshot=()=>page.evaluate(()=>JSON.stringify(Array.from(document.querySelectorAll('input,select,textarea'),el=>[el.id,el.value,el.checked])));
      const before=await snapshot();
      await launch.click();
      await dlg.waitFor();
      await page.keyboard.press('Escape');
      await dlg.waitFor({state:'hidden'});
      assert.equal(await snapshot(),before,'workspace changes');
      if(name==='IR-Raman-Interpretation'){
        await page.locator(lang==='en'?'#langCN':'#langEN').click();
        await launch.click();
        assert.equal(await dlg.getAttribute('lang'),lang==='en'?'zh':'en');
        await g.locator('#back').click();
      }
      if(['JV-Interpretation','EQE-Interpretation'].includes(name)){
        await page.locator('.welcome button:not(.fscs-guide)').first().click();
        const old=await snapshot();
        await page.locator('.header-actions .fscs-guide').click();
        await dlg.waitFor();
        await g.locator('#back').click();
        await page.locator('.header-actions .fscs-guide').waitFor();
        assert.equal(await snapshot(),old,'workspace changes');
      }
      console.log('OK',file,count);
    }catch(e){fail(file,e.message.slice(0,210))}
   }
 }
 await browser.close();
 if(errors)process.exitCode=1;
})().catch(e=>{console.error(e);process.exit(1)});
