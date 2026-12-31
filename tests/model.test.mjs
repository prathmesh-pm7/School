import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleState,upsert,remove,issueBook,returnBook,loanStatus,loanDueWindow,studentLoans,summary,search,activeLoans,persist,loadState,storageKey,validDay,offsetDay,maxRecords,maxStorageLength,loanRegisterCsv,persistIfUnchanged,decodeState,StorageConflict} from '../web/model.mjs';
const day='2026-12-26';
const candidate={id:'s4',name:'Sample Learner',roll:'2',section:'B',phone:''};
const storage=raw=>({raw,getItem(key){assert.equal(key,storageKey);return this.raw;},setItem(key,value){assert.equal(key,storageKey);this.raw=value;}});
test('student CRUD, unique identity and roll validation',()=>{
 let s=sampleState(day);s=upsert(s,'students',candidate);assert.equal(s.students.length,4);
 assert.throws(()=>upsert(s,'students',candidate),/ID already/);
 assert.throws(()=>upsert(s,'students',{...candidate,id:'s5'}),/roll number/);
 assert.throws(()=>upsert(s,'students',{...candidate,id:'s5',roll:0}),/positive/);
 assert.throws(()=>upsert(s,'students',{...candidate,id:'s5',roll:3,phone:'invalid'}),/phone/);
 s=upsert(s,'students',{...candidate,name:'Updated Learner'},'s4');
 assert.equal(search(s,'students','updated').length,1);
 assert.throws(()=>upsert(s,'students',{...candidate,id:'s5'},'s4'),/cannot be changed/);
 s=remove(s,'students','s4');assert.equal(s.students.length,3);
});
test('issue, return, edit, and student-linked deletion rules',()=>{
 let s=upsert(sampleState(day),'books',{id:6,title:'Sample Book',author:'Demo Author'});
 assert.throws(()=>issueBook(s,6,'missing',day,day),/existing student/);
 assert.throws(()=>issueBook(s,6,'s3','2026-12-25',day),/valid due date/);
 assert.throws(()=>issueBook(s,6,'s3','2027-02-30',day),/valid due date/);
 s=issueBook(s,6,'s3','2027-01-09',day);
 const issued=s.books.find(x=>x.id===6);
 assert.deepEqual(issued.loan,{studentId:'s3',borrowedOn:day,dueDate:'2027-01-09'});
 assert.equal(studentLoans(s,'s3').length,1);
 assert.equal(search(s,'books','Morgan Demo').length,1);
 assert.throws(()=>remove(s,'students','s3'),/active loans/);
 assert.throws(()=>issueBook(s,6,'s2',day,day),/already checked out/);
 assert.throws(()=>remove(s,'books',6),/before deleting/);
 s=upsert(s,'books',{id:6,title:'Updated Book',author:'Demo Author'},6);
 assert.deepEqual(s.books.find(x=>x.id===6).loan,issued.loan);
 s=returnBook(s,6);assert.equal(studentLoans(s,'s3').length,0);
 assert.throws(()=>returnBook(s,6),/already available/);
 s=remove(s,'books',6);s=remove(s,'students','s3');
 assert.equal(s.books.length,5);assert.equal(s.students.length,2);
});
test('calendar date validation and overdue calculations',()=>{
 assert.equal(validDay('2024-02-29'),true);
 assert.equal(validDay('2025-02-29'),false);
 assert.equal(validDay('2026-13-01'),false);
 assert.equal(offsetDay('2026-12-31',1),'2027-01-01');
 let s=sampleState(day);
 assert.deepEqual(summary(s,day),{students:3,books:5,onLoan:2,available:3,overdue:1});
 assert.equal(activeLoans(s)[0].id,2);
 s=issueBook(s,1,'s3',day,day);let b=s.books.find(x=>x.id===1);
 assert.equal(loanStatus(b,day),'checked-out');assert.equal(loanStatus(b,offsetDay(day,1)),'overdue');
});
test('storage upgrade preserves old records without inventing borrowers',()=>{
 const legacy={students:[candidate],books:[
   {id:1,title:'Old issued book',author:'Writer',issued:true},
   {id:2,title:'Old available book',author:'Writer',issued:false}]};
 const mock=storage(JSON.stringify(legacy)),s=loadState(mock);
 assert.equal(mock.raw,JSON.stringify(legacy)); // Loading alone never overwrites old data.
 assert.deepEqual(s.students,[{...candidate,roll:2}]);
 assert.deepEqual(s.books[0].loan,{legacy:true,studentId:null,borrowedOn:null,dueDate:null});
 assert.equal(s.books[1].loan,null);assert.equal(loanStatus(s.books[0],day),'checked-out');
 assert.equal(summary(s,day).overdue,0);
 persist(mock,s);assert.deepEqual(loadState(mock),s);
 let returned=returnBook(s,1);persist(mock,returned);assert.equal(loadState(mock).books[0].loan,null);
});
test('invalid saved v2 data is rejected and does not overwrite valid records',()=>{
 const mock=storage(null),s=sampleState(day);persist(mock,s);const before=mock.raw;
 const invalid={...s,books:s.books.map(b=>b.id===2?{...b,loan:{...b.loan,studentId:'missing'}}:b)};
 assert.throws(()=>persist(mock,invalid),/Invalid saved loan/);assert.equal(mock.raw,before);
 mock.raw=JSON.stringify(invalid);assert.throws(()=>loadState(mock),/Invalid saved loan/);
 mock.raw='{}';assert.throws(()=>loadState(mock),/Invalid or unsupported/);
});

