// Keep the original storage key so existing demo records survive upgrades.
export const storageKey = 'school-demo-v1';
export const version = 2;
export const maxRecords = 1000;
export const maxStorageLength = 1_000_000;
export function localDay(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
}
export function validDay(value) {
  if (typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number(value.slice(0,4))<1900) return false;
  const d=new Date(value+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
}
export function offsetDay(day, amount) {
  if(!validDay(day)||!Number.isInteger(amount)) throw Error('Invalid calendar date.');
  const date=new Date(day+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+amount);
  return date.toISOString().slice(0,10);
}
export function sampleState(today=localDay()) {
  return {version,students:[
    {id:'s1',name:'Avery Demo',roll:1,section:'A',phone:''},
    {id:'s2',name:'Jordan Demo',roll:2,section:'A',phone:''},
    {id:'s3',name:'Morgan Demo',roll:1,section:'B',phone:''}
  ],books:[
    {id:1,title:'The Great Gatsby',author:'F. Scott Fitzgerald',loan:null},
    {id:2,title:'1984',author:'George Orwell',loan:{studentId:'s2',borrowedOn:offsetDay(today,-14),dueDate:offsetDay(today,-2)}},
    {id:3,title:'To Kill a Mockingbird',author:'Harper Lee',loan:null},
    {id:4,title:'Pride and Prejudice',author:'Jane Austen',loan:{studentId:'s1',borrowedOn:offsetDay(today,-4),dueDate:offsetDay(today,5)}},
    {id:5,title:'A Brief History of Time',author:'Stephen Hawking',loan:null}
  ]};
}
const clean = (value, label, limit=100) => {
  if(typeof value!=='string'||!value.trim()||value.trim().length>limit||/[\u0000-\u001f\u007f-\u009f]/u.test(value)) throw Error('Enter a valid '+label+'.');
  return value.trim();
};
function studentId(raw) {
  const result=clean(raw,'student ID',24);
  if(!/^[A-Za-z0-9_-]+$/.test(result)) throw Error('Student ID may contain letters, numbers, hyphens and underscores.');
  return result;
}
function positive(value,label) {
  const string=String(value).trim(), number=Number(string);
  if(!/^\d+$/.test(string)||!Number.isInteger(number)||number<=0||number>2147483647) throw Error('Enter a positive '+label+'.');
  return number;
}
function student(raw) {
  const section=String(raw.section??'').trim().toUpperCase(), phone=String(raw.phone??'').trim();
  if(!/^[A-Z]$/.test(section)) throw Error('Enter a section from A to Z.');
  if(phone&&(!/^[0-9+ ()-]{1,24}$/.test(phone)||!/[0-9]/.test(phone))) throw Error('Invalid optional phone number.');
  return {id:studentId(raw.id),name:clean(raw.name,'name'),roll:positive(raw.roll,'roll number'),section,phone};
}
function book(raw,loan=null) {
  return {id:positive(raw.id,'book ID'),title:clean(raw.title,'title'),author:clean(raw.author,'author'),loan};
}
export function upsert(state,kind,raw,editingId=null) {
  if(!['students','books'].includes(kind)) throw Error('Unknown record type.');
  const records=state[kind], old=editingId===null?null:records.find(x=>x.id===editingId);
  if(editingId!==null&&!old) throw Error('Record not found.');
  const next=kind==='students'?student(raw):book(raw,old?.loan??null);
  if(old&&next.id!==old.id) throw Error('Record ID cannot be changed.');
  if(!old&&records.length>=maxRecords) throw Error('Demo record limit reached.');
  if(records.some(x=>x.id===next.id&&x.id!==editingId)) throw Error('This ID already exists.');
  if(kind==='students'&&records.some(x=>x.id!==editingId&&x.roll===next.roll&&x.section===next.section))
    throw Error('This roll number is already used in the section.');
  return {...state,[kind]:old?records.map(x=>x.id===old.id?next:x):[...records,next]};
}
export function studentLoans(state,id) {
  return state.books.filter(book=>book.loan?.studentId===id);
}
export function remove(state,kind,id) {
  if(!['students','books'].includes(kind)) throw Error('Unknown record type.');
  const old=state[kind].find(x=>x.id===id);
  if(!old) throw Error('Record not found.');
  if(kind==='books'&&old.loan) throw Error('Return the book before deleting it.');
  if(kind==='students'&&studentLoans(state,id).length) throw Error('This student has active loans. Return all their books before removing the record.');
  return {...state,[kind]:state[kind].filter(x=>x.id!==id)};
}
export function issueBook(state,id,borrower,dueDate,today=localDay()) {
  const old=state.books.find(x=>x.id===id);
  if(!old) throw Error('Book not found.');
  if(old.loan) throw Error('This book is already checked out.');
  if(!state.students.some(x=>x.id===borrower)) throw Error('Choose an existing student.');
  if(!validDay(today)||!validDay(dueDate)||dueDate<today) throw Error('Choose a valid due date today or later.');
  return {...state,books:state.books.map(x=>x.id===id?{...x,loan:{studentId:borrower,borrowedOn:today,dueDate}}:x)};
}
export function returnBook(state,id) {
  const old=state.books.find(x=>x.id===id);
  if(!old) throw Error('Book not found.');
  if(!old.loan) throw Error('This book is already available.');
  return {...state,books:state.books.map(x=>x.id===id?{...x,loan:null}:x)};
}
export function loanStatus(book,today=localDay()) {
  if(!book.loan) return 'available';
  return book.loan.dueDate&&book.loan.dueDate<today?'overdue':'checked-out';
}
// Keep date windows independent of status and the saved schema. Today is
// excluded from the upcoming seven-day window; unknown legacy dates never count.
export function loanDueWindow(book,today=localDay()) {
  if(!book.loan) return 'none';
  const due=book.loan.dueDate;
  if(!validDay(due)||!validDay(today)) return 'unknown';
  if(due<today) return 'overdue';
  if(due===today) return 'due-today';
  // Use calendar days, not elapsed time (DST does not affect this range).
  const days=(Date.parse(due+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000;
  return days<=7?'due-week':'later';
}
export function borrowerName(state,book) {
  if(!book.loan) return '';
  if(book.loan.legacy) return 'Unknown borrower';
  return state.students.find(x=>x.id===book.loan.studentId)?.name??'Unknown borrower';
}
export function activeLoans(state) {
  return state.books.filter(x=>x.loan).sort((a,b)=>(a.loan.dueDate??'9999-12-31').localeCompare(b.loan.dueDate??'9999-12-31')||a.id-b.id);
}
// Export only current fictional loans matching the caller's selection.
function csvCell(value) {
  let safe=String(value??'');
  // Detect formula-like prefixes even when importers normalize full-width
  // characters or ignore leading whitespace/format controls. Normalize only
  // the detection copy; preserve the original field in the exported cell.
  const probe=safe.normalize('NFKC').replace(/^[\s\p{Default_Ignorable_Code_Point}\u0000-\u001f\u007f-\u009f]+/u,'');
  if(/^[=+@-]/u.test(probe)||/^[\t\r\n]/.test(safe))safe="'"+safe;
  return '"'+safe.replace(/"/g,'""')+'"';
}
export function loanRegisterCsv(state,books,today=localDay()) {
  const header=['Fictional demo','Book ID','Title','Borrower ID','Borrower','Borrowed on','Due date','Status'];
  const selected=new Set(books.map(book=>book.id));
  const rows=activeLoans(state).filter(book=>selected.has(book.id)).map(book=>{
    const loan=book.loan,window=loanDueWindow(book,today);
    return ['Fictional only',book.id,book.title,loan.studentId??'',borrowerName(state,book),loan.borrowedOn??'',loan.dueDate??'',
      window==='overdue'?'Overdue':window==='due-today'?'Due today':window==='unknown'?'Unknown due date':'Checked out'];
  });
  return '\uFEFF'+[header,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
export function summary(state,today=localDay()) {
  const loans=activeLoans(state);
  return {students:state.students.length,books:state.books.length,onLoan:loans.length,
    available:state.books.length-loans.length,overdue:loans.filter(b=>loanStatus(b,today)==='overdue').length};
}
export function search(state,kind,query) {
  const needle=String(query).trim().toLowerCase();
  return state[kind].filter(x=>{
    const values=kind==='students'?[x.id,x.name,x.roll,x.section,x.phone]:[x.id,x.title,x.author,borrowerName(state,x)];
    return values.some(v=>String(v).toLowerCase().includes(needle));
  });
}
function validated(raw) {
  if(!raw||!Array.isArray(raw.students)||!Array.isArray(raw.books)||
     (raw.version!==undefined&&raw.version!==1&&raw.version!==version)) throw Error('Invalid or unsupported saved records.');
  if(raw.students.length>maxRecords||raw.books.length>maxRecords) throw Error('Saved demo record limit exceeded.');
  const legacy=raw.version!==version;
  const state={version,students:[],books:[]};
  const studentIds=new Set(),rolls=new Set(),bookIds=new Set();
  for(const x of raw.students){
    const next=student(x),roll=next.section+':'+next.roll;
    if(studentIds.has(next.id))throw Error('This ID already exists.');
    if(rolls.has(roll))throw Error('This roll number is already used in the section.');
    studentIds.add(next.id);rolls.add(roll);state.students.push(next);
  }
  for(const x of raw.books) {
    const next=book(x);
    if(bookIds.has(next.id))throw Error('This ID already exists.');
    bookIds.add(next.id);
    let loan;
    if(legacy) {
      if(typeof x.issued!=='boolean') throw Error('Invalid saved borrowing status.');
      loan=x.issued?{legacy:true,studentId:null,borrowedOn:null,dueDate:null}:null;
    } else if(x.loan===null) loan=null;
    else if(x.loan?.legacy===true&&x.loan.studentId===null&&x.loan.borrowedOn===null&&x.loan.dueDate===null)
      loan={legacy:true,studentId:null,borrowedOn:null,dueDate:null};
    else {
      const v=x.loan;
      if(!v||!studentIds.has(v.studentId)||!validDay(v.borrowedOn)||!validDay(v.dueDate)||v.dueDate<v.borrowedOn)
        throw Error('Invalid saved loan. No records were changed.');
      loan={studentId:v.studentId,borrowedOn:v.borrowedOn,dueDate:v.dueDate};
    }
    state.books.push({...next,loan});
  }
  return state;
}
export class StorageConflict extends Error {
  constructor(){super('Records changed in another tab. Close this form and reopen it with the latest records.');this.name='StorageConflict';}
}
export function decodeState(text) {
  if(text!==null&&text.length>maxStorageLength) throw Error('Saved demo storage limit exceeded.');
  return text===null?sampleState():validated(JSON.parse(text));
}
export function loadState(storage) {return decodeState(storage.getItem(storageKey));}
function encodedState(state,revision=null) {
  const clean=validated(state);
  // Storage-only token: existing v2 records and fixtures still decode unchanged.
  const encoded=JSON.stringify(revision===null?clean:{...clean,storageRevision:revision});
  if(encoded.length>maxStorageLength) throw Error('Demo storage limit reached.');
  return encoded;
}
export function persist(storage,state) {
  // Test fixture and single-writer initialization; UI commits use a lock.
  const encoded=encodedState(state);
  storage.setItem(storageKey,encoded);
  return encoded;
}
export function persistIfUnchanged(storage,state,expectedRaw) {
  // Must run while holding the same origin-wide exclusive writer lock.
  // The exact stored bytes are the revision token, including legacy and null.
  if(storage.getItem(storageKey)!==expectedRaw)throw new StorageConflict();
  const encoded=encodedState(state,globalThis.crypto.randomUUID());
  storage.setItem(storageKey,encoded);
  return encoded;
}
