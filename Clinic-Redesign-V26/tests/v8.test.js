const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const C=require('../assets/js/clinic-engine'),V=require('../assets/js/clinic-domain-v7');
let s=C.initial(),q=V.init(s);
const source=fs.readFileSync(require.resolve('../assets/js/clinic-expansion.js'),'utf8'),doctor=fs.readFileSync(require.resolve('../assets/js/doctor-data.js'),'utf8');
function render(page,role='admin',custom='render();'){
 let nodes=new Map();function node(k){if(!nodes.has(k))nodes.set(k,{innerHTML:'',value:'',classList:{add(){},remove(){}},querySelector:x=>node(k+' '+x),querySelectorAll:()=>[],addEventListener(){},focus(){},style:{},dataset:{}});return nodes.get(k)}
 const root=node('root');const ctx={window:{Clinic:C,ClinicV7:V,addEventListener(){}},document:{body:{dataset:{cxRole:role,cxPage:page}},readyState:'loading',querySelector:x=>node(x),querySelectorAll:()=>[],addEventListener(){}},console,URLSearchParams,URL,location:{search:'',href:'http://localhost/'+role+'/'+page+'.html'},setTimeout,clearTimeout,root,Math,Date};
 vm.runInNewContext(doctor,ctx);C.write(s);
 vm.runInNewContext(source.replace("if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();","root=globalThis.root;"+custom),ctx);return root.innerHTML
}
let call=s.calls[0];
assert(render('calls').includes('ارسال‌های آتی'));
assert(render('calls','reception').includes('مشاهده جزئیات'));
assert(render('calls','admin',"selectedCall='call1';renderCalls();").includes('فهرست مراجعان'));
assert(render('calls','admin',"selectedCall='call1';v7CallTab='capacity';renderCalls();").includes('روزهای اجرا'));
assert(render('calls','admin',"v8CallQuery='نام-غیرموجود';v8CallIndex(C.read());").includes('موردی برای نمایش وجود ندارد'));
let send=V.scheduleCall(s,call,[call.eligible[2].patient],10,60,Date.parse('2026-09-20T08:00:00Z'),false);
assert(send.length>10);assert.equal(send[0].patient,call.eligible[2].patient);assert(render('calls','admin',"selectedCall='call1';v7CallTab='queue';renderCalls();").includes('گروه‌های ارسال'));
let added={...call.eligible[0],patient:'new_test',token:'new-token',status:'ready'};call.eligible.push(added);const next=V.scheduleCall(s,call,[],10,60,Date.parse('2026-09-21T08:00:00Z'),false);assert.equal(next.length,1);assert(next[0].batch>send.at(-1).batch);assert(next[0].queueOrder>send.at(-1).queueOrder);
console.log('PASS call index, detail, search, shared reception, capacity, queue summary, incremental batch uniqueness');
for(let [page,needle,code] of [['campaigns','نرخ تبدیل'],['services','دسته‌بندی‌ها'],['suppliers','تأمین‌کنندگان'],['suppliers','واحد مصرف',"v7Tab='materials';v7Render()"],['expenses','جمع قابل پرداخت'],['expenses','طرف حساب',"v7Tab='general';v7Render()"],['expenses','مصرف واقعی مواد',"v7Tab='materials';v7Render()"],['receivables','جمع مانده این فهرست'],['payables','معوق'],['disruptions','مخاطبان در انتظار'],['inventory','ثبت ورود کالا'],['attendance','حضور'],['costs','صورت سود و زیان']])assert(render(page,'admin',code||'render();').includes(needle),page+' '+needle);
console.log('PASS redesigned module renders and live aggregate labels');
// Real financial computation from completed sessions, then compare rendered summary values.
let svc=s.services.find(x=>x.id==='s4'),a=C.book(s,{patient:s.patients[0].id,staff:'d2',service:svc.id,day:C.addDay(C.DAY,-2),start:900,end:960,price:2000000,deposit:1000000},'admin','تست');
a.status='arrived';C.finishSession(s,a.id,'present','done',(s.templates[svc.id]||[]).map(t=>({item:t.item,qty:t.qty,waste:0,reason:''})),'','مدیر','admin');
let month=C.dateFa(a.day).slice(0,7),m=C.financeMonth(s,month);
assert.equal(m.revenue,2000000);assert.equal(m.profit,m.revenue-m.material-m.commission-m.fixed);let html=render('costs','admin',"costMonth='"+month+"';renderCost();");assert(html.includes(C.fa(m.revenue)+' تومان'));assert(html.includes('روند درآمد و سود خالص'));assert(html.includes('سودآوری به تفکیک گروه خدمت'));assert(html.includes('بدون داده'));
assert(!render('costs','doctor').includes('صورت سود و زیان'));
console.log('PASS real P&L values and report access; missing historical months not fabricated');
// Every page that used V7 uses the visual system, local assets exist, route targets preserved.
let count=0;function check(dir){for(let entry of fs.readdirSync(dir,{withFileTypes:true})){let p=path.join(dir,entry.name);if(entry.isDirectory())check(p);else if(entry.name.endsWith('.html')){let html=fs.readFileSync(p,'utf8');if(html.includes('clinic-v7.css')){assert(html.includes('clinic-v8.css'),p);count++;}for(let match of html.matchAll(/(?:src|href)="([^"#?]+)(?:\?[^"]*)?"/g)){let url=match[1];if(/^(https?:|mailto:|tel:|data:|javascript:|\/)/.test(url))continue;if(/\.(css|js|html|woff2|png|jpg|webp|svg)$/.test(url))assert(fs.existsSync(path.resolve(path.dirname(p),url)),p+' '+url)}}}}
check(path.resolve(__dirname,'..'));assert(count>=45);console.log('PASS shared stylesheet and local assets across '+count+' pages');