test('control characters, oversized records and storage are denied without replacing valid data',()=>{
 const state=sampleState(day),mock=storage(null);persist(mock,state);
 const before=mock.raw;
 assert.throws(()=>upsert(state,'students',{...candidate,name:'Injected\u001b[2J'}),/valid name/);
 assert.throws(()=>upsert(state,'books',{id:6,title:'Invalid\nTitle',author:'Writer'}),/valid title/);
 assert.throws(()=>remove(state,'__proto__','s1'),/Unknown record type/);
 const over={...state,students:Array.from({length:maxRecords+1},(_,i)=>({...candidate,id:'x'+i,roll:i+1}))};
 assert.throws(()=>persist(mock,over),/record limit/); assert.equal(mock.raw,before);
 mock.raw=' '.repeat(maxStorageLength+1);
 assert.throws(()=>loadState(mock),/storage limit/); assert.equal(mock.raw.length,maxStorageLength+1);
});

test('daily loan windows are mutually exclusive and respect calendar boundaries',()=>{
  const today='2026-12-31';
  const book=dueDate=>({loan:{dueDate}});
  assert.equal(loanDueWindow({loan:null},today),'none');
  assert.equal(loanDueWindow({loan:{legacy:true,dueDate:null}},today),'unknown');
  assert.equal(loanDueWindow(book('2026-12-30'),today),'overdue');
  assert.equal(loanDueWindow(book(today),today),'due-today');
  assert.equal(loanDueWindow(book('2027-01-01'),today),'due-week');
  assert.equal(loanDueWindow(book('2027-01-07'),today),'due-week');
  assert.equal(loanDueWindow(book('2027-01-08'),today),'later');
  assert.equal(loanDueWindow(book('2027-02-30'),today),'unknown');
});

test('fictional CSV exports only selected current loans and neutralizes spreadsheet formula cells',()=>{
 let s=sampleState(day);
 s=upsert(s,'students',{id:'new',name:'@SUM(1,2)',section:'Z',roll:1,phone:'1234567890'});
 s=upsert(s,'books',{id:90,title:'=Formula "test", here',author:'Hidden Author'});
 s=issueBook(s,90,'new',day,day);
 const csv=loanRegisterCsv(s,[s.books.find(b=>b.id===90),s.books.find(b=>b.id===1)],day);
 assert.equal(csv.trim().split('\r\n').length,2);
 assert(csv.includes('"Fictional only"'));assert(csv.includes('"90"'));
 assert(csv.includes('"\'=Formula ""test"", here"'));assert(csv.includes('"\'@SUM(1,2)"'));
 assert(!csv.includes('Hidden Author'));assert(!csv.includes('1234567890'));
 assert(!csv.includes('1984'));assert(csv.includes('"Due today"'));
 const legacy={version:1,students:[],books:[{id:9,title:'Legacy book',author:'Demo',issued:true}]};
 const migrated=loadState(storage(JSON.stringify(legacy)));
 assert(loanRegisterCsv(migrated,migrated.books,day).includes('"Unknown due date"'));
});

test('stale revision cannot overwrite another browser writer, including initial and corrupt snapshots',()=>{
  const mock=storage(null);
  const first=decodeState(null),second=decodeState(null);
  const a=upsert(first,'students',{id:'tab-a',name:'Fictional A',section:'Z',roll:4});
  const b=upsert(second,'books',{id:99,title:'Fictional B',author:'Demo'});
  const token=persistIfUnchanged(mock,a,null);
  assert.throws(()=>persistIfUnchanged(mock,b,null),StorageConflict);
  assert.equal(mock.raw,token);
  const reopened=upsert(decodeState(token),'books',{id:99,title:'Fictional B',author:'Demo'});
  persistIfUnchanged(mock,reopened,token);
  assert(loadState(mock).students.some(r=>r.id==='tab-a'));
  assert(loadState(mock).books.some(r=>r.id===99));
  const bad='{invalid';mock.raw=bad;
  assert.throws(()=>decodeState(bad));
  assert.throws(()=>persistIfUnchanged(mock,first,token),StorageConflict);
  assert.equal(mock.raw,bad);
  const recovered=persistIfUnchanged(mock,first,bad); // explicit, confirmed reset can recover exact stored bytes
  assert.deepEqual(loadState(mock),first);
  const repeated=persistIfUnchanged(mock,first,recovered);
  assert.notEqual(repeated,recovered,'even identical content advances the storage revision');
  assert.throws(()=>persistIfUnchanged(mock,a,recovered),StorageConflict);
});

test('CSV guards normalized full-width or ignored-prefix formulas without changing source text',()=>{
  const values=['＝1＋1','＋1','－1','＠SUM(1,2)','\u200b=1+1','\u2060@SUM(1,2)','\ufeff=1+1','Ordinary fictional title'];
  for(const [index,value] of values.entries()){
    let s=upsert(sampleState(day),'books',{id:800+index,title:value,author:'Demo'});
    s=issueBook(s,800+index,'s1',day,day);
    const title=s.books.at(-1).title,raw=title.replace(/"/g,'""');
    const csv=loanRegisterCsv(s,[s.books.at(-1)],day);
    const prefix=index===values.length-1?'':"'";
    assert(csv.includes('"'+prefix+raw+'"'),'guard expected for '+JSON.stringify(value));
    assert.equal(s.books.at(-1).title,title);
  }
});
