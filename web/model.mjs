export const storageKey = 'school-demo-v1';
export function sampleState() {
  return {
    students: [{id:'s1',name:'Demo Student',roll:1,section:'A',phone:''}],
    books:[
      {id:1,title:'The Great Gatsby',author:'F. Scott Fitzgerald',issued:false},
      {id:2,title:'1984',author:'George Orwell',issued:false},
      {id:3,title:'To Kill a Mockingbird',author:'Harper Lee',issued:false},
      {id:4,title:'Pride and Prejudice',author:'Jane Austen',issued:false}
    ]
  };
}
const clean = (value, label, limit=100) => {
  if(typeof value!=='string'||!value.trim()||value.trim().length>limit) throw Error('Invalid '+label+'.');
  return value.trim();
};
function id(raw) {
  const result=clean(raw,'student ID',24);
  if(!/^[A-Za-z0-9_-]+$/.test(result)) throw Error('Student ID may contain letters, numbers, hyphens and underscores.');
  return result;
}
function positive(value,label) {
  const string=String(value).trim();
  const number=Number(string);
  if(!/^\d+$/.test(string)||!Number.isInteger(number)||number<=0||number>2147483647) throw Error('Enter a positive '+label+'.');
  return number;
}
function student(raw) {
  const section=String(raw.section??'').toUpperCase();
  const phone=String(raw.phone??'').trim();
  if(!/^[A-Z]$/.test(section)) throw Error('Enter a section from A to Z.');
  if(phone&&(!/^[0-9+ ()-]{1,24}$/.test(phone)||!/[0-9]/.test(phone))) throw Error('Invalid optional phone number.');
  return {id:id(raw.id),name:clean(raw.name,'name'),roll:positive(raw.roll,'roll number'),section,phone};
}
function book(raw,issued=false) {
  return {id:positive(raw.id,'book ID'),title:clean(raw.title,'title'),author:clean(raw.author,'author'),issued:Boolean(issued)};
}
export function upsert(state,kind,raw,editingId=null) {
  const records=state[kind];
  if(!records||!['students','books'].includes(kind)) throw Error('Unknown record type.');
  const old=editingId===null?null:records.find(x=>x.id===editingId);
  if(editingId!==null&&!old) throw Error('Record not found.');
  const next=kind==='students'?student(raw):book(raw,old?.issued);
  if(old&&next.id!==old.id) throw Error('Record ID cannot be changed.');
  if(records.some(x=>x.id===next.id&&x.id!==editingId)) throw Error('ID already exists.');
  if(kind==='students'&&records.some(x=>x.id!==editingId&&x.roll===next.roll&&x.section===next.section))
    throw Error('This roll number is already used in the section.');
  return {...state,[kind]:old?records.map(x=>x.id===old.id?next:x):[...records,next]};
}
export function remove(state,kind,id) {
  const old=state[kind]?.find(x=>x.id===id);
  if(!old) throw Error('Record not found.');
  if(kind==='books'&&old.issued) throw Error('Return the issued book before deleting it.');
  return {...state,[kind]:state[kind].filter(x=>x.id!==id)};
}
export function changeIssue(state,id,issued) {
  const old=state.books.find(x=>x.id===id);
  if(!old) throw Error('Book not found.');
  if(old.issued===issued) throw Error(issued?'Book is already issued.':'Book is already available.');
  return {...state,books:state.books.map(x=>x.id===id?{...x,issued}:x)};
}
export function search(state,kind,query) {
  query=String(query).trim().toLowerCase();
  return state[kind].filter(x=>Object.values(x).filter(v=>typeof v!=='boolean').some(v=>String(v).toLowerCase().includes(query)));
}
export function loadState(storage) {
  const text=storage.getItem(storageKey);
  if(!text) return sampleState();
  const raw=JSON.parse(text);
  if(!raw||!Array.isArray(raw.students)||!Array.isArray(raw.books)) throw Error('Invalid saved data.');
  let state={students:[],books:[]};
  for(const x of raw.students) state=upsert(state,'students',x);
  for(const x of raw.books) {
    if(typeof x.issued!=='boolean') throw Error('Invalid saved status.');
    state=upsert(state,'books',x);
    if(x.issued) state=changeIssue(state,Number(x.id),true);
  }
  return state;
}
export function persist(storage,state) { storage.setItem(storageKey,JSON.stringify(state)); }
