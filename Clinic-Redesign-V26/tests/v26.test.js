const fs=require('fs'),path=require('path'),assert=require('assert'),root=path.resolve(__dirname,'..');
function segment(s,tag){return s.match(new RegExp('<'+tag+'\\b[\\s\\S]*?</'+tag+'>'))[0].replace(/class="([^"]*)"/g,(_,c)=>'class="'+c.split(/\s+/).filter(x=>!['active','open'].includes(x)).join(' ')+'"')}
for(const role of ['admin','reception']){
 const a=fs.readFileSync(path.join(root,role,'customers.html'),'utf8'),b=fs.readFileSync(path.join(root,role,'cms.html'),'utf8');
 for(const tag of ['aside','header']) assert.strictEqual(segment(a,tag),segment(b,tag),role+' '+tag);
 assert(b.includes('class="nav-group cms-nav-group open"'));
}
const sheet=fs.readFileSync(path.join(root,'assets/css/clinic-cms-v25.css'),'utf8'),oldSheet=fs.readFileSync(path.join(root,'assets/css/clinic-cms.css'),'utf8'),ui=fs.readFileSync(path.join(root,'assets/js/clinic-cms-ui.js'),'utf8');
assert(!/\.sidebar|\.topbar|\.cms-other-nav|--sidebar-w|--topbar-h/.test(sheet));
assert(!/\.cms-nav-group/.test(oldSheet));
assert(!/navEl\.append|cms-other-nav|querySelector\('\.bullet'\)\?\.remove/.test(ui));
assert(ui.includes("el.setAttribute('aria-current','page')"));
console.log('PASS V26: exact same admin/reception menu & header DOM, no CMS shell overrides or reordering; active submenu preserved');
