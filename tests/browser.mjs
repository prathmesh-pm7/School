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
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.getByRole('button',{name:'Add student'}).click();
 await page.getByLabel('Student ID').fill('s2');await page.getByLabel('Name',{exact:true}).fill('Test Learner');
 await page.getByLabel('Roll number').fill('2');await page.getByLabel('Section (A-Z)').fill('B');
 await page.getByRole('button',{name:'Save',exact:true}).click();
 await page.getByText('Test Learner',{exact:true}).waitFor();
 await page.reload();await page.getByText('Test Learner',{exact:true}).waitFor();
 await page.getByRole('row').filter({hasText:'Test Learner'}).getByRole('button',{name:'Edit'}).click();
 await page.getByLabel('Name',{exact:true}).fill('Updated Learner');await page.getByRole('button',{name:'Save',exact:true}).click();
 await page.getByLabel('Search records').fill('Updated');assert.equal(await page.locator('tbody tr').count(),1);
 await page.getByRole('row').filter({hasText:'Updated Learner'}).getByRole('button',{name:'Delete'}).click();
 await page.getByRole('button',{name:'Confirm',exact:true}).click();await page.getByText('No matching records.').waitFor();
 await page.getByRole('button',{name:'Library',exact:true}).click();
 const row=page.getByRole('row').filter({hasText:'The Great Gatsby'});
 await row.getByRole('button',{name:'Issue',exact:true}).click();assert.equal(await row.getByRole('button',{name:'Delete',exact:true}).isDisabled(),true);
 await page.reload();await page.getByRole('button',{name:'Library',exact:true}).click();
 await row.getByRole('button',{name:'Return',exact:true}).click();assert.equal(await row.getByRole('button',{name:'Delete',exact:true}).isDisabled(),false);
 await page.getByRole('button',{name:'Reset demo data'}).click();await page.getByRole('button',{name:'Confirm',exact:true}).click();
 assert.equal(await page.locator('#studentCount').textContent(),'1');assert.deepEqual(errors,[]);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 console.log('Browser CRUD, persistence, issue/return, reset and mobile-width checks passed.');
}finally{await browser.close();server.close();}
