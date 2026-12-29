const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), C=require('../assets/js/clinic-engine');
function setup(role,page,query=''){
 const nodes=new Map();
 function node(key){if(!nodes.has(key))nodes.set(key,{innerHTML:'',value:'',classList:{add(){},remove(){}},querySelector:s=>node(key+' '+s),querySelectorAll:()=>[],addEventListener(){},focus(){},style:{},dataset:{}});return nodes.get(key)}
 const root=node('root'),doc={body:{dataset:{cxRole:role,cxPage:page}},readyState:'loading',querySelector:s=>node(s),querySelectorAll:()=>[],addEventListener(){}};
 const ctx={window:{Clinic:C,addEventListener(){}},document:doc,console,URLSearchParams,URL,location:{search:query,href:'http://localhost:8000/'+role+'/'+page+'.html'+query},setTimeout,clearTimeout,root,Math,Date,confirm:()=>true};
 vm.runInNewContext(fs.readFileSync(require.resolve('../assets/js/doctor-data.js'),'utf8'),ctx);
 let code=fs.readFileSync(require.resolve('../assets/js/clinic-expansion.js'),'utf8');
 code=code.replace("if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();","root=globalThis.root;globalThis.test={laserContext,laserView,renderPublicLaser,v6ProfileSummary,v6ProfileHistory,v6ProfileMoney,v6ProfileInjection,v6ProfileCycleList};");
 vm.runInNewContext(code,ctx);return {ui:ctx.test,root,node};
}
let s=C.initial();C.write(s);let c=s.calls[0], e=c.eligible.find(x=>x.paid&&x.areas.length),before=C.read().appointments.length;
let {ui,root}=setup('public','laser-booking','?preview=1');
ui.renderPublicLaser();assert(root.innerHTML.includes('پیش‌نمایش آزمایشی'));assert(root.innerHTML.includes('انتخاب نواحی'));
const ctx=ui.laserContext(s,c,e,true);ctx.areas=[e.areas[0]];ctx.slot=C.callSlots(s,c,e,ctx.areas,ctx.staff,ctx.day)[0].start;
ui.laserView(root,ctx);assert(root.innerHTML.includes('آزمایش ثبت نوبت'));root.querySelector('[data-laser-confirm]').onclick();assert(root.innerHTML.includes('پیش‌نمایش ثبت موفق'));assert.equal(C.read().appointments.length,before);assert.equal(C.read().calls[0].eligible.find(x=>x.patient===e.patient).status,'ready');
console.log('PASS preview before sending, successful simulation, no mutation');
let bad=setup('public','laser-booking','?call='+c.id+'&token=wrong');bad.ui.renderPublicLaser();assert(bad.root.innerHTML.includes('لینک دعوت معتبر یا فعال نیست'));assert(bad.root.innerHTML.includes('?preview=1'));
s=C.read();c=s.calls[0];e=c.eligible.find(x=>x.patient===e.patient);e.status='invited';C.write(s);
let real=setup('public','laser-booking','?call='+c.id+'&token='+e.token);real.ui.renderPublicLaser();assert(real.root.innerHTML.includes('تأیید و ادامه'));
let actual=real.ui.laserContext(s,c,e,false);actual.areas=[e.areas[0]];actual.slot=C.callSlots(s,c,e,actual.areas,actual.staff,actual.day)[0].start;real.ui.laserView(real.root,actual);real.root.querySelector('[data-laser-confirm]').onclick();assert(real.root.innerHTML.includes('نوبت شما ثبت شده است'));let saved=C.read();assert.equal(saved.appointments.length,before+1);assert.equal(saved.calls[0].eligible.find(x=>x.patient===e.patient).status,'booked');real.root.querySelector('[data-laser-cancel]').onclick();assert.equal(C.read().appointments.find(a=>a.callId===c.id&&a.patient===e.patient).status,'cancelled');console.log('PASS real invitation, booking, confirmation and cancellation');
for (const role of ['doctor','admin','reception']){
 let mod=setup(role,'customer','?patient=p1').ui;
 let summary=mod.v6ProfileSummary(s,'p1');assert(summary.includes('دوره‌های درمان'));assert(summary.includes('مشخصات مراجع'));assert(!summary.includes('09197778899'));assert(summary.includes('09121112233'));
 assert(mod.v6ProfileMoney(s,'p1').includes('فاکتورها و پرداخت‌ها'));assert(mod.v6ProfileHistory(s,'p1').includes('سوابق درمان'));assert(mod.v6ProfileInjection(s,'p1').includes('نقشه تزریق'));assert.equal(mod.v6ProfileCycleList(s,'p4').filter(x=>x.serviceName==='فیشیال تخصصی').length,1);
 let html=fs.readFileSync(require.resolve('../'+role+'/customer.html'),'utf8');for(const code of ['cf1','cf5','cf4','cf2','cf3'])assert(html.includes('data-tab="'+code+'"'));assert(html.includes('clinic-v6.css'));
}
console.log('PASS shared five-tab patient layout and isolated patient-specific information');
