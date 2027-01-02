// Run from the repo root with NODE_PATH pointing at a playwright-core install.
const { chromium } = require('playwright-core');
const { spawn } = require('node:child_process');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const [api, ui, output, mode] = process.argv.slice(2);
const host = '127.0.0.1';
const port = mode.startsWith('collections')?18435:['gestures','paging'].includes(mode)?19435:17435;
const url = 'http://' + host + ':'+(port+1)+'/archive';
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
    const file = req.url.split('?')[0] === '/archive' ? 'index.html' : path.basename(req.url.split('?')[0]);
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
  if(mode==='rollback'){
    const assert=require('node:assert/strict');
    await page.goto(url+'?relationships=off');
    await page.waitForSelector('tbody .actions');
    assert.equal(await page.getByText('Relationship designer',{exact:true}).count(),0);
    assert.equal(await page.getByText('Record tree',{exact:true}).count(),0);
    await page.locator('tbody tr').filter({hasText:'Дело №3'}).first().locator('td.related button').filter({hasText:'contains'}).click();
    const row=page.locator('tbody tr').filter({hasText:'Demo linked contract'});
    await row.getByText('History').click();
    await page.getByText('Relationships at this change').waitFor();
    assert.match(await page.locator('dialog[open]').innerText(),/Дело №3/);
    console.log('Committed link and history visible with relationship views disabled');
    return;
  }
  if(mode==='gestures'||mode==='paging'){
    const assert=require('node:assert/strict');
    const button=name=>page.getByRole('button',{name,exact:true}).first();
    const click=name=>button(name).click();
    const drag=async()=>{
      const port=async (n,side)=>{
        const box=await page.locator('archive-card').nth(n).locator('[side='+side+']').boundingBox();
        return [box.x+box.width/2,box.y+box.height/2];
      };
      await page.mouse.move(...await port(0,'right'));
      await page.mouse.down();
      await page.mouse.move(...await port(1,'left'),{steps: 25});
      await page.mouse.up();
    };
    if(mode==='gestures'){
      await click('Relationship designer');
      await page.waitForSelector('archive-card');
      await click('Reset layout');
      await page.waitForTimeout(300);
      await drag();
      await page.waitForSelector('archive-designer dialog[open]');
      await page.keyboard.press('Escape');
      await page.waitForSelector('archive-designer dialog',{state:'detached'});
      assert(!trace.some(t=>t.path.endsWith('/save/')));
      await click('Return to table');
    }
    await click('Record tree');
    const rows=page.locator('.branch .line');
    await rows.first().click();
    await page.locator('#branch-details .line').first().click();
    if(mode==='paging'){
      const links=page.locator('.branch .line[id*="/Link2/"]');
      await links.first().waitFor();
      const id=()=>links.first().getAttribute('id');
      const first=await id();
      await click('Next');
      await button('Previous').waitFor();
      const second=await id();
      await click('Next');
      await links.first().waitFor();
      assert.notEqual(await id(),second);
      const title=await links.first().innerText();
      await click('Previous');
      await links.first().waitFor();
      assert.equal(await id(),second);
      await click('Previous');
      await links.first().waitFor();
      assert.equal(await id(),first);
      const input=page.getByLabel('Search related records');
      await input.fill(title.trim());
      await input.press('Enter');
      await links.first().waitFor();
      assert.equal(await links.first().innerText(),title);
      console.log('Three pages, both directions, branch search passed');
      return;
    }
    await page.locator('.branch .line[id*="/Link2/"]').filter({hasText:'№2'}).first().click();
    await click('Graph');
    await page.locator('#branch-details .line').filter({hasText:/From Дело|Contained in · Дело/}).first().click();
    await page.locator('archive-card').nth(2).waitFor();
    await page.waitForTimeout(350);
    await drag();
    await page.getByText('Review connection').waitFor();
    await page.keyboard.press('Escape');
    await page.waitForSelector('archive-browser dialog',{state:'detached'});
    assert(!trace.some(t=>t.path.endsWith('/save/')));
    await click('Return to table');
    await page.waitForSelector('tbody .actions');
    await page.route(/\/\d+\.[a-f\d]+\.js$/,route=>route.abort());
    await page.reload();
    await click('Relationship designer');
    await page.getByRole('alert').filter({hasText:'Unable to load the diagram'}).waitFor();
    await page.waitForSelector('tbody .actions');
    console.log('Designer and record drag, Escape, no writes, table fallback passed');
    return;
  }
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
  if(mode==='collections-retention'){
    await page.getByRole('button',{name:'Record tree',exact:true}).click();
    await page.locator('.branch .line').first().click();
    for(let n=1;n<=100;n++){
      await page.locator('#branch-details .line').first().click();
      await page.locator('.member').nth(49).waitFor();
      await page.locator('.window').evaluate(el=>el.scrollTop=el.scrollHeight);
      await page.locator('.member').nth(99).waitFor();
      if(await page.locator('.member').count()!==100)throw Error('Grid overflow');
      await page.getByRole('button',{name:'Back to tree'}).click();
      if(n%10===0)await memory(n);
    }
    return;
  }
  if(mode==='collections'){
    for(let iteration=-2;iteration<20;iteration++){
      const results=await page.evaluate(async iteration=>{
        const q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
        const btn=(name,root='')=>all(root+' button').find(b=>b.innerText.trim()===name);
        const out=[];
        async function run(name,action,ready){
          const start=performance.now();
          action();
          do {
            await new Promise(resolve=>requestAnimationFrame(resolve));
            if(performance.now()-start>12000)throw Error('Timeout '+name+' '+document.body.innerText.slice(-250));
          }while(!ready());
          await new Promise(resolve=>setTimeout(resolve,0));
          const ms=performance.now()-start;
          const r=performance.getEntriesByType('resource').filter(e=>e.startTime>=start && e.name.includes('/api/'));
          if(name)out.push({name,ms,requests:r.length,http:r.map(e=>e.duration),bytes:r.reduce((s,e)=>s+e.encodedBodySize,0)});
        }
        if(!q('archive-browser'))await run('',()=>btn('Record tree').click(),()=>q('.branch .line'));
        const pick=n=>all('.branch .line')[n].click();
        const members=()=>all('.member');
        const open=()=>q('#branch-details .line').click();
        await run('',()=>btn('Navigation root').click(),()=>q('.branch .line'));
        pick(0);
        await run('',()=>{},()=>q('#branch-details .line'));
        await run('branch',open,()=>members().length===50);
        await run('',()=>btn('Back to tree').click(),()=>!q('.window'));
        await run('cached',open,()=>members().length===50);
        await run('next',()=>btn('Next','.collection').click(),()=>q('.member')?.innerText.includes('D-123'));
        await run('end',()=>btn('Last').click(),()=>members().at(-1)?.innerText.includes('D-100072'));
        await run('filter',()=>{
          const f=q('[aria-label="Filter collection"]');
          f.value='D-'+(90010+iteration);
          f.dispatchEvent(new Event('input',{bubbles:true}));
          f.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
        },()=>members().length===1);
        await run('',()=>btn('Back to tree').click(),()=>!q('.window'));
        await run('group',()=>btn('Graph').click(),()=>all('archive-card').length===2 && q('ng-diagram-edge path[d]'));
        await run('members',open,()=>all('archive-card').length===52 && all('ng-diagram-edge path[d]').length>=51);
        await run('',()=>btn('Record tree').click(),()=>!q('archive-canvas'));
        await run('',()=>btn('Navigation root').click(),()=>all('.branch .line').length===8);
        for(const n of [0,1]){
          await run('',()=>pick(n),()=>q('#branch-details').innerText.includes(n?'999928':'100000'));
          const suffix=n?'Million':'100k';
          await run('history'+suffix,()=>btn('History','#branch-details').click(),()=>btn('Show historical links')?.disabled===false);
          await run('edges'+suffix,()=>btn('Show historical links').click(),()=>btn('Next links')?.disabled===false);
          if(n)await run('older',()=>btn('Load earlier changes').click(),()=>all('dialog[open] .line').length>20);
          await run('',()=>btn('Close','dialog[open]').click(),()=>!q('dialog[open]'));
        }
        await run('',()=>btn('Return to table').click(),()=>!q('archive-browser') && btn('Record tree')?.disabled===false);
        return out;
      },iteration);
      if(iteration>=0)samples.push(...results.map(x=>({...x,i,iteration})));
      if(iteration===0 || iteration===10)await memory(iteration);
    }
    await memory(20);
    return;
  }
  if (mode==='relationships'||mode==='branches') {
    const round = async iteration => {
      const results=await page.evaluate(async ({iteration,stress})=>{
        const q=s=>document.querySelector(s);
        const all=s=>[...document.querySelectorAll(s)];
        const button=t=>all('button').find(b=>b.innerText.trim()===t);
        const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
        async function wait(fn) {
          const end=performance.now()+12000;
          do {
            await frame();
            if(performance.now()>end)throw Error('Missing '+fn+' '+document.body.innerText.slice(-180));
          }while(!fn());
        }
        const result=[];
        async function time(name,action,done){
          const start=performance.now();
          action();
          await wait(done);
          await new Promise(resolve=>{
            const channel=new MessageChannel();
            channel.port1.onmessage=()=>{channel.port1.close();channel.port2.close();resolve();};
            channel.port2.postMessage(null);
          });
          const ms=performance.now()-start;
          const r=performance.getEntriesByType('resource').filter(e=>e.startTime>=start && e.name.includes('/api/'));
          result.push({name,ms,requests:r.length,http:r.map(e=>e.duration),bytes:r.reduce((s,e)=>s+e.encodedBodySize,0)});
        }
        if(!q('archive-browser')){
          button('Record tree').click();
          await wait(()=>q('.branch .line'));
        }
        q('.branch .line').click();
        await wait(()=>q('#branch-details .line'));
        const expand=()=>q('#branch-details .line').click();
        await time('branch',expand,()=>all('.branch .line').length>=50);
        const toggle=q('.group').closest('.p-tree-node-content').querySelector('button');
        toggle.click();
        await wait(()=>all('.branch .line').length===8);
        await time('cached',()=>toggle.click(),()=>all('.branch .line').length>=50);
        if(stress){
          button('Refocus').click();
          await wait(()=>all('.branch .line').length===1);
          button('Navigation root').click();
          await wait(()=>all('.branch .line').length===8);
          return result;
        }
        all('.branch .line')[51].click();
        await frame();
        await time('openGraph',()=>button('Graph').click(),()=>q('archive-card'));
        await time('neighborhood',expand,()=>all('ng-diagram-edge path[d]').filter(e=>e.getAttribute('d')).length>=50);
        if(all('archive-card').length!==51)throw Error('Wrong graph size');
        button('Return to table').click();
        await wait(()=>button('Record tree') && !button('Record tree').disabled && q('tbody tr'));
        return result;
      },{iteration,stress:mode==='branches'});
      for(const sample of results){
        if(sample.name==='cached' && sample.requests)throw Error('Unexpected request on cache hit');
        if(iteration>=0||sample.name==='openGraph'&&iteration===-2)
          samples.push({...sample,name:iteration<0?'coldGraph':sample.name,i,iteration});
      }
    };
    if(mode==='branches'){
      for(let n=1;n<=1000;n++){await round(n);if(n%100===0)await memory(n);}
    }else for(let n=-2;n<20;n++)await round(n);
    return;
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
  server.listen(port+1,host);
  for(let i=0;i<60;i++) {
    try { if((await fetch('http://'+host+':'+port+'/')).status===404) break; } catch {}
    await sleep(250);
  }
  if(mode==='preview'){
    console.log(url);
    await new Promise(resolve=>process.stdin.once('data',resolve));
    return;
  }
  browser = await chromium.launch({channel:'chrome',headless:true});
  await Promise.all(Array.from({length:['baseline','candidate','relationships','collections'].includes(mode)?5:1},(_,i)=>session(i)));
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
  if(mode!=='preview')fs.writeFileSync(output+'.json',JSON.stringify({samples,envelopes:mode.startsWith('collections')?{}:envelopes,cold,heap,trace:mode.startsWith('collections')?[]:trace,peakWorkingSet:Number(peak.stdout)}));
  await browser?.close();
  server.closeAllConnections();server.close();child.kill();
});
