import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {simulateYear} from './year-model.mjs';
import {storageKey,maxRecords,upsert,issueBook,returnBook,remove,offsetDay,loanDueWindow,summary,search,persist,loadState} from '../web/model.mjs';
const prior=simulateYear();
let state=prior.state;
let pending=new Map(prior.continuation.pending),seed=prior.continuation.seed,studentSerial=prior.continuation.studentSerial,bookSerial=Math.max(...state.books.map(b=>b.id));
const storage={text:JSON.stringify(state),getItem(key){assert.equal(key,storageKey);return this.text;},setItem(key,value){assert.equal(key,storageKey);this.text=value;}};
state=loadState(storage);
const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
let issued=0,returned=0,late=0,reloads=0,checks=0,changes=0,schoolDays=0,closedDays=0,morningOverdue=0,peakLoans=0,graduates=0,retired=0,acquired=0,retirementChecks=0;
const start=performance.now(),days=1461;
const addStudent=i=>{state=upsert(state,'students',{id:'demo-'+i,name:'Fictional Student '+String(i).padStart(3,'0'),roll:Math.ceil(i/6),section:'ABCDEF'[(i-1)%6],phone:''});};
const addBook=i=>{state=upsert(state,'books',{id:i,title:'Library Copy '+String(i).padStart(4,'0'),author:'Demo Author '+(i%37)});};
for(let d=0;d<days;d++){
 const today=offsetDay('2035-01-01',d);
 const weekday=new Date(today+'T00:00:00Z').getUTCDay(),month=Number(today.slice(5,7)),date=Number(today.slice(8));
 const open=weekday!==0&&weekday!==6&&d%30!==15&&!(month===5&&date>=15)&&!(month===12&&date>=24);
 if(open)schoolDays++;else closedDays++;
 morningOverdue+=summary(state,today).overdue;
 if(d%60===0){
   // At demo capacity, formally retire only checked-in obsolete/damaged copies.
   for(let i=0;i<10;i++){
     if(state.books.length>=maxRecords){
       const checkedIn=state.books.find(b=>!b.loan);
       if(!checkedIn)continue;
       assert(!pending.has(checkedIn.id));state=remove(state,'books',checkedIn.id);retired++;retirementChecks++;
     }
     addBook(++bookSerial);acquired++;
   }
 }
 if(today.endsWith('-06-01')){
   const borrowers=new Set(state.books.filter(b=>b.loan).map(b=>b.loan.studentId));
   const graduating=state.students.filter(s=>!borrowers.has(s.id)).slice(0,60);
   for(const s of graduating){state=remove(state,'students',s.id);graduates++;}
   for(let i=0;i<60;i++)addStudent(++studentSerial);
 }
 for(const [id,ret] of pending){
   if(open&&ret<=today){const b=state.books.find(b=>b.id===id);if(b.loan.dueDate<today)late++;state=returnBook(state,id);pending.delete(id);returned++;}
 }
 if(open){
   for(let i=0;i<6;i++){
     const available=state.books.filter(b=>!b.loan),b=available[rand(available.length)],s=state.students[rand(state.students.length)];
     const due=offsetDay(today,[7,14,30][rand(3)]),ret=offsetDay(due,rand(11)-5);
     state=issueBook(state,b.id,s.id,due,today);pending.set(b.id,ret);issued++;
   }
 }
 if(d%14===0&&state.books.some(b=>b.loan)){const b=state.books.find(b=>b.loan);assert.throws(()=>remove(state,'books',b.id));assert.throws(()=>remove(state,'students',b.loan.studentId));checks+=2;}
 if(d%21===0){const item=state.students[rand(state.students.length)];state=upsert(state,'students',{...item,name:item.name+' (updated)'},item.id);changes++;}
 const totals=summary(state,today);peakLoans=Math.max(peakLoans,totals.onLoan);
 assert.equal(totals.onLoan,pending.size);assert.equal(totals.available+totals.onLoan,state.books.length);
 assert.equal(totals.overdue,state.books.filter(b=>loanDueWindow(b,today)==='overdue').length);
 const example=state.students[rand(state.students.length)];assert(search(state,'students',example.id).some(x=>x.id===example.id));
 const exampleBook=state.books[rand(state.books.length)];assert(search(state,'books',exampleBook.title).some(x=>x.id===exampleBook.id));
 persist(storage,state);
 if(d%7===0){state=loadState(storage);reloads++;assert.equal(state.books.filter(b=>b.loan).length,pending.size);}
}
assert.deepEqual(loadState(storage),state);
assert.equal(prior.report.active+issued-returned,pending.size);
assert.equal(prior.report.books+acquired-retired,state.books.length);
assert.equal(state.books.length,maxRecords);
console.log(JSON.stringify({days,schoolDays,closedDays,initialActive:prior.report.active,students:state.students.length,books:state.books.length,newStudents:studentSerial-prior.continuation.studentSerial,graduates,acquired,retired,retirementChecks,issued,returned,lateReturns:late,active:pending.size,peakLoans,weeklyReloads:reloads,protectedDeleteChecks:checks,recordEdits:changes,morningOverdueRecordDays:morningOverdue,savedBytes:Buffer.byteLength(storage.text),elapsedMs:Math.round(performance.now()-start),cumulativeIssues:prior.report.issued+issued,cumulativeReturns:prior.report.returned+returned}));
