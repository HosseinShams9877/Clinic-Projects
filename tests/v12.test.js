const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),C=require('../assets/js/clinic-engine'),V=require('../assets/js/clinic-domain-v7');
let s=C.initial();V.init(s);C.courseDefaults(s);C.seedCourseExamples(s);
const template=s.services.find(x=>x.id==='laser');
assert.deepEqual(C.coursePlan(template).map(r=>r.gap),[0,14,21,28,28,35]);
const c=C.courseRows(s).find(x=>x.service==='v10-demo-filler');assert(c);
const r=C.courseNext(s,c);assert.equal(r.kind,'checkup');
s.v10Clock=C.addDay(r.due,-r.reminder);C.tickCourseReminders(s,s.v10Clock);C.write(s);
// DOM double parses rendered buttons and invokes actual handlers from the shared controller.
let markup='',buttons=[];
const decode=x=>x.replaceAll('&amp;','&').replaceAll('&quot;','"');
const root={set innerHTML(v){markup=v;buttons=[...v.matchAll(/<button\b([^>]*)>/g)].map(m=>{let attrs={};for(const a of m[1].matchAll(/([\w-]+)(?:="([^"]*)")?/g))attrs[a[1]]=decode(a[2]??'');
let ds={};for(const [k,v] of Object.entries(attrs))if(k.startsWith('data-'))ds[k.slice(5).replace(/-([a-z0-9])/g,(_,x)=>x.toUpperCase())]=v;
return {attrs,dataset:ds,disabled:Object.hasOwn(attrs,'disabled'),onclick:null}})},get innerHTML(){return markup},querySelectorAll(sel){const m=sel.match(/^\[([\w-]+)\]$/);return m?buttons.filter(b=>Object.hasOwn(b.attrs,m[1])):[]},querySelector(sel){return this.querySelectorAll(sel)[0]||null}};
const src=fs.readFileSync(require.resolve('../assets/js/clinic-expansion.js'),'utf8');
const ctx={window:{Clinic:C,ClinicV7:V,addEventListener(){}},document:{body:{dataset:{cxRole:'public',cxPage:'laser-booking'}},readyState:'loading',querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){}},location:{search:'?course='+r.token,href:'http://localhost/account/laser-booking.html?course='+r.token},URL,URLSearchParams,console,setTimeout,clearTimeout,root};
vm.runInNewContext(src.replace("if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();","root=globalThis.root;globalThis.preview=v10CoursePreview;v10PublicCourse("+JSON.stringify(r.token)+");"),ctx);
const find=(key)=>root.querySelector('['+key+']');
const invoke=()=>vm.runInNewContext(src.replace("if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();","root=globalThis.root;globalThis.preview=v10CoursePreview;v10PublicCourse("+JSON.stringify(r.token)+");"),ctx);
ctx.location.search='?course='+r.token+'&preview=1';invoke();
assert(markup.includes('هیچ نوبت واقعی ایجاد نمی‌شود'));
let previewDay=r.days.find(d=>C.courseSlots(s,c,r,d).length);
buttons.find(b=>b.dataset.v10Day===previewDay).onclick();find('data-v12-next').onclick();find('data-v10-time').onclick();find('data-v12-next').onclick();find('data-v10-confirm').onclick();
assert(markup.includes('هیچ نوبت واقعی ایجاد نشده است'));assert(!C.courseInvite(C.read(),r.token).r.appointment); 
ctx.location.search='?course='+r.token;invoke();

assert(markup.includes('روز مراجعه را انتخاب کنید'));assert(find('data-v12-next').disabled);assert.equal(find('data-v10-time'),null);
let day=r.days.find(d=>d>=s.v10Clock&&C.courseSlots(s,c,r,d).length);assert(day);
let dayButton=buttons.find(b=>b.dataset.v10Day===day);assert(dayButton);dayButton.onclick();assert(!find('data-v12-next').disabled);find('data-v12-next').onclick();
assert(markup.includes('ساعت مراجعه را انتخاب کنید'));assert(find('data-v12-next').disabled);let time=find('data-v10-time');assert(time);time.onclick();find('data-v12-next').onclick();
assert(markup.includes('اطلاعات نوبت را بررسی کنید'));find('data-v12-back').onclick();assert(markup.includes('ساعت مراجعه را انتخاب کنید'));assert(!find('data-v12-next').disabled);find('data-v12-next').onclick();find('data-v10-confirm').onclick();
assert(markup.includes('نوبت شما ثبت شد'));const actual=C.courseInvite(C.read(),r.token).r.appointment;assert(actual);assert.equal(actual.courseKind,'checkup');assert.equal(actual.resource,'');assert.equal(actual.day,day);
assert.throws(()=>C.tx(st=>C.reserveCourse(st,r.token,day,actual.start,s.v10Clock)),/فعال/);
// New course preview reflects invoice-specific fee and deposit, not full-course debt.
const p=ctx.preview(C.read(),{patient:'new-one',service:'laser',staff:'d2',day:C.DAY,start:600,end:645,price:1500000,deposit:200000});
assert(p.includes(C.fa(7500000)));assert(p.includes(C.fa(1300000)));assert(p.includes('موعد پیشنهادی'));
assert(src.includes('data-v12-options'));assert(src.includes('data-v12-select'));assert(src.includes('v12-reminder-status'));assert(src.includes('تنظیم رزرو جلسه'));
console.log('PASS V12 six-session demo, public wizard day/time/confirm/back, real reservation, duplicate prevention, fee/deposit preview');
