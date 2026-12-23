/**
 * The practice site: one page per thing real sites do that recorders get wrong. Ids and tokens change on every
 * load, lists arrive late, things move and cover each other. Each page writes what happened to it in #out, so a
 * replay is right only when it leaves the same words there as the recording did.
 */
import { createServer } from 'node:http';

/** Shared by every page: `say` appends to #out, `$` finds by id, `rnd` is a per-load token, without vowels: an id that spelled "otp" made its field a secret one. */
const HEAD = `<!doctype html><meta charset=utf-8><style>body{font:16px system-ui;margin:20px}button,input,select,textarea{font:inherit;padding:6px;margin:4px}
#out{display:block;min-height:24px;color:#064}[role=option],[role=menuitem]{padding:6px;cursor:pointer}</style>
<script>const $=id=>document.getElementById(id);const rnd=()=>Math.random().toString(36).slice(2,9).replace(/[aeiou]/g,'x');
const say=t=>{$('out').textContent+=($('out').textContent?' | ':'')+t}</script>`;
const page = (title, body) => `${HEAD}<title>${title}</title><output id=out></output>${body}`;

/** Google's search box: a random id, a combobox whose options are rebuilt on every key and picked on mousedown. */
const SEARCH = `<form id=f action=/results><textarea name=q role=combobox aria-label=Search aria-expanded=false rows=1 autocomplete=off></textarea>
<input type=hidden name=sei id=sei><div id=box></div><input type=submit value="Practice Search"></form>
<script>const q=document.querySelector('textarea');q.id=rnd();$('sei').value=rnd()+rnd()+rnd()+rnd();
q.oninput=()=>{const v=q.value;setTimeout(()=>{if(q.value!==v)return;q.setAttribute('aria-expanded',!!v);
$('box').innerHTML=v?'<ul role=listbox>'+['',' download',' github'].map(s=>'<li role=presentation><div role=option id='+rnd()+' aria-label="'+v+s+'"><span>'+v+'<b>'+s+'</b></span></div></li>').join('')+'</ul>':'';
document.querySelectorAll('[role=option]').forEach(o=>o.onmousedown=e=>{e.preventDefault();q.value=o.getAttribute('aria-label');$('f').submit()})},120)};
q.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('f').submit()}}</script>`;

