import { version, sampleState, upsert, remove, issueBook, returnBook, search, decodeState, persistIfUnchanged, storageKey, StorageConflict,
  localDay, offsetDay, loanStatus, loanDueWindow, borrowerName, activeLoans, studentLoans, summary, loanRegisterCsv } from './model.mjs';

const $=id=>document.getElementById(id);
let state,fault=false,expectedRaw,stale=false,saving=false;
const lockName=storageKey+":exclusive-write";
const conflictMessage="Records changed in another tab. Close this form and reopen it with the latest records.";
let today=localDay(), view='overview', editId=null, editKind=null, confirmed=null;
const views=['overview','students','library'];
const pageSize=20,pages={student:1,book:1};
let exportLoans=[];
const text=(element,value)=>{element.textContent=String(value);return element;};
const status=(message,error=false)=>{text($('status'),message);$('status').classList.toggle('error',error);};
try{expectedRaw=localStorage.getItem(storageKey);state=decodeState(expectedRaw);}catch(error){
  state={version,students:[],books:[]};fault=true;
  status('Saved demo records could not be read. They have not been overwritten. Reset demo data only if you want to replace them.',true);
}
function node(tag,className,value) {const el=document.createElement(tag);if(className)el.className=className;if(value!==undefined)text(el,value);return el;}
function button(label,fn,className='row-button',disabled=false,reason=''){
  const b=node('button',className,label);b.type='button';b.disabled=disabled;b.addEventListener('click',fn);
  if(reason)b.title=reason;return b;
}
function cell(row,label,content,cls=''){
  const td=node('td',cls);td.dataset.label=label;
  if(content instanceof Node)td.append(content);else text(td,content);
  row.append(td);return td;
}
function titleCell(value,meta){
  const wrap=node('div');wrap.append(node('span','cell-title',value),node('span','cell-meta',meta));return wrap;
}
const formatDate=value=>new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));
function dueNode(book){
  if(!book.loan)return node('span','cell-muted','—');
  if(!book.loan.dueDate)return node('span','cell-muted','Not recorded');
  const time=node('time','due '+loanStatus(book,today),formatDate(book.loan.dueDate));
  time.dateTime=book.loan.dueDate;return time;
}
function badge(book) {
  const kind=loanStatus(book,today),window=loanDueWindow(book,today);
  return node('span','badge '+(window==='due-today'?'due-today':kind),window==='due-today'?'Due today':kind==='available'?'Available':kind==='overdue'?'Overdue':'Checked out');
}
function borrowerNode(book){
  if(!book.loan)return node('span','cell-muted','—');
  if(book.loan.legacy)return titleCell('Unknown borrower','Earlier demo record');
  const s=state.students.find(x=>x.id===book.loan.studentId);
  return s?titleCell(s.name,s.id):node('span','cell-muted','Unknown borrower');
}
function anyDialogOpen(){return confirmed!==null||['confirm','recordDialog','loanDialog'].some(id=>$(id).open);}
function readLatest(){
  try{
    const raw=localStorage.getItem(storageKey);
    if(raw===expectedRaw&&!stale)return false;
    expectedRaw=raw;
    state=decodeState(raw);fault=false;stale=false;route();
    status('Records refreshed from another tab.');return true;
  }catch(error){
    state={version,students:[],books:[]};fault=true;stale=false;route();
    status('Saved demo records could not be read. They have not been overwritten.',true);return true;
  }
}
function markConflict(){
  stale=true;
  if($('recordDialog').open)text($('error'),conflictMessage);
  if($('loanDialog').open)text($('loanError'),conflictMessage);
  if($('confirm').open)text($('confirmMessage'),conflictMessage+' No action has been taken.');
}
function refreshWhenIdle(){
  if(saving||anyDialogOpen())return;
  if(stale)readLatest();
}
function detectExternalChange(){
  try{
    if(localStorage.getItem(storageKey)===expectedRaw)return;
    if(saving||anyDialogOpen()){markConflict();return;}
    readLatest();
  }catch(error){status('Browser storage is unavailable. No records were changed.',true);}
}
window.addEventListener('storage',event=>{
  if(event.storageArea===localStorage&&(event.key===storageKey||event.key===null))detectExternalChange();
});
window.addEventListener('focus',detectExternalChange);
async function update(next,message,allowFault=false,observedRevision=expectedRaw) {
  if(fault&&!allowFault)throw Error('Reset demo data first.');
  if(stale||observedRevision!==expectedRaw)throw new StorageConflict();
  if(saving)throw Error('A save is already in progress. Please wait.');
  // No uncoordinated fallback: older clients remain readable, not unsafe writers.
  if(!navigator.locks?.request)throw Error('Safe saving requires a browser with Web Locks support. Use a current browser; no records were changed.');
  const revision=observedRevision;
  saving=true;
  try{
    expectedRaw=await navigator.locks.request(lockName,{mode:'exclusive'},()=>persistIfUnchanged(localStorage,next,revision));
    state=next;fault=false;stale=false;
    try{route();status(message);}catch(error){status('Changes saved. Reload the page to refresh the workspace.',true);}
  }catch(error){
    if(error instanceof StorageConflict){markConflict();throw error;}
    throw Error('Browser storage is unavailable. No changes were saved.');
  }finally{
    saving=false;
    // A competing writer may have committed immediately after the lock released.
    detectExternalChange();
  }
}
async function guard(action){try{await action();}catch(error){refreshWhenIdle();status(error.message,true);}}
function confirmAction(title,message,label,action,danger=true) {
  if(saving||confirmed!==null)return;
  text($('confirmTitle'),title);text($('confirmMessage'),message);text($('confirmAction'),label);
  $('confirmAction').className=danger?'danger':'primary';
  confirmed={action,revision:expectedRaw};$('confirm').returnValue='cancel';$('confirm').showModal();
}
$('confirm').addEventListener('close',async()=>{
  // Closing a native dialog queues this handler. Keep the observed snapshot
  // pending even after .open becomes false, so storage events cannot rebase
  // an already-confirmed action onto a newer version.
  const pending=confirmed;
  if(!pending)return;
  let failure='';
  try{
    if($('confirm').returnValue==='yes'){
      if(stale||expectedRaw!==pending.revision)throw new StorageConflict();
      await pending.action(pending.revision);
    }
  }catch(error){failure=error.message;}
  finally{
    confirmed=null;
    refreshWhenIdle();
    if(failure)status(failure,true);
  }
});
for(const id of ['recordDialog','loanDialog']){
  $(id).addEventListener('close',refreshWhenIdle);
  $(id).addEventListener('cancel',event=>{if(saving)event.preventDefault();});
}
function returnAction(book) {
  confirmAction('Return book','Return “'+book.title+'”'+(book.loan?.legacy?'':' from '+borrowerName(state,book))+' to the available catalog?','Return book',
    revision=>update(returnBook(state,book.id),'Book returned: '+book.title+'.',false,revision),false);
}
function deleteAction(kind,item) {
  confirmAction('Delete record','Delete “'+(item.name||item.title)+'”? This removes the local record.','Delete record',
    revision=>update(remove(state,kind,item.id),'Record deleted.',false,revision));
}
function option(select,value,label) {const el=node('option','',label);el.value=String(value);select.append(el);return el;}
function options(select,items,defaultValue='all') {
  const previous=select.value||defaultValue;
  select.replaceChildren();for(const [value,label] of items)option(select,value,label);
  select.value=items.some(([v])=>String(v)===previous)?previous:defaultValue;
}
function sortedStudents(){return [...state.students].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id,undefined,{numeric:true}));}
function renderOverview(){
  const totals=summary(state,today),loans=activeLoans(state);
  text($('studentCount'),totals.students);text($('bookCount'),totals.books);text($('availableCount'),totals.available);
  text($('issuedCount'),totals.onLoan);text($('overdueCount'),totals.overdue);
  text($('dueTodayCount'),loans.filter(b=>loanDueWindow(b,today)==='due-today').length);
  text($('dueWeekCount'),loans.filter(b=>loanDueWindow(b,today)==='due-week').length);
  text($('dailyDate'),formatDate(today));$('dailyDate').dateTime=today;
  text($('inventoryRatio'),totals.available+' / '+totals.books);
  const pct=totals.books?Math.round(100*totals.available/totals.books):0;
  $('inventoryBar').style.width=pct+'%';$('inventoryProgress').setAttribute('aria-valuenow',String(pct));
  $('overviewRows').replaceChildren();$('overviewEmpty').hidden=loans.length!==0;
  $('overviewRows').closest('.table-wrap').hidden=loans.length===0;
  for(const book of loans.slice(0,6)){
    const row=node('tr');cell(row,'Book',titleCell(book.title,book.author));
    cell(row,'Borrower',borrowerNode(book));const td=cell(row,'Due date',dueNode(book));td.append(badge(book));
    cell(row,'Action',button('Return',()=>returnAction(book),'row-button prominent',fault));
    $('overviewRows').append(row);
  }
  for(const el of document.querySelectorAll('.quick-buttons button'))el.disabled=fault;
}
function pageRecords(prefix,matches,total,noun) {
  const count=matches.length,last=Math.max(1,Math.ceil(count/pageSize));
  const current=pages[prefix]=Math.max(1,Math.min(pages[prefix],last));
  const start=(current-1)*pageSize,end=Math.min(start+pageSize,count);
  text($(prefix+'Results'),count>pageSize? (start+1)+'–'+end+' of '+count+' matching '+noun:count+' of '+total+' '+noun);
  $(prefix+'Pagination').hidden=last===1;
  text($(prefix+'Page'),'Page '+current+' of '+last);
  $(prefix+'Prev').disabled=current===1;
  $(prefix+'Next').disabled=current===last;
  return matches.slice(start,end);
}
for(const [prefix,renderPage] of [['student',renderStudents],['book',renderLibrary]]){
  for(const [suffix,delta] of [['Prev',-1],['Next',1]])$(prefix+suffix).addEventListener('click',()=>{
    pages[prefix]+=delta;renderPage();
    $(prefix+'Results').scrollIntoView({block:'start'});
  });
}
function emptyModule(prefix,all,filtered,kind){
  const empty=$(prefix+'Empty');empty.hidden=filtered.length>0;
  $(prefix+'Rows').closest('.table-wrap').hidden=filtered.length===0;
  const action=$(prefix+'EmptyAction');
  if(!all.length){
    text($(prefix+'EmptyTitle'),kind==='students'?'No students yet':'No books yet');
    text($(prefix+'EmptyText'),kind==='students'?'Create the first student record to start the directory.':'Add a book to begin the catalog.');
    text(action,kind==='students'?'Add student':'Add book');action.onclick=()=>openRecord(kind);action.disabled=fault;
  }else{
    text($(prefix+'EmptyTitle'),'No matching records');
    text($(prefix+'EmptyText'),'Try clearing the search or choosing different filters.');
    text(action,'Clear filters');action.onclick=kind==='students'?clearStudents:clearBooks;action.disabled=false;
  }
}
function renderStudents() {
  const sections=[...new Set(state.students.map(x=>x.section))].sort();
  options($('sectionFilter'),[['all','All sections'],...sections.map(s=>[s,'Section '+s])]);
  const section=$('sectionFilter').value,loanFilter=$('studentLoanFilter').value;
  const matches=search(state,'students',$('studentSearch').value)
    .filter(x=>(section==='all'||x.section===section)&&
       (loanFilter==='all'||(studentLoans(state,x.id).length>0)===(loanFilter==='active')))
    .sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id,undefined,{numeric:true}));
  const visible=pageRecords('student',matches,state.students.length,'students');
  $('studentRows').replaceChildren();
  for(const item of visible){
    const row=node('tr'),loans=studentLoans(state,item.id);cell(row,'Student',titleCell(item.name,item.id));
    cell(row,'Roll no.',item.roll);cell(row,'Section',item.section);cell(row,'Contact',item.phone||'—','cell-muted');
    cell(row,'Active loans',loans.length?button(String(loans.length)+' active',()=>goLibrary('checked-out',item.id),'loan-count'):node('span','cell-muted','None'));
    const actions=node('div','row-actions');
    actions.append(button('Edit',()=>openRecord('students',item),'row-button',fault));
    const del=button('Delete',()=>deleteAction('students',item),'row-button delete',fault||loans.length>0,loans.length?'Return active loans first.':'');
    actions.append(del);const td=cell(row,'Actions',actions);
    if(loans.length)td.append(node('div','muted-note','Return loans before deleting.'));
    $('studentRows').append(row);
  }
  emptyModule('student',state.students,matches,'students');
}
function renderLibrary() {
  const students=sortedStudents();
  const borrowers=[['all','All borrowers'],...students.map(s=>['student:'+s.id,s.name+' ('+s.id+')'])];
  if(state.books.some(b=>b.loan?.legacy))borrowers.push(['legacy','Unknown borrower']);
  options($('borrowerFilter'),borrowers);
  const filter=$('bookStatusFilter').value,borrower=$('borrowerFilter').value;
  const matches=search(state,'books',$('bookSearch').value).filter(book=>{
    if(filter==='available'&&book.loan)return false;
    if(filter==='checked-out'&&!book.loan)return false;
    if(['overdue','due-today','due-week'].includes(filter)&&loanDueWindow(book,today)!==filter)return false;
    if(borrower==='legacy')return Boolean(book.loan?.legacy);
    if(borrower!=='all'&&book.loan?.studentId!==borrower.slice(8))return false;
    return true;
  }).sort((a,b)=>['checked-out','overdue','due-today','due-week'].includes(filter)
    ?(a.loan?.dueDate??'9999-12-31').localeCompare(b.loan?.dueDate??'9999-12-31')||a.title.localeCompare(b.title)||a.id-b.id
    :a.title.localeCompare(b.title)||a.id-b.id);
  const visible=pageRecords('book',matches,state.books.length,'books');
  exportLoans=matches.filter(book=>book.loan);
  $('exportLoans').disabled=fault||exportLoans.length===0;
  $('exportLoans').setAttribute('title',exportLoans.length?'Download '+exportLoans.length+' matching active fictional loans':'No matching active loans to export');
  $('bookRows').replaceChildren();
  for(const book of visible){
    const row=node('tr');cell(row,'Book',titleCell(book.title,'#'+book.id+' · '+book.author));
    cell(row,'Status',badge(book));cell(row,'Borrower',borrowerNode(book));cell(row,'Due date',dueNode(book));
    const actions=node('div','row-actions');
    actions.append(button(book.loan?'Return':'Issue',()=>book.loan?returnAction(book):openLoan(book.id),'row-button prominent',fault));
    actions.append(button('Edit',()=>openRecord('books',book),'row-button',fault));
    actions.append(button('Delete',()=>deleteAction('books',book),'row-button delete',fault||Boolean(book.loan),book.loan?'Return the book before deleting.':''));
    const td=cell(row,'Actions',actions);if(book.loan)td.append(node('div','muted-note','Return before deleting.'));
    $('bookRows').append(row);
  }
  emptyModule('book',state.books,matches,'books');
}
function render() {renderOverview();renderStudents();renderLibrary();}
function clearStudents(){ pages.student=1;$('studentSearch').value='';$('sectionFilter').value='all';$('studentLoanFilter').value='all';renderStudents();}
function clearBooks(){ pages.book=1;$('bookSearch').value='';$('bookStatusFilter').value='all';$('borrowerFilter').value='all';renderLibrary();}
function go(viewName){
  if(location.hash!=='#'+viewName)location.hash=viewName;else route();
}
function goLibrary(filter='all',student='all'){
  clearBooks();$('bookStatusFilter').value=filter;
  $('borrowerFilter').value=student==='all'?'all':'student:'+student;renderLibrary();go('library');
}
function pageButton(label,action,style='primary'){
  return button(label,()=>handle(action),style,fault);
}
function route(){
  const next=location.hash.slice(1),previous=view;view=views.includes(next)?next:'overview';
  const title={overview:'Overview',students:'Students',library:'Library'}[view];
  const desc={overview:'Manage students and school library records in one place.',students:'Maintain the student directory and see current borrowing activity.',library:'Manage the catalog, issue books and monitor due dates.'}[view];
  text($('pageTitle'),title);text($('pageDescription'),desc);document.title=title+' | School';
  for(const v of views){$(v+'View').hidden=v!==view;const link=document.querySelector('[data-nav="'+v+'"]');if(v===view)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');}
  $('pageActions').replaceChildren();
  if(view==='overview')$('pageActions').append(pageButton('Issue book','issue'));
  if(view==='students')$('pageActions').append(pageButton('Add student','new-student'));
  if(view==='library')$('pageActions').append(pageButton('Add book','new-book','secondary'),pageButton('Issue book','issue'));
  render();
  if(previous!==view){window.scrollTo(0,0);$('pageTitle').focus({preventScroll:true});}
}
function handle(action){
  if(action==='students'){clearStudents();go('students');}
  else if(action==='library')goLibrary();
  else if(action==='loans')goLibrary('checked-out');
  else if(['overdue','due-today','due-week'].includes(action))goLibrary(action);
  else if(action==='new-student')openRecord('students');
  else if(action==='new-book')openRecord('books');
  else if(action==='issue')openLoan();
}
document.addEventListener('click',event=>{const action=event.target.closest('[data-action]');if(action&&!action.disabled)handle(action.dataset.action);});
window.addEventListener('hashchange',route);
$('quickLookup').addEventListener('submit',event=>{
  event.preventDefault();
  const query=$('quickQuery').value.trim();
  if(event.submitter?.value==='books'){
    clearBooks();$('bookSearch').value=query;renderLibrary();go('library');
  }else{
    clearStudents();$('studentSearch').value=query;renderStudents();go('students');
  }
});
const fields={
 students:[['id','Student ID','text',true,24],['name','Name','text',true,100],['roll','Roll number','number',true],['section','Section (A-Z)','text',true,1],['phone','Contact number (optional)','tel',false,24]],
 books:[['id','Book ID','number',true],['title','Title','text',true,100],['author','Author','text',true,100]]
};
function suggestedId(kind) {
  const used=new Set(state[kind].map(x=>x.id));
  for(let n=1;n<=state[kind].length+1;n++){const id=kind==='students'?'s'+n:n;if(!used.has(id))return String(id);}
}
function openRecord(kind,item=null){
  if(fault||saving)return;
  editKind=kind;editId=item?.id??null;
  text($('formTitle'),(item?'Edit ':'Add ')+(kind==='students'?'student':'book'));
  text($('formDescription'),kind==='students'?'Use a unique student ID and section roll number.':'Use a unique catalog ID for each book.');
  text($('saveRecord'),item?'Save changes':kind==='students'?'Add student':'Add book');
  text($('error'),'');$('fields').replaceChildren();
  for(const [key,label,type,required,max] of fields[kind]){
    const l=node('label');l.htmlFor='field-'+key;l.append(node('span','',label));
    const input=node('input');input.id='field-'+key;input.name=key;input.type=type;input.required=required;
    if(type==='number')input.inputMode='numeric';
    if(key==='section'){input.autocapitalize='characters';input.spellcheck=false;}
    if(key==='id'){input.autocapitalize='off';input.spellcheck=false;}
    if(key==='name'||key==='title'||key==='author')input.autocapitalize='words';
    if(max)input.maxLength=max;if(type==='number'){input.min='1';input.max='2147483647';input.step='1';}
    input.value=item?.[key]??(key==='id'?suggestedId(kind):'');
    if(item&&key==='id')input.readOnly=true;
    if(key==='phone'){input.autocomplete='off';l.append(input,node('small','field-hint','Use fictional contact numbers only.'));}
    else l.append(input);
    $('fields').append(l);
  }
  $('recordDialog').showModal();
  const first=$('fields').querySelector('input:not([readonly])');if(first)first.focus();
}
$('recordForm').addEventListener('submit',async event=>{
  event.preventDefault();
  if(saving)return;
  $('saveRecord').disabled=true;
  try {
    if(stale)throw new StorageConflict();
    const raw=Object.fromEntries(new FormData(event.currentTarget));
    await update(upsert(state,editKind,raw,editId),(editKind==='students'?'Student':'Book')+' saved.');
    $('recordDialog').close();
  }catch(error){text($('error'),error.message);}
  finally{$('saveRecord').disabled=false;}
});
for(const id of ['cancel','cancelIcon'])$(id).addEventListener('click',()=>{if(!saving)$('recordDialog').close();});
function refreshLoanChoices(){
  const bookQuery=$('loanBookQuery').value.trim(),studentQuery=$('loanStudentQuery').value.trim();
  const books=search(state,'books',bookQuery).filter(b=>!b.loan).sort((a,b)=>a.title.localeCompare(b.title));
  const matches=new Set(search(state,'students',studentQuery).map(s=>s.id));
  const students=sortedStudents().filter(s=>matches.has(s.id));
  options($('loanBook'),[['','Select a book'],...books.map(b=>[b.id,b.title+' (#'+b.id+')'])],'');
  options($('loanStudent'),[['','Select a student'],...students.map(s=>[s.id,s.name+' ('+s.id+')'])],'');
  text($('loanMatchNote'),books.length+' available '+(books.length===1?'book':'books')+' · '+students.length+' matching '+(students.length===1?'student':'students'));
  $('saveLoan').disabled=!books.length||!students.length;
}
for(const id of ['loanBookQuery','loanStudentQuery'])$(id).addEventListener('input',refreshLoanChoices);
function openLoan(id=null) {
  if(fault||saving)return;
  $('loanBookQuery').value='';$('loanStudentQuery').value='';
  $('loanBook').value='';$('loanStudent').value='';
  refreshLoanChoices();
  if(id!==null&&state.books.some(b=>b.id===id&&!b.loan))$('loanBook').value=String(id);
  today=localDay();$('loanDueDate').min=today;$('loanDueDate').value=offsetDay(today,14);syncLoanPresets();
  text($('loanError'),!state.books.some(b=>!b.loan)?'No available books. Return a loan or add a book first.':!state.students.length?'Add a student before issuing books.':'');
  $('loanDialog').showModal();(id!==null?$('loanStudentQuery'):$('loanBookQuery')).focus();
}
function syncLoanPresets(){
  const start=localDay();
  for(const b of document.querySelectorAll('[data-loan-days]'))
    b.setAttribute('aria-pressed',String($('loanDueDate').value===offsetDay(start,Number(b.dataset.loanDays))));
}
for(const b of document.querySelectorAll('[data-loan-days]'))b.addEventListener('click',()=>{
  $('loanDueDate').value=offsetDay(localDay(),Number(b.dataset.loanDays));syncLoanPresets();
});
$('loanDueDate').addEventListener('input',syncLoanPresets);
$('loanForm').addEventListener('submit',async event=>{
  event.preventDefault();
  if(saving)return;
  $('saveLoan').disabled=true;
  try{
    if(stale)throw new StorageConflict();
    const id=Number($('loanBook').value),book=state.books.find(b=>b.id===id);
    await update(issueBook(state,id,$('loanStudent').value,$('loanDueDate').value,localDay()),'Book issued: '+book.title+'.');
    $('loanDialog').close();
  }catch(error){text($('loanError'),error.message);}
  finally{if($('loanDialog').open)refreshLoanChoices();}
});
for(const id of ['cancelLoan','closeLoan'])$(id).addEventListener('click',()=>{if(!saving)$('loanDialog').close();});
for(const id of ['studentSearch','sectionFilter','studentLoanFilter'])$(id).addEventListener(id==='studentSearch'?'input':'change',()=>{pages.student=1;renderStudents();});
for(const id of ['bookSearch','bookStatusFilter','borrowerFilter'])$(id).addEventListener(id==='bookSearch'?'input':'change',()=>{pages.book=1;renderLibrary();});
$('clearStudents').addEventListener('click',clearStudents);$('clearBooks').addEventListener('click',clearBooks);
$('exportLoans').addEventListener('click',()=>guard(()=>{
  if(!exportLoans.length||fault)return;
  const csv=loanRegisterCsv(state,exportLoans,localDay());
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const link=node('a');link.href=url;link.download='school-fictional-loans-'+localDay()+'.csv';document.body.append(link);
  try{link.click();status('Exported '+exportLoans.length+' fictional '+(exportLoans.length===1?'loan':'loans')+'.');}
  finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
}));
$('reset').addEventListener('click',()=>confirmAction('Reset demo data','Replace your local demo records and loans with the fictional sample records?','Reset demo data',async revision=>{
  await update(sampleState(),'Sample records restored.',true,revision);
  clearStudents();clearBooks();route();
}));
function refreshDate(){const day=localDay();if(day!==today){today=day;render();}}
window.addEventListener('focus',refreshDate);setInterval(refreshDate,60000);
route();
