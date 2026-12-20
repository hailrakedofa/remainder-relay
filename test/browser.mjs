import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const axe=process.env.AXE_PATH || require.resolve('axe-core/axe.min.js');
const core=require('../src/core.cjs');
const dir=new URL('../test-results/',import.meta.url);
const entry=process.env.RELAY_HTML ? pathToFileURL(process.env.RELAY_HTML).href : new URL('../dist/RemainderRelay.html',import.meta.url).href;
if(process.env.RELAY_SCREENSHOTS) await mkdir(dir,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,args:['--no-sandbox']});
const ctx=await browser.newContext({viewport:{width:1370,height:1040},acceptDownloads:true,offline:true});
const page=await ctx.newPage(), pageErrors=[], external=[];
ctx.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url());});
page.on('pageerror',e=>pageErrors.push(e.message));
let count=0;
function equal(actual,expected){count++;assert.equal(actual,expected);}
function ok(value,msg){count++;assert.ok(value,msg);}
const val=sel=>page.locator(sel).inputValue(), txt=sel=>page.locator(sel).textContent();
const fill=(sel,s)=>page.locator(sel).fill(s);
async function capture(locator){
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator(locator).click()]);
  return {name:download.suggestedFilename(),body:await readFile(await download.path(),'utf8')};
}
async function scan(p,label){
  await p.addScriptTag({path:axe});
  const out=await p.evaluate(async()=>await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','best-practice']}}));
  equal(out.violations.map(v=>v.id+': '+v.nodes.map(n=>n.target.join(' '))).join('\n'),'');
  console.log('axe',label);
}
try{
  await page.goto(entry);
  equal(await page.title(),'Remainder Relay · Exact token allocation');
  equal(await txt('#verdict'),'More budget. Less for 2 recipients.');
  ok((await txt('#explanation')).includes('Orbit, Signal lose'));
  equal(await txt('#aTotal'),'25 RLY');equal(await txt('#bTotal'),'26 RLY');equal(await txt('#difference'),'+1');
  equal(await page.locator('#ledger-body tr').count(),6);equal(await txt('#inspect-title'),'Orbit · exact rounding');
  ok((await txt('#audit-lines')).includes('2 · 3 extra units'));ok((await txt('#audit-lines')).includes('4 · 3 extra units'));
  equal(await page.locator('#ledger-body tr').first().locator('td').allTextContents().then(x=>x.join('|')),'Orbit|500|3|2|-1');
  await scan(page,'default desktop');
  if(process.env.RELAY_SCREENSHOTS)await page.screenshot({path:fileURLToPath(new URL('desktop.png',dir)),fullPage:true});
  await page.getByRole('button',{name:'Beacon rounding trace',exact:true}).focus();
  await page.keyboard.press('Enter');
  equal(await txt('#inspect-title'),'Beacon · exact rounding');equal(await page.locator('button[data-choice="beacon"][aria-pressed=true]').count(),2);
  equal(await page.locator('button[data-choice="orbit"][aria-pressed=true]').count(),0);
  await page.locator('#policy').selectOption('floor');
  equal(await txt('#verdict'),'Leftover units stay unassigned.');
  equal(await page.locator('#ledger-footer tr').locator('td').allTextContents().then(x=>x.join('|')),'Unassigned|3|3|0');
  equal(await page.locator('#ledger-body .loss').count(),0);
  const csv=await capture('#export');equal(csv.name,'remainder-relay-audit.csv');
  equal(csv.body,core.auditCSV(core.calculate({...core.EXAMPLE,policy:'floor'})));
  await scan(page,'floor variant');
  await page.locator('#precision').click();
  equal(await txt('#aTotal'),'24.000005 MINT');equal(await txt('#bTotal'),'24.000006 MINT');equal(await txt('#difference'),'+1');
  equal(await page.locator('#precision').getAttribute('aria-pressed'),'true');
  await fill('#a','0.000001');await page.locator('#step').click();equal(await val('#b'),'0.000002');
  await fill('#a','0.0000001');
  ok((await txt('#error')).includes('fractional digits'));ok(await page.locator('#result-data').isHidden());ok(await page.locator('#export').isDisabled());ok(await page.locator('#save').isDisabled());
  await scan(page,'validation failure');
  await fill('#a','0.000001');ok(await page.locator('#error').isHidden());ok(await page.locator('#export').isEnabled());
  const plan=await capture('#save');equal(plan.name,'remainder-relay-plan.json');equal(core.openPlan(plan.body).a,'0.000001');
  await page.locator('#blank').click();equal(await val('#a'),'0');equal(await val('#b'),'0');equal(await txt('#difference'),'0');
  await page.locator('#plan-file').setInputFiles({name:'saved.json',mimeType:'application/json',buffer:Buffer.from(plan.body)});
  await page.locator('#aTotal').filter({hasText:'0.000001 MINT'}).waitFor();
  equal(await val('#a'),'0.000001');equal(await val('#b'),'0.000002');
  await page.locator('#plan-file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"format":"remainder-relay-1","symbol":"<img>"}')});
  await page.locator('#error').waitFor();ok((await txt('#error')).includes('not replaced'));equal(await val('#a'),'0.000001');
  ok(await page.locator('#export').isEnabled());equal(await page.locator('img').count(),0);
  await fill('#csv','A,1\na,3');ok((await txt('#error')).includes('duplicate ID'));ok(await page.locator('#ledger').isHidden());
  await fill('#csv','=SUM(A1),4');ok((await txt('#error')).includes('Line 1'));ok(await page.locator('#export').isDisabled());
  await fill('#csv',Array.from({length:500},(_,i)=>'Group-'+i+','+i).join('\n'));
  equal(await page.locator('#ledger-body tr').count(),500);equal(await page.locator('.strand').count(),8);
  ok((await txt('#overflow')).includes('500'));
  const bigCSV=await capture('#export');equal(bigCSV.body.trim().split('\r\n').length,502);
  await fill('#decimals','0');await fill('#a',String(core.MAX));await fill('#b',String(core.MAX));await page.locator('#step').click();
  ok((await txt('#error')).includes('maximum uint256'));equal(await val('#b'),String(core.MAX));
  await page.locator('#demo').click();
  for(const width of [320,340,360,375,393,412,430,480,520,600,720,767,800,801,820,900,1024,1100,1280,1370,1440,1600,1920]){
    await page.setViewportSize({width,height:850});
    const fit=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>window.innerWidth, setup:document.querySelector('.setup').getBoundingClientRect(), results:document.querySelector('.results').getBoundingClientRect()}));
    ok(!fit.overflow,'page overflow at '+width);
    ok(width<=800?fit.results.top>fit.setup.top:Math.abs(fit.results.top-fit.setup.top)<1,'layout at '+width);
  }
  await page.setViewportSize({width:390,height:850});
  ok(await page.locator('.tableviewport').evaluate(e=>e.clientWidth>=e.scrollWidth),'demo net column fits on phone');
  await page.setViewportSize({width:320,height:850});
  await scan(page,'minimum width');
  await fill('#csv','MaximumWeight,'+core.MAX+'\nOther,'+core.MAX);
  await fill('#a',String(core.MAX-1n));await fill('#b',String(core.MAX));
  ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),'large amounts do not overflow body');
  ok(await page.locator('.tableviewport').evaluate(e=>e.clientWidth<=e.scrollWidth),'ledger stays readable via local scroll');
  await page.locator('#demo').click();
  const touch=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,offline:true});
  touch.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url());});
  const phone=await touch.newPage();
  phone.on('pageerror',e=>pageErrors.push(e.message));await phone.goto(entry);
  await phone.getByRole('button',{name:'Signal rounding trace',exact:true}).tap();
  equal(await phone.locator('#inspect-title').textContent(),'Signal · exact rounding');
  await phone.locator('#precision').tap();
  equal(await phone.locator('#difference').textContent(),'+1');
  await phone.locator('#demo').tap();
  if(process.env.RELAY_SCREENSHOTS){await phone.evaluate(()=>scrollTo(0,0));await phone.screenshot({path:fileURLToPath(new URL('mobile.png',dir)), fullPage:true});}
  await scan(phone,'emulated phone');
  equal(external.length,0);equal(pageErrors.length,0);
  console.log('PASS', count, 'browser assertions; 23 widths, 5 axe scans, no network or errors.');
}finally{await browser.close();}
