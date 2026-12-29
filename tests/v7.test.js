const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const C=require('../assets/js/clinic-engine'),V=require('../assets/js/clinic-domain-v7');
let s=C.initial(),q=V.init(s);C.ensure(q.suppliers.length>=3,'suppliers');
assert(q.suppliers.filter(x=>x.items.includes(s.items[0].id)).length>=2);
const b0=C.stock(s,s.items[0].id);
C.receipt(s,{supplier:q.suppliers[0].name,ref:'INV-test',day:C.DAY,warehouse:q.warehouses[0]},[{item:s.items[0].id,lot:'V7T',expiry:C.addDay(C.DAY,30),qty:2,pack:false,cost:50000}],'مدیر');
assert.equal(C.stock(s,s.items[0].id),b0+2);
const r={id:'credit-test',kind:'payable',party:'آزمایشی',ref:'INV-test',amount:100000,paid:0,day:C.DAY,due:C.addDay(C.DAY,7)};q.ledger.push(r);
V.settle(s,'payable',r.id,40000,C.DAY,'بانکی');assert.equal(V.balance(r),60000);assert.throws(()=>V.settle(s,'payable',r.id,70000,C.DAY,'بانکی'));V.settle(s,'payable',r.id,60000,C.DAY,'بانکی');assert.equal(V.balance(r),0);
console.log('PASS supplier many-to-many, stock receipt and partial/full payable settlement');
let c=s.calls[0],priority=[c.eligible[3].patient,c.eligible[1].patient],start=Date.parse('2026-09-20T08:00:00Z'),a=V.scheduleCall(s,c,priority,10,60,start,true,()=>0.5);
assert.equal(a[0].patient,priority[0]);assert.equal(a[1].patient,priority[1]);assert.equal(a[10].batch,2);assert.equal(V.tickCalls(s,start-1),0);assert.equal(V.tickCalls(s,start),10);assert.equal(V.tickCalls(s,start+3600000),10);assert.equal(a[20].status,'queued');
assert.throws(()=>C.reserve(s,c.id,a[20].token,a[20].areas,c.operators[0],c.days[0].day,c.days[0].start,'user'),/ارسال/);
console.log('PASS invitation priority, random batches, scheduling and queued token rejection');
let month=C.dateFa(C.DAY).slice(0,7),cfg=C.financeCosts(s,month),staff='d2',svc=s.services.find(x=>x.id==='s4'),p=s.patients[0],apt=C.book(s,{patient:p.id,staff,service:svc.id,day:C.addDay(C.DAY,-2),start:900,end:960,price:1000000,deposit:1000000},'admin','مدیر');
apt.status='arrived';C.finishSession(s,apt.id,'present','done',(s.templates[svc.id]||[]).map(t=>({item:t.item,qty:t.qty,waste:0,reason:''})),'','مدیر','admin');
cfg.salaries.find(x=>x.staff===staff).byService[svc.id]=20;
let pay=V.staffPay(s,month,staff);assert.equal(pay.commission,200000);let liability=V.finalizeSalary(s,month,staff,C.addDay(C.DAY,4),'بانکی');assert.equal(liability.amount,pay.amount);assert.throws(()=>V.finalizeSalary(s,month,staff,C.DAY,'بانکی'));assert.equal(C.financeMonth(s,month).commission,200000);
console.log('PASS per-service commission, actual session cost, salary payable and duplicate prevention');
let camp={id:'test',title:'تست',group:'active',mode:'repeat',channel:'sms',start:C.DAY,end:C.addDay(C.DAY,30),time:600,interval:7,limit:10,once:true,consent:true,state:'running',logs:[]};let audience=V.audience(s,camp);assert(audience.length>=20);assert.equal(V.runCampaign(s,camp,C.DAY,599),0);assert.equal(V.runCampaign(s,camp,C.DAY,600),10);assert.equal(V.runCampaign(s,camp,C.DAY,700),0);assert.equal(V.runCampaign(s,camp,C.addDay(C.DAY,1)),10);assert.equal(new Set(camp.logs.map(x=>x.patient)).size,20);assert(camp.logs.every(l=>!l.text.includes('{نام}')));
console.log('PASS campaign group, fixed templates, time and daily limit, deduplication');
function render(page){const nodes=new Map();function node(k){if(!nodes.has(k))nodes.set(k,{innerHTML:'',value:'',classList:{add(){},remove(){}},querySelector:x=>node(k+' '+x),querySelectorAll:()=>[],addEventListener(){},focus(){},style:{},dataset:{}});return nodes.get(k)}const root=node('root');const ctx={window:{Clinic:C,ClinicV7:V,addEventListener(){}},document:{body:{dataset:{cxRole:'admin',cxPage:page}},readyState:'loading',querySelector:x=>node(x),querySelectorAll:()=>[],addEventListener(){}},console,URLSearchParams,URL,location:{search:'',href:'http://localhost:8000/admin/'+page+'.html'},setTimeout,clearTimeout,root,Math,Date};vm.runInNewContext(fs.readFileSync(require.resolve('../assets/js/doctor-data.js'),'utf8'),ctx);let code=fs.readFileSync(require.resolve('../assets/js/clinic-expansion.js'),'utf8').replace("if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();","root=globalThis.root;render();");C.write(s);vm.runInNewContext(code,ctx);return root.innerHTML}
for(const [p,n] of [['campaigns','کمپین‌های من'],['services','تعریف خدمت جدید'],['suppliers','تأمین‌کنندگان'],['expenses','حقوق و سهم کارکنان'],['payables','حساب‌های پرداختنی'],['receivables','حساب‌های دریافتنی'],['calls','صف ارسال'],['disruptions','پیگیری']]){assert(render(p).includes(n),p);assert(fs.readFileSync(require.resolve('../admin/'+p+'.html'),'utf8').includes('clinic-fields-v7.js'))}
assert.equal(C.fromFa('۱۴۰۳/۱۲/۳۰'),'2025-03-20');assert.equal(C.fromFa('۱۴۰۴/۱۲/۳۰'),null);assert.equal(C.num('۳٬۰۰۰٬۰۰۰'),3000000);
console.log('PASS shared date/numeric parsing and eight V7 page render smoke checks');
