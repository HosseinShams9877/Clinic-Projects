const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), C=require('../assets/js/clinic-engine');
function setup(role,page,init=false){
 const nodes=new Map();
 function node(key){if(!nodes.has(key))nodes.set(key,{innerHTML:'',value:'',classList:{add(){},remove(){}},querySelector:s=>node(key+' '+s),querySelectorAll:()=>[],addEventListener(){},focus(){},style:{},dataset:{}});return nodes.get(key)}
 const root=node('root'),doc={body:{dataset:{cxRole:role,cxPage:page}},readyState:'loading',querySelector:s=>node(s),querySelectorAll:()=>[],addEventListener(){}};
 const ctx={window:{Clinic:C,addEventListener(){}},document:doc,console,URLSearchParams,URL,location:{search:'',href:'http://localhost:8000/'+role+'/'+page+'.html'},setTimeout,clearTimeout,root,Math,Date};
 vm.runInNewContext(fs.readFileSync(require.resolve('../assets/js/doctor-data.js'),'utf8'),ctx);
 let code=fs.readFileSync(require.resolve('../assets/js/clinic-expansion.js'),'utf8');
 code=code.replace("if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();",(init?'v5Init();':'')+"root=globalThis.root;render();");
 vm.runInNewContext(code,ctx);return root.innerHTML;
}
const costs=setup('admin','costs',true);let s=C.read(),month=C.dateFa(C.DAY).slice(0,7);
assert(s.v5Initialized);assert(s.sessions.length>=10);assert(s.attendance.length>=70);assert(costs.includes('سودآوری به تفکیک نوبت'));
const fin=C.financeMonth(s,month);assert(fin.actual.length>0);assert.equal(fin.profit,fin.revenue-fin.material-fin.commission-fin.fixed);
const a=s.appointments.find(a=>a.status==='booked'),e=C.financeEstimate(s,a);assert.equal(e.profit,e.revenue-e.material-e.commission-e.share);
const cfg=C.financeCosts(s,month);s.v5Finance={[month]:cfg};cfg.expenses[0].amount+=1000000;assert.equal(C.financeMonth(s,month).profit,fin.profit-1000000);
console.log('PASS finance seeds, cost allocation, editable monthly expenses, no double deduction');
assert.equal(setup('doctor','costs'),'');assert.equal(setup('reception','costs'),'');
for(const role of ['admin','reception','doctor']){const ui=setup(role,'cycles');assert(ui.includes('dr-cycle-layout'));assert(ui.includes('دوره جدید'));assert(ui.includes('نازنین عباسی'));if(role!=='doctor')assert(ui.includes('ستاره حیدری'));}
console.log('PASS shared cycle rendering and restored legacy admin cycles, role-specific finance');
let newPatient={id:'v5-laser-test',name:'آزمایشی',phone:'09120000000'};s.patients.push(newPatient);
let laser=C.book(s,{patient:newPatient.id,service:'laser',staff:'o1',day:C.addDay(C.DAY,5),start:540,end:585,resource:'laser1',price:1200000,deposit:0},'admin','test');
C.finishSession(s,laser.id,'present','done',[{item:'i8',qty:20,waste:0},{item:'i4',qty:1,waste:0}],'','test','admin');
assert(s.laserPackages[newPatient.id]);assert.equal(s.laserPackages[newPatient.id].due,C.addDay(laser.day,28));
let c={deadline:C.addDay(laser.day,30)};assert(C.laserAudience(s,c).some(x=>x.patient===newPatient.id&&!x.paid));
console.log('PASS ordinary laser completion creates next-cycle audience, unpaid blocked until reviewed');
