import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const root=resolve('web');
const config=JSON.parse(await readFile(resolve(root,'vercel.json'),'utf8'));
const securityHeaders=Object.fromEntries(config.headers.slice(0,2).flatMap(entry=>entry.headers).map(({key,value})=>[key,value]));
const workerHeaders=Object.fromEntries(config.headers.filter(entry=>entry.source==='/(.*)' || entry.source==='/sw.js').flatMap(entry=>entry.headers).map(({key,value})=>[key,value]));
const server=createServer(async(req,res)=>{
 const file=resolve(root,req.url==='/'?'index.html':req.url.slice(1));
 if(!file.startsWith(root+'/')){res.writeHead(404).end();return;}
 try{const data=await readFile(file);for(const [key,value] of Object.entries(req.url==='/sw.js'?workerHeaders:securityHeaders))res.setHeader(key,value);res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':file.endsWith('.webmanifest')?'application/manifest+json':file.endsWith('.svg')?'image/svg+xml':'text/javascript');res.end(data);}
 catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const errors=[];
function watch(page){page.on('pageerror',error=>errors.push(error.message));}
async function navigate(page,name) {
  await page.getByRole('navigation').getByRole('link',{name,exact:true}).click();
  await page.getByRole('heading',{name,exact:true,level:1}).waitFor();
}
async function noOverflow(page) {
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
}
try{
 const page=await browser.newPage({viewport:{width:1366,height:900}});watch(page);page.setDefaultTimeout(10000);
 const response=await page.goto(base);
 assert.match(response.headers()['content-security-policy'],/frame-ancestors 'none'/);
 assert.match(response.headers()['content-security-policy'],/connect-src 'none'/);
 assert.match(response.headers()['permissions-policy'],/microphone=\(\)/);
 await page.getByRole('heading',{name:'Overview',exact:true}).waitFor();
 assert.equal(await page.locator('#studentCount').textContent(),'3');
 assert.equal(await page.locator('#bookCount').textContent(),'5');
 assert.equal(await page.locator('#overdueCount').textContent(),'1');
 await page.locator('#overdueMetric').click();
 await page.getByRole('heading',{name:'Library',exact:true}).waitFor();
 assert.equal(await page.locator('#bookStatusFilter').inputValue(),'overdue');
 assert.equal(await page.locator('#bookRows tr').count(),1);
 await navigate(page,'Overview');
 await page.getByRole('button',{name:'Add student Create a directory record'}).click();
 const record=page.locator('#recordDialog');
 await record.getByLabel('Student ID').fill('s4');
 await record.getByLabel('Name',{exact:true}).fill('Casey Demo');
 await record.getByLabel('Roll number').fill('4');
 await record.getByLabel('Section (A-Z)').fill('B');
 await record.getByRole('button',{name:'Add student',exact:true}).click();
 await page.getByText('Student saved.',{exact:true}).waitFor();
 assert.equal(await page.locator('#studentCount').textContent(),'4');
 await navigate(page,'Students');
 const studentRow=page.locator('#studentRows tr').filter({hasText:'Casey Demo'});
 await studentRow.waitFor();
 await page.getByLabel('Section',{exact:true}).selectOption('B');
 assert.equal(await page.locator('#studentRows tr').count(),2);
 await page.getByLabel('Search students').fill('Casey');
 assert.equal(await page.locator('#studentRows tr').count(),1);
 await studentRow.getByRole('button',{name:'Edit',exact:true}).click();
 await record.getByLabel('Name',{exact:true}).fill('Casey Demo Updated');
 await record.getByRole('button',{name:'Save changes'}).click();
 await studentRow.getByText('Casey Demo Updated',{exact:true}).waitFor();
 await navigate(page,'Library');await page.locator('#clearBooks').click();
 await page.getByRole('button',{name:'Add book',exact:true}).click();
 await record.getByLabel('Book ID').fill('6');
 await record.getByLabel('Title',{exact:true}).fill('Browser Test Book');
 await record.getByLabel('Author',{exact:true}).fill('Sample Author');
 await record.getByRole('button',{name:'Add book',exact:true}).click();
 const bookRow=page.locator('#bookRows tr').filter({hasText:'Browser Test Book'});await bookRow.waitFor();
 await bookRow.getByRole('button',{name:'Issue',exact:true}).click();
 const loan=page.locator('#loanDialog');
 assert.equal(await loan.getByLabel('Book',{exact:true}).inputValue(),'6');
 await loan.getByLabel('Student',{exact:true}).selectOption('s4');
 const due=await loan.getByLabel('Due date').inputValue();assert.match(due,/^\d{4}-\d{2}-\d{2}$/);
 await loan.getByRole('button',{name:'Issue book',exact:true}).click();
 await bookRow.getByText('Checked out',{exact:true}).waitFor();
 await bookRow.getByText('Casey Demo Updated',{exact:true}).waitFor();
 assert.equal(await bookRow.getByRole('button',{name:'Delete',exact:true}).isDisabled(),true);
 await navigate(page,'Students');await page.locator('#clearStudents').click();
 assert.equal(await studentRow.getByRole('button',{name:'Delete',exact:true}).isDisabled(),true);
 await studentRow.getByRole('button',{name:'1 active',exact:true}).click();
 await page.getByRole('heading',{name:'Library',exact:true}).waitFor();
 assert.equal(await page.locator('#borrowerFilter').inputValue(),'student:s4');
 assert.equal(await page.locator('#bookRows tr').count(),1);
 await page.reload();await bookRow.getByText('Casey Demo Updated',{exact:true}).waitFor();
 await bookRow.getByRole('button',{name:'Return',exact:true}).click();
 await page.locator('#confirm').getByRole('button',{name:'Return book',exact:true}).click();
 await bookRow.getByText('Available',{exact:true}).waitFor();
 assert.equal(await bookRow.getByRole('button',{name:'Delete',exact:true}).isDisabled(),false);
 await bookRow.getByRole('button',{name:'Delete',exact:true}).click();
 await page.locator('#confirm').getByRole('button',{name:'Delete record',exact:true}).click();
 await bookRow.waitFor({state:'detached'});
 await navigate(page,'Students');
 await studentRow.getByRole('button',{name:'Delete',exact:true}).click();
 await page.locator('#confirm').getByRole('button',{name:'Delete record',exact:true}).click();
 await studentRow.waitFor({state:'detached'});
 await page.setViewportSize({width:390,height:844});
 await navigate(page,'Overview');await noOverflow(page);
 await navigate(page,'Students');await noOverflow(page);
 await navigate(page,'Library');await noOverflow(page);
 await page.getByRole('button',{name:'Reset demo data'}).click();
 await page.locator('#confirm').getByRole('button',{name:'Reset demo data'}).click();
 await navigate(page,'Overview');
 assert.equal(await page.locator('#studentCount').textContent(),'3');assert.equal(await page.locator('#bookCount').textContent(),'5');

 // A visitor returning from the original release sees their existing records.
 const old=await browser.newPage();watch(old);old.setDefaultTimeout(10000);
 await old.addInitScript(()=>{
   if(!localStorage.getItem('school-demo-v1'))localStorage.setItem('school-demo-v1',JSON.stringify({
     students:[{id:'s9',name:'Earlier Demo',roll:9,section:'C',phone:''}],
     books:[{id:9,title:'Legacy Book',author:'Writer',issued:true}]
   }));
 });
 await old.goto(base);
 await old.locator('#overviewRows').getByText('Unknown borrower',{exact:true}).waitFor();
 await old.locator('#overviewRows').getByText('Not recorded',{exact:true}).waitFor();
 await navigate(old,'Library');
 const legacyRow=old.locator('#bookRows tr').filter({hasText:'Legacy Book'});
 await legacyRow.getByRole('button',{name:'Return',exact:true}).click();
 await old.locator('#confirm').getByRole('button',{name:'Return book'}).click();
 await legacyRow.getByText('Available',{exact:true}).waitFor();
 await old.reload();await legacyRow.getByText('Available',{exact:true}).waitFor();
 const saved=await old.evaluate(()=>JSON.parse(localStorage.getItem('school-demo-v1')));
 assert.equal(saved.version,2);assert.equal(saved.students[0].name,'Earlier Demo');assert.equal(saved.books[0].loan,null);
 const hostile=await browser.newPage();watch(hostile);
 await hostile.addInitScript(()=>{
   localStorage.setItem('school-demo-v1',JSON.stringify({version:2,students:[{
     id:'hostile',name:'<img src=x onerror="window.injected=true">',roll:9,section:'C',phone:''
   }],books:[]}));
 });
 await hostile.goto(base);
 await navigate(hostile,'Students');
 await hostile.getByText('<img src=x onerror="window.injected=true">',{exact:true}).waitFor();
 assert.equal(await hostile.locator('#studentRows img').count(),0);
 assert.equal(await hostile.evaluate(()=>window.injected),undefined);
 const isolation=await hostile.evaluate(async()=>{
   const script=document.createElement('script');script.textContent='window.inlineExecuted=true';
   document.body.append(script);
   let blocked=false;try{await fetch('/index.html');}catch{blocked=true;}
   return {inline:window.inlineExecuted===true,blocked};
 });
 assert.deepEqual(isolation,{inline:false,blocked:true});
 assert.deepEqual(errors,[]);
 console.log('Browser overview, directory, filters, CRUD, linked issue/return, reload, legacy migration, reset, mobile checks, malicious record rendering and CSP isolation passed.');
}finally{await browser.close();server.close();}
