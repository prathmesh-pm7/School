import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const root=resolve('web');
const server=createServer(async(req,res)=>{
 const file=resolve(root,req.url==='/'?'index.html':req.url.slice(1));
 if(!file.startsWith(root+'/')){res.writeHead(404).end();return;}
 try{const data=await readFile(file);res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'text/javascript');res.end(data);}
 catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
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
 await page.goto(base);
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
 assert.deepEqual(errors,[]);
 console.log('Browser overview, directory, filters, CRUD, linked issue/return, reload, legacy migration, reset and mobile checks passed.');
}finally{await browser.close();server.close();}
