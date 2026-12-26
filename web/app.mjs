import { sampleState, upsert, remove, changeIssue, search, loadState, persist } from './model.mjs';
const $=id=>document.getElementById(id);
const status=message=>{$('status').textContent=message;};
let state, fault=false;
try{state=loadState(localStorage);}catch(error){state=sampleState();fault=true;status('Saved demo data could not be read. Reset demo data to continue.');}
let kind='students', editId=null, confirmed=null;
const fields={
  students:[['id','Student ID','text',true,24],['name','Name','text',true,100],['roll','Roll number','number',true],['section','Section (A-Z)','text',true,1],['phone','Phone (optional; use sample data only)','tel',false,24]],
  books:[['id','Book ID','number',true],['title','Title','text',true,100],['author','Author','text',true,100]]
};
function button(label,fn,extra='') {
  const b=document.createElement('button');b.type='button';b.className='small '+extra;b.textContent=label;b.addEventListener('click',fn);b.disabled=fault;return b;
}
function update(next,message) {
  if(fault) throw Error('Reset demo data first.');
  try{persist(localStorage,next);}catch(error){throw Error('Browser storage is unavailable; no changes were saved.');}
  state=next;render();status(message);
}
function confirmAction(message,action) {
  $('confirmMessage').textContent=message;confirmed=action;$('confirm').returnValue='cancel';$('confirm').showModal();
}
$('confirm').addEventListener('close',()=>{if($('confirm').returnValue==='yes'&&confirmed){try{confirmed();}catch(error){status(error.message);}}confirmed=null;});
function addCell(row,value) {const td=document.createElement('td');td.textContent=String(value);row.append(td);return td;}
function render() {
  $('studentCount').textContent=state.students.length;
  $('bookCount').textContent=state.books.length;
  $('availableCount').textContent=state.books.filter(x=>!x.issued).length;
  $('issuedCount').textContent=state.books.filter(x=>x.issued).length;
  $('studentsTab').setAttribute('aria-pressed',String(kind==='students'));
  $('booksTab').setAttribute('aria-pressed',String(kind==='books'));
  $('title').textContent=kind==='students'?'Students':'Library';
  $('subtitle').textContent=kind==='students'?'Manage student details by ID.':'Manage books and issue or return them.';
  $('add').textContent=kind==='students'?'Add student':'Add book';$('add').disabled=fault;
  const titles=kind==='students'?['ID','Name','Roll','Section','Phone','Actions']:['ID','Title','Author','Status','Actions'];
  const hr=document.createElement('tr');
  for(const title of titles){const th=document.createElement('th');th.scope='col';th.textContent=title;hr.append(th);}
  $('headers').replaceChildren(hr);
  const matches=search(state,kind,$('search').value).sort((a,b)=>String(a.id).localeCompare(String(b.id),undefined,{numeric:true}));
  $('rows').replaceChildren();$('empty').hidden=matches.length>0;
  for(const item of matches){
    const row=document.createElement('tr');addCell(row,item.id);
    if(kind==='students'){addCell(row,item.name);addCell(row,item.roll);addCell(row,item.section);addCell(row,item.phone||'—');}
    else {
      addCell(row,item.title);addCell(row,item.author);
      const td=addCell(row,''),badge=document.createElement('span');
      badge.className='badge'+(item.issued?' issued':'');badge.textContent=item.issued?'Issued':'Available';td.append(badge);
    }
    const cell=addCell(row,''),container=document.createElement('div');container.className='row-actions';
    const currentKind=kind;
    container.append(button('Edit',()=>openForm(item)));
    if(kind==='books')container.append(button(item.issued?'Return':'Issue',()=>{try{update(changeIssue(state,item.id,!item.issued),item.issued?'Book returned.':'Book issued.');}catch(error){status(error.message);}}));
    const del=button('Delete',()=>confirmAction('Delete '+(item.name||item.title)+'?',()=>update(remove(state,currentKind,item.id),'Record deleted.')),'delete');
    if(kind==='books'&&item.issued){del.disabled=true;del.title='Return the book before deleting';}
    container.append(del);cell.append(container);$('rows').append(row);
  }
}
function openForm(item=null) {
  editId=item?.id??null;
  $('formTitle').textContent=(item?'Edit ':'Add ')+(kind==='students'?'student':'book');
  $('error').textContent='';$('fields').replaceChildren();
  for(const [key,label,type,required,max] of fields[kind]){
    const div=document.createElement('div');div.className='field';
    const l=document.createElement('label');l.htmlFor='field-'+key;l.textContent=label;
    const input=document.createElement('input');input.id='field-'+key;input.name=key;input.type=type;input.required=required;
    if(max)input.maxLength=max;
    if(type==='number'){input.min='1';input.max='2147483647';input.step='1';}
    input.value=item?.[key]??'';
    if(item&&key==='id')input.readOnly=true;
    if(key==='phone')input.autocomplete='off';
    div.append(l,input);$('fields').append(div);
  }
  $('dialog').showModal();
}
$('recordForm').addEventListener('submit',event=>{
  event.preventDefault();
  try{const raw=Object.fromEntries(new FormData(event.currentTarget));update(upsert(state,kind,raw,editId),'Record saved.');$('dialog').close();}
  catch(error){$('error').textContent=error.message;}
});
$('cancel').addEventListener('click',()=>$('dialog').close());
$('add').addEventListener('click',()=>openForm());
$('search').addEventListener('input',render);
$('studentsTab').addEventListener('click',()=>{kind='students';$('search').value='';render();});
$('booksTab').addEventListener('click',()=>{kind='books';$('search').value='';render();});
$('reset').addEventListener('click',()=>confirmAction('Replace the local demo records with the original sample data?',()=>{
  const next=sampleState();persist(localStorage,next);fault=false;state=next;$('search').value='';render();status('Sample data restored.');
}));
render();
