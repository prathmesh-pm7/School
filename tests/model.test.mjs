import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleState,upsert,remove,changeIssue,search,persist,loadState} from '../web/model.mjs';
const candidate={id:'s2',name:'Sample Learner',roll:'2',section:'B',phone:''};
test('student CRUD, validation, and duplicate roll constraints',()=>{
 let s=sampleState();s=upsert(s,'students',candidate);assert.equal(s.students.length,2);
 assert.throws(()=>upsert(s,'students',candidate),/ID already/);
 assert.throws(()=>upsert(s,'students',{...candidate,id:'s3'}),/roll number/);
 assert.throws(()=>upsert(s,'students',{...candidate,id:'s3',roll:0}),/positive/);
 assert.throws(()=>upsert(s,'students',{...candidate,id:'s3',roll:3,phone:'invalid'}),/phone/);
 s=upsert(s,'students',{...candidate,name:'Updated Learner'},'s2');
 assert.equal(search(s,'students','updated').length,1);
 assert.throws(()=>upsert(s,'students',{...candidate,id:'s3'},'s2'),/cannot be changed/);
 s=remove(s,'students','s2');assert.equal(s.students.length,1);
});
test('book CRUD and issue transitions',()=>{
 let s=upsert(sampleState(),'books',{id:5,title:'Sample Book',author:'Demo Author'});
 s=changeIssue(s,5,true);assert.equal(s.books.find(x=>x.id===5).issued,true);
 assert.throws(()=>changeIssue(s,5,true),/already issued/);
 assert.throws(()=>remove(s,'books',5),/before deleting/);
 s=upsert(s,'books',{id:5,title:'Updated Book',author:'Demo Author'},5);
 assert.equal(s.books.find(x=>x.id===5).issued,true);
 s=changeIssue(s,5,false);s=remove(s,'books',5);
 assert.equal(s.books.length,4);
 assert.throws(()=>changeIssue(s,5,false),/not found/);
});
test('storage round-trip and invalid stored data',()=>{
 const storage={raw:null,getItem(){return this.raw;},setItem(k,v){this.raw=v;}};
 let s=upsert(sampleState(),'students',candidate);s=changeIssue(s,1,true);
 persist(storage,s);assert.deepEqual(loadState(storage),s);
 storage.raw='{}';assert.throws(()=>loadState(storage),/Invalid saved data/);
});
