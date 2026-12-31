const assert=require('assert'),vm=require('vm'),fs=require('fs'),path=require('path');
const base=path.resolve(__dirname,'..'),domain=fs.readFileSync(path.join(base,'assets/js/clinic-cms.js'),'utf8'),ui=fs.readFileSync(path.join(base,'assets/js/clinic-cms-ui.js'),'utf8');
function screen(role,query) {
 const root={innerHTML:'',dataset:{},querySelectorAll(){return[]}},events={},db={};
 const ctx={console,URLSearchParams,Intl,Date,Math,localStorage:{getItem:k=>db[k]||null,setItem:(k,v)=>db[k]=v},location:{search:query,href:''},document:{createElement:()=>({innerHTML:'',content:{querySelectorAll:()=>[]}}),body:{dataset:{cxRole:role}},querySelector:s=>s==='#cms-root'?root:null,addEventListener:(t,f)=>{events[t]=f}},addEventListener(){},setTimeout(){},clearTimeout(){}};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(domain,ctx);vm.runInContext(ui,ctx);return {html:root.innerHTML,layout:root.dataset.layout,root,events};
}
for(let role of ['admin','reception']){
 let dash=screen(role,'?view=dashboard');assert.equal(dash.layout,'dashboard');assert.equal((dash.html.match(/class="cms-stat"/g)||[]).length,3);assert(dash.html.includes('cmsPreview=1'));assert(dash.html.includes('آخرین محتواها'));assert(dash.html.includes('کتابخانه رسانه'));assert(dash.html.includes('<svg class="cms-ico"'));
 let page=screen(role,'?view=pages&id=home');assert.equal(page.layout,'builder');for(let cls of ['cms-blocks','cms-canvas','cms-inspector','cms-meta-details'])assert(page.html.includes(cls),cls);for(let key of ['data-act="showBlockPicker"','data-act="pickImage:b.image"','data-field="b.visible"','data-act="removeBlock"'])assert(page.html.includes(key),key);
 let art=screen(role,'?view=articles&id=a0');assert.equal(art.layout,'article');for(let cls of ['cms-article-main','cms-article-side','cms-rich-wrap','cms-word-count','cms-seo-title','cms-summary-counter'])assert(art.html.includes(cls),cls);assert(art.html.includes('data-act="pickImage:image"'));assert(art.html.includes('data-act="save:draft"'));assert(art.html.includes(role==='admin'?'data-act="save:publish"':'data-act="save:review"'));if(role==='reception')assert(!art.html.includes('data-act="save:schedule"'));
 for(let q of ['?view=pages','?view=articles','?view=portfolio','?view=services','?view=doctors','?view=media','?view=feedback','?view=settings']){let page=screen(role,q);assert(page.html.length>50,q)}
 const shell=fs.readFileSync(path.join(base,role,'cms.html'),'utf8');assert(/clinic-cms-v25\.css\?v=2[56]/.test(shell));assert(/clinic-cms-ui\.js\?v=2[56]/.test(shell));assert(shell.includes('data-cx-page="cms"'));
}
assert(fs.readFileSync(path.join(base,'index.html'),'utf8').includes('cms-embedded-site'));console.log('PASS V25: both roles, all 9 CMS screens, three KPI layout, page builder, media controls, article editor and secretary publish restriction; compact public preview route');
