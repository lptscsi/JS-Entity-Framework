// Run from the repo root with NODE_PATH pointing at a playwright-core install.
const { chromium } = require('playwright-core');
const { spawn } = require('node:child_process');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const [api, ui, output, mode] = process.argv.slice(2);
const host = '127.0.0.1';
const port = 17435;
const url = 'http://' + host + ':17436/archive';
if (!/Database=jriapp_archive_scale_\d+;/i.test(process.env.ConnectionStrings__DBConnectionStringADW + ';'))
  throw Error('Use an isolated archive scale database');
const child = spawn('dotnet', [path.resolve(api), '--urls', 'http://' + host + ':' + port],
  { cwd:'Application', windowsHide:true, stdio:['ignore','ignore','inherit'] });
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) {
    const upstream = http.request({host, port, path:req.url, method:req.method, headers:req.headers}, r => {
      res.writeHead(r.statusCode,r.headers); r.pipe(res);
    });
    upstream.on('error', () => res.writeHead(502).end());
    req.pipe(upstream);
  } else {
    const file = req.url === '/archive' ? 'index.html' : path.basename(req.url.split('?')[0]);
    const src = path.join(ui,file);
    if (!fs.statSync(src,{throwIfNoEntry:false})?.isFile()) return res.writeHead(404).end();
    res.setHeader('content-type', {'.js':'text/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2'}[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(src).pipe(res);
  }
});
const sleep = n => new Promise(resolve => setTimeout(resolve,n));
const samples = [], envelopes = {}, cold = [], heap = [], trace = [];
let browser;
async function session(i) {
  const page = await browser.newPage({viewport:{width:1440,height:960}});
  page.setDefaultTimeout(10000);
  const cdp = await page.context().newCDPSession(page);
  let count = 0;
  page.on('pageerror', e => console.error(e.message));
  page.on('request', r => {
    if (!r.url().includes('/api/')) return;
    count++;
    trace.push({i,method:r.method(),path:new URL(r.url()).pathname,time:Date.now()});
  });
  page.on('response', async r => {
    if(!r.url().includes('/api/')) return;
    if(r.status() >= 400) console.error(r.url(),r.status());
    const key = r.url().split('/').filter(Boolean).at(-1);
    if (!i && r.url().includes('/api/archive/') && !envelopes['records-'+key] &&
        ['query','metadata','save'].includes(key)) {
      try { envelopes['records-'+key] = {request:r.request().postDataJSON(),response:await r.json()}; } catch {}
    }
    if(!i && ['query','metadata','save'].includes(key) && !envelopes[key]) {
      try { envelopes[key] = {request:r.request().postDataJSON(),response:await r.json()}; } catch {}
    }
  });
  const start = Date.now();
  await page.goto(url);
  await page.waitForSelector('tbody .actions');
  await page.evaluate(()=>performance.setResourceTimingBufferSize(5000));
  cold[i] = Date.now()-start;
  console.log('cold',i,cold[i]);
  if(mode==='probe') {
    console.log((await page.locator('body').innerText()).slice(0,800));
    return;
  }
  if(mode==='review') {
    const assert = require('node:assert/strict');
    const button = (p,name) => p.getByRole('button',{name,exact:true}).first();
    const ready = p => p.waitForSelector('[aria-label="Refresh archive"]:enabled');
    const second = await browser.newPage();
    second.setDefaultTimeout(15000);
    await second.goto(url);
    await second.waitForSelector('tbody .actions');
    await page.locator('aside .link-list button').nth(1).click();
    await ready(page);
    await page.locator('section header button.primary').click();
    await page.locator('dialog[open] select').nth(1).locator('option').nth(1).waitFor({state:'attached'});
    await button(page,'Cancel').click();
    await page.locator('aside button').filter({hasText:'Договор'}).first().click();
    await ready(page);
    await page.locator('tbody [aria-label=Edit]').first().click();
    const title = page.locator('dialog[open] input').first();
    const draft = (await title.inputValue()) === 'Retain this draft' ? 'Another draft' : 'Retain this draft';
    await title.fill(draft);
    await second.locator('aside button').filter({hasText:'Entities'}).first().click();
    await ready(second);
    await second.locator('tbody tr').filter({hasText:'Договор'}).first().getByText('Draft',{exact:true}).click();
    const field = second.locator('dialog[open] fieldset').first().locator('input[pattern]');
    await field.fill((await field.inputValue())==='Title'?'Heading':'Title');
    await button(second,'Save draft').click();
    await button(second,'Publish').click();
    await second.waitForSelector('dialog[open]',{state:'hidden'});
    await ready(second);
    await button(page,'Save').click();
    await button(page,'Reload and compare').waitFor();
    assert.equal(await title.inputValue(),draft);
    await page.screenshot({path:output+'-conflict.png'});
    await button(page,'Reload and compare').click();
    await button(page,'Reapply').waitFor();
    assert.equal(await title.inputValue(),draft);
    assert.equal(trace.filter(t=>t.path.endsWith('/save/')).length,1);
    await button(page,'Reapply').click();
    await page.waitForSelector('dialog[open]',{state:'hidden'});
    await ready(page);
    await page.locator('tbody').getByText(draft,{exact:true}).first().waitFor();
    await page.setViewportSize({width:390,height:844});
    await page.locator('select.mobile-section').selectOption({label:'Дело'});
    await ready(page);
    await page.locator('tbody .related button').filter({hasText:'contains'}).first().click();
    await ready(page);
    await page.locator('nav[aria-label="Store breadcrumbs"] button').first().click();
    await ready(page);
    await page.screenshot({path:output+'-mobile.png'});
    console.log('Picker, concurrent publication, conflict, explicit reapply and mobile navigation passed');
    return;
  }
  async function measure(name, iteration, action, noRequests=false) {
    const before = count;
    const sample = await page.evaluate(async action => {
      const q = s => document.querySelector(s);
      const button = (label,scope='button') => [...document.querySelectorAll(scope)].find(b=>b.innerText.trim().startsWith(label));
      const input = (el,value) => {el.value=value; el.dispatchEvent(new Event('input',{bubbles:true}));};
      const next = () => new Promise(resolve => requestAnimationFrame(resolve));
      const start = performance.now();
      const el = action.selector ? q(action.selector) : button(action.text,action.scope);
      if(!el || el.disabled) throw Error('Unavailable '+JSON.stringify(action));
      if(action.value!==undefined) {
        input(el,action.value);
        el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
      } else el.click();
      do {
        await next();
        if(performance.now()-start>12000) throw Error(document.body.innerText.slice(0,400));
      } while (q('[aria-label="Refresh archive"]').disabled);
      // The next task runs after the ready frame has been rendered. Do not bill another idle frame.
      await new Promise(resolve => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => { channel.port1.close(); channel.port2.close(); resolve(); };
        channel.port2.postMessage(null);
      });
      const error = q('[role="alert"]');
      if(error?.innerText) throw Error(error.innerText);
      const ms = performance.now()-start;
      const resources = performance.getEntriesByType('resource').filter(r=>r.startTime>=start && r.name.includes('/api/'));
      return {ms,http:resources.map(r=>r.duration),bytes:resources.reduce((a,r)=>a+r.encodedBodySize,0),
        rows:document.querySelectorAll('tbody tr').length};
    },action);
    const requests=count-before;
    if(noRequests ? requests : !requests) throw Error(name+' unexpected requests '+requests);
    if (['next','previous','initial'].includes(name) && sample.rows!==50) throw Error('Expected 50 rows on '+name);
    if (name==='search' && sample.rows!==1) throw Error('Indexed search did not return one record');
    if(iteration>=0) samples.push({name,i,iteration,requests,...sample});
  }
  const contracts={text:'Договор',scope:'button'};
  const folders={text:'Дело',scope:'button'};
  async function memory(step) {
    await cdp.send('HeapProfiler.collectGarbage');
    const bytes = (await cdp.send('Runtime.getHeapUsage')).usedSize;
    const counters = await cdp.send('Memory.getDOMCounters');
    heap.push({i,step,bytes,...counters});
    console.log('heap',i,step,bytes,counters.jsEventListeners);
  }
  if (mode==='retention') {
    await measure('initial',-1,contracts);
    for (let n=1;n<=1000;n++) {
      await measure('jump',n,{selector:'input[type=number]',value:String(1+n%150)});
      if (n%100===0) await memory(n);
    }
    return;
  }
  const rounds=mode==='smoke'?1:22;
  const edit = async n => {
    const row=page.locator('tbody tr').nth(i);
    await row.locator('[aria-label="Edit"]').evaluate(el=>el.click());
    await page.locator('dialog[open] input').first().fill('Case '+i+' iteration '+n);
    await measure('save',n-2,{selector:'dialog[open] button[type=submit]'});
  };
  if(mode==='baseline' || mode==='candidate') {
    await measure('contracts',-1,contracts);
    for(let n=-20;n<0;n++) await edit(n);
  }
  const btn = (text,scope) => ({text,scope});
  for(let n=0;n<rounds;n++) {
    await measure('initial',n-2,contracts);
    await measure('jump',-1,{selector:'input[type=number]',value:'180'});
    await measure('next',n-2,btn('Next'));
    await measure('jump',-1,{selector:'input[type=number]',value:'160'});
    await measure('previous',n-2,btn('Previous'));
    await page.locator('label').filter({hasText:'Search in'}).locator('select').selectOption('Reference');
    await page.waitForSelector('[aria-label="Refresh archive"]:enabled');
    await measure('search',n-2,{selector:'input[aria-label="Search rows"]',value:'D-'+(500+i+n*5)});
    await measure('folders',-1,folders);
    await measure('drill',n-2,btn('contains','td.related button'));
    await measure('breadcrumb',n-2,{selector:'nav[aria-label="Store breadcrumbs"] button'},true);
    // Measure twenty revisions on a contract. The first case has nearly a million edges.
    await measure('contracts',-1,contracts);
    await edit(n);
    await measure('history',n-2,btn('History','tbody tr:nth-child('+(i+1)+') button'));
    await page.locator('dialog[open] button').filter({hasText:'Close'}).first().evaluate(el=>el.click());
  }
  if(!i) {
    await page.screenshot({path:output+'-desktop.png'});
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:output+'-mobile.png'});
  }
  await memory(rounds);
}
(async()=>{
  server.listen(17436,host);
  for(let i=0;i<60;i++) {
    try { if((await fetch('http://'+host+':'+port+'/')).status===404) break; } catch {}
    await sleep(250);
  }
  browser = await chromium.launch({channel:'chrome',headless:true});
  await Promise.all(Array.from({length:['baseline','candidate'].includes(mode)?5:1},(_,i)=>session(i)));
  for(const name of new Set(samples.map(s=>s.name))) {
    const times=samples.filter(s=>s.name===name).map(s=>s.ms).sort((a,b)=>a-b);
    console.log(name,times.length,times[Math.ceil(times.length*.95)-1]);
  }
})().catch(async e=>{
  console.error(e);
  for (const context of browser?.contexts() ?? []) {
    for (const tab of context.pages()) console.error((await tab.locator('body').innerText()).slice(-400));
  }
  process.exitCode=1;
}).finally(async()=>{
  const peak = require('node:child_process').spawnSync('powershell.exe',
    ['-NoProfile','-Command','(Get-Process -Id '+child.pid+').PeakWorkingSet64'],{encoding:'utf8', windowsHide:true});
  fs.writeFileSync(output+'.json',JSON.stringify({samples,envelopes,cold,heap,trace,peakWorkingSet:Number(peak.stdout)}));
  await browser?.close();
  server.closeAllConnections();server.close();child.kill();
});
