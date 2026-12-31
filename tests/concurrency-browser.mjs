import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {storageKey} from '../web/model.mjs';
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
  const context=await browser.newContext({viewport:{width:390,height:800}});
  const a=await context.newPage(),b=await context.newPage();
  const errors=[];for(const page of [a,b])page.on('pageerror',e=>errors.push(e.message));
  await Promise.all([a.goto(base+'/#students'),b.goto(base+'/#library')]);
  const record=page=>page.locator('#recordDialog');
  const addStudent=async(page,id,name,roll)=>{
    await page.getByRole('button',{name:'Add student',exact:true}).click();
    await record(page).getByLabel('Student ID').fill(id);
    await record(page).getByLabel('Name',{exact:true}).fill(name);
    await record(page).getByLabel('Roll number').fill(String(roll));
    await record(page).getByLabel('Section (A-Z)').fill('Z');
  };
  const addBook=async(page,id,title)=>{
    await page.getByRole('button',{name:'Add book',exact:true}).click();
    await record(page).getByLabel('Book ID').fill(String(id));
    await record(page).getByLabel('Title',{exact:true}).fill(title);
    await record(page).getByLabel('Author',{exact:true}).fill('Demo');
  };
  const snapshot=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey);
  await addStudent(a,'tab-a','Fictional A',1);
  await addBook(b,90,'Fictional B');
  await record(a).getByRole('button',{name:'Add student',exact:true}).click();
  await a.getByText('Student saved.',{exact:true}).waitFor();
  await b.waitForFunction(()=>document.querySelector('#error').textContent.includes('Records changed in another tab'));
  assert.equal(await record(b).getByLabel('Title',{exact:true}).inputValue(),'Fictional B');
  await record(b).getByRole('button',{name:'Add book',exact:true}).click();
  assert.equal(await record(b).isVisible(),true);
  assert(!((await snapshot(a)).books.some(x=>x.id===90)));
  await record(b).getByRole('button',{name:'Cancel',exact:true}).click();
  await b.getByText('Records refreshed from another tab.',{exact:true}).waitFor();
  await addBook(b,90,'Fictional B');
  await record(b).getByRole('button',{name:'Add book',exact:true}).click();
  await b.getByText('Book saved.',{exact:true}).waitFor();
  let saved=await snapshot(a);
  assert(saved.students.some(x=>x.id==='tab-a')&&saved.books.some(x=>x.id===90));
  // Identical starting revision, nearly simultaneous commit: only one is allowed.
  await a.getByText('Records refreshed from another tab.',{exact:true}).waitFor();
  await addStudent(a,'tab-c','Fictional C',2);
  await addBook(b,91,'Fictional D');
  await Promise.all([record(a).getByRole('button',{name:'Add student',exact:true}).click(),record(b).getByRole('button',{name:'Add book',exact:true}).click()]);
  await Promise.all([a.waitForFunction(()=>!document.querySelector('#recordDialog').open||document.querySelector('#error').textContent.includes('Records changed')),b.waitForFunction(()=>!document.querySelector('#recordDialog').open||document.querySelector('#error').textContent.includes('Records changed'))]);
  saved=await snapshot(a);
  assert.equal(Number(saved.students.some(x=>x.id==='tab-c'))+Number(saved.books.some(x=>x.id===91)),1);
  // Cancel the stale draft and retry it with the new revision.
  if(await record(a).isVisible()){
    await record(a).getByRole('button',{name:'Cancel',exact:true}).click();
    await a.getByText('Records refreshed from another tab.',{exact:true}).waitFor();
    await addStudent(a,'tab-c','Fictional C',2);await record(a).getByRole('button',{name:'Add student',exact:true}).click();
    await a.getByText('Student saved.',{exact:true}).waitFor();
  }else{
    await record(b).getByRole('button',{name:'Cancel',exact:true}).click();
    await b.getByText('Records refreshed from another tab.',{exact:true}).waitFor();
    await addBook(b,91,'Fictional D');await record(b).getByRole('button',{name:'Add book',exact:true}).click();
    await b.getByText('Book saved.',{exact:true}).waitFor();
  }
  saved=await snapshot(a);assert(saved.students.some(x=>x.id==='tab-c')&&saved.books.some(x=>x.id===91));
  // Reset confirmation left open while another tab saves must not wipe newer data.
  await a.getByRole('button',{name:'Reset demo data',exact:true}).click();
  await addBook(b,92,'Fictional newer');await record(b).getByRole('button',{name:'Add book',exact:true}).click();
  await b.getByText('Book saved.',{exact:true}).waitFor();
  await a.waitForFunction(()=>document.querySelector('#confirmMessage').textContent.includes('Records changed in another tab'));
  await a.locator('#confirm').getByRole('button',{name:'Reset demo data',exact:true}).click();
  await a.waitForFunction(()=>document.querySelector('#status').textContent.includes('Records changed in another tab'));
  saved=await snapshot(a);assert(saved.students.some(x=>x.id==='tab-a')&&saved.books.some(x=>x.id===92));
  // Real DOM ordering regression: native dialog.close() queues a close event.
  // Dispatch the storage event after .open=false but before that queued callback.
  // The safe action must retain the old observed revision, not adopt the new one.
  const interleave=async(page,kind)=>{
    await page.evaluate(({key,kind})=>{
      const raw=localStorage.getItem(key),data=JSON.parse(raw);
      if(kind==='reset')data.students.push({id:'queued-new',name:'Fictional queued',roll:99,section:'Z',phone:''});
      if(kind==='return')data.books.find(x=>x.id===2).loan.studentId='tab-a';
      if(kind==='delete')data.students.find(x=>x.id==='tab-c').name='Fictional renamed';
      data.storageRevision=crypto.randomUUID();
      const newValue=JSON.stringify(data);localStorage.setItem(key,newValue);
      const dialog=document.querySelector('#confirm');
      document.querySelector('#status').textContent=''; // require a fresh conflict outcome
      dialog.close('yes');
      window.dispatchEvent(new StorageEvent('storage',{storageArea:localStorage,key,oldValue:raw,newValue,url:location.href}));
    },{key:storageKey,kind});
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Records changed in another tab'));
  };
  await a.getByRole('button',{name:'Reset demo data',exact:true}).click();
  await interleave(a,'reset');
  saved=await snapshot(a);assert(saved.students.some(x=>x.id==='queued-new')&&saved.books.some(x=>x.id===92));
  await a.getByRole('navigation',{name:'Workspace navigation'}).getByRole('link',{name:'Library'}).click();
  await a.getByRole('heading',{name:'Library',level:1,exact:true}).waitFor();
  await a.locator('#bookRows tr').filter({hasText:'1984'}).getByRole('button',{name:'Return',exact:true}).click();
  await interleave(a,'return');
  saved=await snapshot(a);assert.equal(saved.books.find(x=>x.id===2).loan.studentId,'tab-a');
  await a.getByRole('navigation',{name:'Workspace navigation'}).getByRole('link',{name:'Students'}).click();
  await a.getByRole('heading',{name:'Students',level:1,exact:true}).waitFor();
  await a.locator('#studentRows tr').filter({hasText:'Fictional C'}).getByRole('button',{name:'Delete',exact:true}).click();
  await interleave(a,'delete');
  saved=await snapshot(a);assert.equal(saved.students.find(x=>x.id==='tab-c').name,'Fictional renamed');
  console.log('Queued close-event interleaving protected reset, return and delete in actual DOM.');
  assert.deepEqual(errors,[]);await context.close();
  // Unsupported browsers cannot write uncoordinated copies or wipe existing records.
  const isolated=await browser.newContext();await isolated.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined,configurable:true}));
  const old=await isolated.newPage();await old.goto(base+'/#students');await addStudent(old,'unsupported','Fictional',7);
  await record(old).getByRole('button',{name:'Add student',exact:true}).click();
  await old.waitForFunction(()=>document.querySelector('#error').textContent.includes('Web Locks support'));
  assert.equal(await old.evaluate(key=>localStorage.getItem(key),storageKey),null);await isolated.close();
  console.log('Concurrent browser snapshots protected, stale drafts preserved, simultaneous saves serialized, stale reset blocked, unsupported clients fail closed.');
}finally{if(browser)await browser.close();server.close();}