/** Every page, by path. A function gets the request's URL. */
const PAGES = {
  '/search': page('Practice Search', SEARCH),
  '/results': (url) =>
    page(
      url.searchParams.get('q') + ' - Practice Search',
      `<div id=r></div><script>const q=new URLSearchParams(location.search).get('q');say('results for '+q);
setTimeout(()=>{$('r').innerHTML=[1,2,3].map(i=>'<div class='+rnd()+'><a href="/article?n='+i+'&ved='+rnd()+rnd()+rnd()+'"><h3>'+q+' result '+i+'</h3><cite>site'+i+'.example</cite></a></div>').join('')},500)</script>`,
    ),
  '/article': (url) =>
    page('Article', `<h1>Article</h1><script>say('article ${Number(url.searchParams.get('n'))}')</script>`),
  '/slow-suggest': page(
    'Find',
    `<form action=/results><input name=q autocomplete=off><ul id=l></ul></form><script>const q=document.querySelector('input');let i=-1,timer,items=[];
const draw=()=>{$('l').innerHTML=items.map((s,n)=>'<li'+(n===i?' class=on':'')+'>'+s).join('')};
q.oninput=()=>{items=[];i=-1;draw();clearTimeout(timer);timer=setTimeout(()=>{items=['one','two','three'].map(s=>q.value+' '+s);draw()},1500)};
q.onkeydown=e=>{const by={ArrowDown:1,ArrowUp:-1}[e.key];if(by&&items.length){i=Math.max(0,Math.min(i+by,2));draw();e.preventDefault()}if(e.key==='Enter'&&i>=0)q.value=items[i]}</script>`,
  ),
  '/quiz': page(
    'Quiz',
    `<div id=box></div><script>const got=[];const ask=()=>{if(got.length===3)return $('box').remove(),say(got.join(' '));
$('box').innerHTML='<p>Question '+(got.length+1)+'</p><input name=answer aria-label=Answer maxlength=3>';const i=document.querySelector('input');i.focus();
i.oninput=()=>{if(i.value.length===3){got.push(i.value);ask()}}};ask()</script>`,
  ),
  '/plain-suggest': page(
    'Find',
    `<form action=/results><input name=q autocomplete=off><ul id=l></ul></form><script>const q=document.querySelector('input');let i=-1;
const draw=()=>{$('l').innerHTML=q.value?['one','two'].map((s,n)=>'<li style="background:'+(n===i?'#cde':'none')+'">'+q.value+' '+s).join(''):''};q.oninput=()=>{i=-1;draw()};
q.onkeydown=e=>{if(e.key==='ArrowDown'){i=Math.min(i+1,1);draw();e.preventDefault()}if(e.key==='Enter'&&i>=0)q.value+=' '+['one','two'][i]}</script>`,
  ),
  '/counter': page(
    'Cart',
    `<button id=add>Add one</button><output id=n>0</output><script>$('add').onclick=()=>{$('n').textContent++;say('count '+$('n').textContent);$('add').style.marginLeft=$('n').textContent*60+'px'}</script>`,
  ),
  '/captcha-form': page(
    'Contact us',
    `<h1>Contact us</h1><p>We use a CAPTCHA to check you are not a robot. Unusual traffic is blocked.</p><label>Message <input id=m></label>
<iframe title="reCAPTCHA" src="/recaptcha/api2/anchor" width=304 height=78></iframe><button id=ok>Send</button><script>$('ok').onclick=()=>say('sent '+$('m').value)</script>`,
  ),
  '/sorry': page(
    'Just a moment...',
    `<h1>Our systems have detected unusual traffic</h1><p>Solve this to go on.</p>
<iframe title="reCAPTCHA" src="/recaptcha/api2/anchor" width=304 height=78></iframe><button id=solve>I am not a robot</button>
<script>$('solve').onclick=()=>{document.cookie='human=1;path=/';location.href=new URLSearchParams(location.search).get('continue')}</script>`,
  ),
  '/recaptcha/api2/anchor': '<!doctype html><body style="background:#eee">reCAPTCHA</body>',
  '/late-overlay': page(
    'Overlay',
    `<button id=go>Load report</button><div id=c></div><script>$('go').onclick=()=>{
$('c').innerHTML='<button id=open>Open report</button><div id=cover style="position:fixed;inset:0;background:#0006"></div>';
setTimeout(()=>$('cover').remove(),1500);$('open').onclick=()=>say('opened')}</script>`,
  ),
  '/moving': page(
    'Moving',
    `<button id=go>Show offer</button><div id=c></div><script>$('go').onclick=()=>{
$('c').innerHTML='<div id=s style="transition:margin-top 1.6s linear;margin-top:0"><button id=take>Take offer</button></div>';
requestAnimationFrame(()=>requestAnimationFrame(()=>$('s').style.marginTop='220px'));$('take').onclick=()=>say('taken')}</script>`,
  ),
  '/late-enable': page(
    'Late enable',
    `<input id=mail placeholder=Email><button id=join disabled>Join</button><script>
$('mail').oninput=()=>{$('join').disabled=true;clearTimeout(window.t);window.t=setTimeout(()=>$('join').disabled=!$('mail').value.includes('@'),1200)};
$('join').onclick=()=>say('joined '+$('mail').value)</script>`,
  ),
  '/rerender': page(
    'Rerender',
    `<div id=app></div><script>let n=0,name='';const draw=()=>{const f=document.activeElement?.name;
$('app').innerHTML='<label>Name <input name=name id=i'+rnd()+'></label><button id=b'+rnd()+' class='+rnd()+'>Add '+'</button><p>'+n+' added</p>';
const i=document.querySelector('[name=name]');i.value=name;if(f==='name'){i.focus();i.setSelectionRange(9,9)}
i.oninput=()=>{name=i.value;draw()};document.querySelector('button').onclick=()=>{n++;say('added '+name);name='';draw()}};draw()</script>`,
  ),
  '/masked': page(
    'Phone',
    `<label>Phone <input id=tel type=tel></label><button id=ok>Save</button><script>
$('tel').oninput=()=>{const d=$('tel').value.replace(/\\D/g,'').slice(0,10);$('tel').value=d.length>6?'('+d.slice(0,3)+') '+d.slice(3,6)+'-'+d.slice(6):d.length>3?'('+d.slice(0,3)+') '+d.slice(3):d};
$('ok').onclick=()=>say('saved '+$('tel').value)</script>`,
  ),
  '/otp': page(
    'Code',
    `<p>Enter your code</p><div id=c></div><script>for(let i=0;i<6;i++){const b=document.createElement('input');b.maxLength=1;b.size=1;b.inputMode='numeric';b.setAttribute('aria-label','Digit '+(i+1));
b.oninput=()=>{if(b.value)b.nextElementSibling?.focus();const v=[...$('c').children].map(x=>x.value).join('');if(v.length===6)say('code '+v)};$('c').append(b)}</script>`,
  ),
  '/calendar': page(
    'Dates',
    `<button id=pick aria-haspopup=dialog>Choose date</button><div id=c></div><script>let m=0;const names=['January 2030','February 2030','March 2030'];
const draw=()=>{$('c').innerHTML='<div role=dialog aria-label=Calendar><button aria-label="Next month">&gt;</button><b>'+names[m]+'</b><div role=grid>'+Array.from({length:28},(_,i)=>'<button role=gridcell aria-label="'+(i+1)+' '+names[m]+'">'+(i+1)+'</button>').join('')+'</div></div>';
$('c').querySelector('[aria-label="Next month"]').onclick=()=>{m++;draw()};$('c').querySelectorAll('[role=gridcell]').forEach(d=>d.onclick=()=>{say(d.getAttribute('aria-label'));$('c').innerHTML='';});};$('pick').onclick=draw</script>`,
  ),
  '/rows': page(
    'Orders',
    `<table id=t></table><script>$('t').innerHTML=['Ada','Bo','Cy','Di'].map(n=>'<tr><td>'+n+'</td><td>open</td><td><button>Edit</button><button>Delete</button></td></tr>').join('');
$('t').onclick=e=>{if(e.target.tagName==='BUTTON'){const r=e.target.closest('tr');say(e.target.textContent+' '+r.cells[0].textContent);if(e.target.textContent==='Delete')r.remove()}}</script>`,
  ),
  '/tabs': page('Links', `<a href=/child target=_blank>Open details</a>`),
  '/child': page(
    'Details',
    `<label>Note <input id=note></label><button id=ok>Save note</button><script>$('ok').onclick=()=>say('note '+$('note').value)</script>`,
  ),
  '/frame': page(
    'Checkout',
    `<h1>Pay</h1><iframe id=pay src=/card width=420 height=160></iframe><script>onmessage=e=>say(e.data)</script>`,
  ),
  '/card': `${HEAD}<label>Card <input id=card name=card></label><button id=pay>Pay now</button><output id=out></output><script>$('pay').onclick=()=>parent.postMessage('paid '+$('card').value,'*')</script>`,
  '/editor': page(
    'Editor',
    `<div id=e contenteditable=true role=textbox aria-label=Message style="border:1px solid;min-height:90px;padding:8px"></div><button id=ok>Send</button><script>
$('ok').onclick=()=>say('sent '+$('e').innerText.trim().replace(/\\n+/g,'/'))</script>`,
  ),
  '/lines': page(
    'Lines',
    `<label>Address <textarea id=a rows=4></textarea></label><button id=ok>Save</button><script>$('ok').onclick=()=>say($('a').value.replace(/\\n/g,'/'))</script>`,
  ),
  '/keys': page(
    'Keyboard',
    `<form id=f><label>First <input name=a></label><label>Last <input name=b></label><label><input type=checkbox name=c> Terms</label><button>Send</button></form><script>
$('f').onsubmit=e=>{e.preventDefault();say([...new FormData($('f'))].join(';'))}</script>`,
  ),
  '/wizard': page(
    'Wizard',
    `<div id=w></div><script>const steps={'/wizard':['Start','plan'],'/wizard/plan':['Choose Pro','pay'],'/wizard/pay':['Confirm','']};
const draw=()=>{$('w').innerHTML='Loading';setTimeout(()=>{const [t,next]=steps[location.pathname];$('w').innerHTML='<button>'+t+'</button>';
$('w').firstChild.onclick=()=>{say(t);if(next){history.pushState({},'','/wizard/'+next);draw()}}},700)};draw()</script>`,
  ),
  '/confirm': page(
    'Confirm',
    `<button id=del>Delete account</button><script>$('del').onclick=()=>say(confirm('Really delete?')?'deleted':'kept')</script>`,
  ),
  '/slider': page(
    'Slider',
    `<label>Volume <input id=v type=range min=0 max=10 value=5></label><script>$('v').onchange=()=>{$('out').textContent='volume '+$('v').value}</script>`,
  ),
  '/date': page(
    'Date field',
    `<label>Born <input id=d type=date></label><button id=ok>Save</button><script>$('ok').onclick=()=>say('born '+$('d').value)</script>`,
  ),
  '/choose': page(
    'Choose',
    `<label>Size <select id=s><option>Small</option><option>Medium</option><option>Large</option></select></label>
<div id=combo role=combobox tabindex=0 aria-expanded=false aria-controls=l style="border:1px solid;width:160px;padding:6px">Colour</div><div id=l role=listbox hidden></div>
<label><input type=radio name=p value=air>Air</label><label><input type=radio name=p value=sea>Sea</label><button id=ok>Save</button><script>
$('combo').onclick=()=>{$('l').hidden=false;$('l').innerHTML=['Red','Green','Blue'].map(c=>'<div role=option>'+c+'</div>').join('');[...$('l').children].forEach(o=>o.onpointerdown=()=>{$('combo').textContent=o.textContent;$('l').hidden=true})};
$('ok').onclick=()=>say([$('s').value,$('combo').textContent,document.querySelector('[name=p]:checked')?.value].join(' '))</script>`,
  ),
  '/hover': page(
    'Menu',
    `<style>#m ul{display:none;margin:0}#m:hover ul{display:block}</style><nav id=m style="width:200px"><a href=#>Products</a><ul><li><a id=x href=#laptops>Laptops</a></ul></nav><script>$('x').onclick=()=>say('laptops')</script>`,
  ),
  '/jshover': page(
    'Script menu',
    `<nav><div id=t style="width:140px;padding:8px">Account</div><div id=m></div></nav><script>
const nav=document.querySelector('nav');nav.style.width='200px';$('t').onmouseenter=()=>{$('m').innerHTML='<a href=#out style="display:block;padding:8px">Sign out</a>';$('m').firstChild.onclick=()=>say('signed out')};nav.onmouseleave=()=>$('m').innerHTML=''</script>`,
  ),
  '/feed': page(
    'Feed',
    `<div id=l></div><script>let n=0;const more=()=>{for(let i=0;i<15;i++){const d=document.createElement('p');d.style.height='60px';const k=++n;d.innerHTML='<a href=#out>Post '+k+'</a>';d.firstChild.onclick=()=>say('post '+k);$('l').append(d)}};more();
onscroll=()=>{if(innerHeight+scrollY>document.body.scrollHeight-200&&n<60)setTimeout(more,400)}</script>`,
  ),
  '/shadow': page(
    'Component',
    `<x-form></x-form><script>customElements.define('x-form',class extends HTMLElement{connectedCallback(){const r=this.attachShadow({mode:'open'});
r.innerHTML='<label>City <input></label><button>Go</button>';r.querySelector('button').onclick=()=>say('city '+r.querySelector('input').value)}})</script>`,
  ),
  '/slow': page('Slow', `<a href=/slow-target>Open the slow page</a>`),
  '/slow-target': page(
    'Arrived',
    `<button id=ok>Continue</button><script>$('ok').onclick=()=>say('continued')</script>`,
  ),
  '/clear': page(
    'Edit',
    `<label>Title <input id=t value="Old title"></label><button id=ok>Save</button><script>$('ok').onclick=()=>say($('t').value||'(empty)')</script>`,
  ),
};

/** How long the slow page takes: longer than a person's patience, shorter than a step's timeout. */
const SLOW_MS = 4000;

/** Serves the practice site; with `gate`, every search past the first `gate` meets the unusual-traffic page. */
export async function serve({ gate = Infinity } = {}) {
  let searches = 0;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const human = /human=1/.test(req.headers.cookie || '');
    if (url.pathname === '/results' && ++searches > gate && !human)
      return res.writeHead(302, { Location: '/sorry?continue=' + encodeURIComponent(req.url) }).end();
    if (url.pathname === '/slow-target') await new Promise((r) => setTimeout(r, SLOW_MS));
    const body = PAGES[url.pathname] ?? (url.pathname.startsWith('/wizard') ? PAGES['/wizard'] : undefined);
    res.writeHead(body ? 200 : 404, { 'Content-Type': 'text/html' });
    res.end(typeof body === 'function' ? body(url) : body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
