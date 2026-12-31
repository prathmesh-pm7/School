import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {localDay,offsetDay,sampleState,issueBook,storageKey} from '../web/model.mjs';
const root=resolve('web'),config=JSON.parse(await readFile(resolve(root,'vercel.json'),'utf8'));
const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.png':'image/png','.webmanifest':'application/manifest+json'};
const headersFor=worker=>Object.fromEntries(config.headers.filter((x,i)=>worker?(x.source==='/(.*)'||x.source==='/sw.js'):i<2).flatMap(x=>x.headers).map(({key,value})=>[key,value]));
let offlineNetwork=false;
const server=createServer(async(req,res)=>{
  if(offlineNetwork){res.destroy();return;}
  const path=new URL(req.url,'http://localhost').pathname;
  const file=resolve(root,path==='/'?'index.html':path.slice(1));
  if(!file.startsWith(root+'/')){res.writeHead(404).end();return;}
  try{const data=await readFile(file);
    for(const [key,value] of Object.entries(headersFor(path==='/sw.js')))res.setHeader(key,value);
    res.setHeader('Content-Type',mime[extname(file)]??'application/octet-stream');res.end(data);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
let browser;
try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
  // Deterministic, fictional local records. The existing sample contains one overdue and one due in 5 days.
  const day=localDay();
  const state=issueBook(issueBook(sampleState(day),1,'s3',day,day),3,'s2',offsetDay(day,8),day);
  for(const width of [320,390,1366]){
    const mobile=width<641;
    const context=await browser.newContext({viewport:{width,height:mobile?700:900},...(mobile?{isMobile:true,hasTouch:true,deviceScaleFactor:1}:{})});
    await context.addInitScript(({key,records})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(records));
    },{key:storageKey,records:state});
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(15000);
    const go=async name=>{
      await page.getByRole('navigation').getByRole('link',{name,exact:true}).click();
      await page.getByRole('heading',{name,level:1,exact:true}).waitFor();
    };
    const layout=async()=>{
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'page scrolls sideways at '+width);
      if(mobile){
        const nav=await page.getByRole('navigation').boundingBox();
        assert(nav&&nav.y>=0&&nav.y+nav.height<=700,'navigation remains on screen');
      }
    };
    await page.goto(base);await layout();
    // Selected B registrar layout: white horizontal desktop tabs, teal actions,
    // side-by-side desktop counters and prioritised return schedule on phones.
    const theme=await page.evaluate(()=>({
      header:getComputedStyle(document.querySelector('.sidebar')).backgroundColor,
      accent:getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
      nav:getComputedStyle(document.querySelector('.sidebar nav')).position,
      metrics:document.querySelector('.metrics').getBoundingClientRect().toJSON(),
      returns:document.querySelector('.daily-loans').getBoundingClientRect().toJSON(),
      lookup:document.querySelector('.lookup').getBoundingClientRect().toJSON(),
      headerBox:document.querySelector('.sidebar').getBoundingClientRect().toJSON(),
      clientWidth:document.documentElement.clientWidth
    }));
    assert.equal(theme.header,'rgb(255, 255, 255)');
    assert.equal(theme.accent,'#087f83');
    if(mobile){
      assert.equal(theme.nav,'fixed');
      assert(theme.returns.bottom<=theme.metrics.top,'mobile returns must come first');
    }else{
      assert(theme.headerBox.width>=theme.clientWidth-1,'desktop nav should span its viewport');
      assert(Math.abs(theme.metrics.top-theme.returns.top)<2,'desktop counters should align');
      assert(theme.metrics.right<=theme.returns.left,'desktop return strip should sit beside metrics');
    }
    assert(theme.lookup.top>=Math.max(theme.metrics.bottom,theme.returns.bottom),'lookup below summary counters');
    assert.equal(await page.locator('#overdueCount').textContent(),'1');
    assert.equal(await page.locator('#dueTodayCount').textContent(),'1');
    assert.equal(await page.locator('#dueWeekCount').textContent(),'1');
    await page.getByRole('button',{name:'Due today 1',exact:true}).click();
    await page.getByRole('heading',{name:'Library',level:1,exact:true}).waitFor();
    assert.equal(await page.locator('#bookStatusFilter').inputValue(),'due-today');
    const todayRow=page.locator('#bookRows tr');
    assert.equal(await todayRow.count(),1);
    await todayRow.getByText('The Great Gatsby',{exact:true}).waitFor();
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#exportLoans').click()]);
    const csv=await readFile(await download.path(),'utf8');
    assert(download.suggestedFilename().startsWith('school-fictional-loans-'));
    assert.equal(csv.trim().split('\r\n').length,2);
    assert(csv.includes('The Great Gatsby')&&csv.includes('Due today')&&!csv.includes('1984'));
    await todayRow.getByRole('button',{name:'Return',exact:true}).click();
    await page.locator('#confirm').getByRole('button',{name:'Return book',exact:true}).click();
    await page.getByText('Book returned: The Great Gatsby.',{exact:true}).waitFor();
    assert.equal(await page.locator('#bookRows tr').count(),0);
    assert.equal(await page.locator('#exportLoans').isDisabled(),true);
    await go('Overview');
    assert.equal(await page.locator('#dueTodayCount').textContent(),'0');
    await page.getByRole('button',{name:'Next 7 days 1',exact:true}).click();
    await page.getByRole('heading',{name:'Library',level:1,exact:true}).waitFor();
    assert.equal(await page.locator('#bookStatusFilter').inputValue(),'due-week');
    assert.equal(await page.locator('#bookRows tr').count(),1);
    await page.locator('#bookRows').getByText('Pride and Prejudice',{exact:true}).waitFor();
    await layout();
    await go('Overview');
    await page.getByRole('searchbox',{name:'Find a record'}).fill('Morgan');
    await page.getByRole('button',{name:'Find students',exact:true}).click();
    await page.getByRole('heading',{name:'Students',level:1,exact:true}).waitFor();
    assert.equal(await page.locator('#studentSearch').inputValue(),'Morgan');
    assert.equal(await page.locator('#studentRows tr').count(),1);
    await page.getByRole('button',{name:'Add student',exact:true}).click();
    const dialog=page.locator('#recordDialog');
    if(mobile){
      const input=await dialog.getByLabel('Name',{exact:true}).boundingBox();
      const button=await dialog.locator('#saveRecord').boundingBox();
      assert(input&&input.height>=44);assert(button&&button.height>=44);
    }
    await dialog.getByLabel('Name',{exact:true}).fill('New Mobile Demo');
    await dialog.getByLabel('Roll number').fill('7');
    await dialog.getByLabel('Section (A-Z)').fill('D');
    await dialog.getByRole('button',{name:'Add student',exact:true}).click();
    await page.getByText('Student saved.',{exact:true}).waitFor();
    await go('Overview');
    await page.getByRole('searchbox',{name:'Find a record'}).fill('Gatsby');
    await page.getByRole('button',{name:'Find books',exact:true}).click();
    await page.getByRole('heading',{name:'Library',level:1,exact:true}).waitFor();
    assert.equal(await page.locator('#bookSearch').inputValue(),'Gatsby');
    const row=page.locator('#bookRows tr');assert.equal(await row.count(),1);
    if(mobile){
      const rect=await row.getByRole('button',{name:'Issue',exact:true}).boundingBox();
      assert(rect&&rect.width>=44&&rect.height>=44);
    }
    await row.getByRole('button',{name:'Issue',exact:true}).click();
    const loan=page.locator('#loanDialog');
    await loan.getByLabel('Student',{exact:true}).selectOption('s4');
    await loan.getByRole('button',{name:'7 days',exact:true}).click();
    assert.equal(await loan.getByLabel('Due date').inputValue(),offsetDay(day,7));
    assert.equal(await loan.getByRole('button',{name:'7 days',exact:true}).getAttribute('aria-pressed'),'true');
    await loan.getByRole('button',{name:'30 days',exact:true}).click();
    assert.equal(await loan.getByLabel('Due date').inputValue(),offsetDay(day,30));
    await loan.getByLabel('Due date').fill(day);
    assert.equal(await loan.getByRole('button',{name:'30 days',exact:true}).getAttribute('aria-pressed'),'false');
    await loan.getByRole('button',{name:'Issue book',exact:true}).click();
    await row.getByText('Due today',{exact:true}).waitFor();
    await row.getByText('New Mobile Demo',{exact:true}).waitFor();
    await layout();
    await go('Overview');
    assert.equal(await page.locator('#dueTodayCount').textContent(),'1');
    await page.getByText('Ready offline',{exact:true}).waitFor();
    await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
    // Force both document and worker network requests to fail, as in release-browser.
    offlineNetwork=true;await context.setOffline(true);
    await page.reload();
    assert.equal(await page.locator('#dueTodayCount').textContent(),'1');
    await page.getByRole('button',{name:'Due today 1',exact:true}).click();
    await page.getByRole('heading',{name:'Library',level:1,exact:true}).waitFor();
    await page.locator('#bookRows').getByText('New Mobile Demo',{exact:true}).waitFor();
    const [offlineDownload]=await Promise.all([page.waitForEvent('download'),page.locator('#exportLoans').click()]);
    const offlineCsv=await readFile(await offlineDownload.path(),'utf8');
    assert(offlineCsv.includes('New Mobile Demo')&&offlineCsv.includes('The Great Gatsby'));
    await layout();
    assert.deepEqual(errors,[]);
    offlineNetwork=false;await context.close();
    console.log('Daily return windows, search handoff, touch controls, loan presets, offline CSV export and persistence passed at '+width+'px.');
  }
}finally{if(browser)await browser.close();server.close();}
