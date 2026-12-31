// Initial-render smoke checks in a minimal DOM stub. This is not a browser visual test.
const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), C=require('../assets/js/clinic-engine');
function run(role,page,query=''){
 const nodes=new Map();
 function node(key){if(!nodes.has(key))nodes.set(key,{innerHTML:'',value:'',classList:{add(){},remove(){}},querySelector:s=>node(key+' '+s),querySelectorAll:()=>[],addEventListener(){},focus(){},style:{},dataset:{}});return nodes.get(key)}
 const root=node('root'),doc={body:{dataset:{cxRole:role,cxPage:page}},readyState:'loading',querySelector:s=>node(s),querySelectorAll:()=>[],addEventListener(){}};
 const ctx={window:{Clinic:C,addEventListener(){}},document:doc,console,URLSearchParams,URL,location:{search:query,href:'http://localhost:8000/'+role+'/'+page+'.html'},setTimeout,clearTimeout,root,Math,Date};
 vm.runInNewContext(fs.readFileSync(require.resolve('../assets/js/doctor-data.js'),'utf8'),ctx);
 let code=fs.readFileSync(require.resolve('../assets/js/clinic-expansion.js'),'utf8');
 // Expose only during test in memory.
 code=code.replace("if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();","root=globalThis.root;render();if(page==='appointments'&&role!=='doctor')renderCalendar(root);");
 vm.runInNewContext(code,ctx);
 return root.innerHTML;
}
for(const [role,page,needle] of [['admin','inventory','موجودی و گردش کالا'],['admin','costs','گزارش مصرف'],['reception','attendance','حضور و غیاب'],['admin','disruptions','اطلاع‌رسانی'],['admin','calls','فراخوان نوبت‌دهی'],['public','public-booking','زمان‌های آزاد'],['public','laser-booking','لینک دعوت معتبر']]){
 const out=run(role,page);assert(out.includes(needle),page);console.log('PASS initial renderer',page,out.length);
}
for(const role of ['admin','doctor','reception']){assert(run(role,'appointments').includes('ثبت نوبت شناور'));console.log('PASS calendar renderer',role)}
for(const [page,needles] of [['dashboard',['برنامه من','نیازمند اقدام','وضعیت جلسه','حضور','مینا رضایی']],['appointments',['dr-calendar-split','تقویم زمانی','زمان آزاد','نوبت‌های','ثبت نوبت شناور']],['customers',['مراجعین من','نازنین عباسی','پیشرفت درمان','نام یا شماره موبایل']],['cycles',['dr-cycle-layout','جلسه ۱','۳ از ۶','اطلاعات مالی','افزودن جلسه']],['followups',['پیگیری‌های مالی بیماران من','علیرضا حسینی','فقط مشاهده','نتیجه']]]){
const out=run('doctor',page);for(const n of needles)assert(out.includes(n),page+': '+n);assert(!out.includes('تقویم دقیقه‌ای من'),page);console.log('PASS doctor V2',page,out.length);
}
let s=C.read();s.calls[0].eligible[0].status='invited';C.write(s);let q='?call=call1&token='+s.calls[0].eligible[0].token;
assert(run('public','laser-booking',q).includes('انتخاب نواحی'));console.log('PASS patient invitation renderer');
for(const [role,page,needles] of [['reception','desk',['میز کار امروز','کارهای امروز','یادآوری‌ها','بررسی و اقدام','تغییر زمان','بازه‌های آزاد امروز','ارسال نمونه']],['reception','customers',['مشتریان','جستجوی نام، موبایل یا خدمت','گروه‌های مخاطب','ثبت مشتری','خروجی CSV','نازنین عباسی','rx-customer-table']],['admin','customers',['مشتریان','ثبت مشتری','rx-customer-table']]]){
const out=run(role,page);for(const n of needles)assert(out.includes(n),role+'/'+page+': '+n);console.log('PASS redesigned',role,page,out.length);
}
