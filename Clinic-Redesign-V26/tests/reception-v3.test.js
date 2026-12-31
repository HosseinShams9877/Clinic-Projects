const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), C=require('../assets/js/clinic-engine');
function api(role){
 const ctx={window:{Clinic:C,addEventListener(){}},document:{body:{dataset:{cxRole:role,cxPage:'customer'}},readyState:'loading',addEventListener(){},querySelector(){return null},querySelectorAll(){return []}},console,URLSearchParams,URL,location:{search:'?patient=p4'},setTimeout,clearTimeout};
 let code=fs.readFileSync(require.resolve('../assets/js/clinic-expansion.js'),'utf8');
 // Domain-only state tests: use real transaction engine, no DOM/notification layer.
 code=code.replace("if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();","commit=(fn,msg)=>C.tx(fn);globalThis.api={rxReminders,rxWriteReminder,rxCustomerRows,rxFilteredCustomers,rxTasks,rxNotesData,setQuery(q){rxCustomersQuery=q},setFilter(f){rxCustomersFilter=f}};");
 vm.runInNewContext(code,ctx);return ctx.api;
}
const r=api('reception'),d=api('doctor'); C.write(C.initial());
assert.equal(r.rxReminders(C.read()).filter(x=>x.status==='queued').length,4);
r.rxWriteReminder('rem3',{day:C.addDay(C.DAY,1),time:810},'تغییر زمانی');
assert.equal(r.rxReminders(C.read()).find(x=>x.id==='rem3').time,810);
r.rxWriteReminder('rem3',{status:'sent'},'ارسال نمونه');
assert.equal(r.rxReminders(C.read()).find(x=>x.id==='rem3').status,'sent');
assert.throws(()=>r.rxWriteReminder('rem3',{status:'sent'},'ارسال تکراری'));
assert.equal(C.read().audits.filter(x=>x.ref==='rem3').length,2);
console.log('PASS reminder reschedule, demo-send, duplicate protection and audit');
C.tx(s=>s.permissions.reception.notify=false);
assert.throws(()=>r.rxWriteReminder('rem4',{status:'cancelled'},'لغو'));
console.log('PASS notification permission'); C.write(C.initial());
assert.equal(r.rxCustomerRows(C.read()).length,104);
r.setQuery('۰۹۱۹۷۷۷۸۸۹۹');assert.equal(r.rxFilteredCustomers(C.read())[0].id,'p4');
r.setQuery('');r.setFilter('debt');assert.equal(r.rxFilteredCustomers(C.read()).length,3);
C.tx(s=>s.patients.unshift({id:'new1',name:'مراجع تازه',phone:'09120000000',created:C.DAY,sms:false}));
r.setFilter('new');assert(r.rxFilteredCustomers(C.read()).some(p=>p.id==='new1'));
console.log('PASS shared customer directory, normalized search and new customer');
assert(r.rxTasks(C.read()).some(t=>t.apt==='a3'));
C.tx(s=>s.rxTaskEdits={'late-cycle':{done:true,note:'تماس آزمایشی'}});
assert(r.rxTasks(C.read()).find(x=>x.id==='late-cycle').done);
console.log('PASS daily tasks from shared state and persistent completion');
C.tx(s=>{s.rxNotes=[{id:'note1',patient:'p4',author:'مریم صالحی',byRole:'reception',text:'تست',unread:true},{id:'note2',patient:'p1',author:'مریم صالحی',byRole:'reception',text:'نامرتبط',unread:true}];});
assert.equal(r.rxNotesData(C.read()).length,1);assert.equal(r.rxNotesData(C.read())[0].unread,false);assert.equal(d.rxNotesData(C.read())[0].unread,true);
C.tx(s=>s.rxNoteReads={'doctor:p4:note1':true});assert.equal(d.rxNotesData(C.read())[0].unread,false);
console.log('PASS notes patient partition and role-specific read status');
