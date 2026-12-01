import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, access, realpath } from 'node:fs/promises';
import { join, dirname, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';

const base = new URL('../dist/beam-reactions/',import.meta.url);
const files = {'index.html':'text/html; charset=utf-8','style.css':'text/css; charset=utf-8','model.mjs':'text/javascript; charset=utf-8','main.mjs':'text/javascript; charset=utf-8'};
const server = createServer(async (req,res)=>{
  const name = req.url === '/beam-reactions/' ? 'index.html' : req.url.match(/^\/beam-reactions\/([a-z]+\.(mjs|css))$/)?.[1];
  if (!name || !Object.hasOwn(files,name)) {res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':files[name]}).end(await readFile(new URL(name,base)));
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const bin = process.env.BEAM_BROWSER_BIN || join(process.env.LOCALAPPDATA || '', 'ms-playwright','chromium_headless_shell-1228','chrome-headless-shell-win64','chrome-headless-shell.exe');
await access(bin);
const profileBase = await realpath(tmpdir());
const profilePrefix = 'xpotato-beam-chromium-';
const profile = await mkdtemp(join(profileBase,profilePrefix));
const browser = spawn(bin,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-extensions',
  '--disable-background-networking','--disable-component-update','--disable-sync','--no-proxy-server',
  '--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'about:blank'],{
  windowsHide:true,stdio:'ignore',
});
let socket;
try {
  let port;
  for(let attempts=0;attempts<120&&!port;attempts++){
    if (browser.exitCode!==null) throw Error('Chromium exited '+browser.exitCode);
    try {port = Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split(/\s/)[0]);} catch {}
    if (!port) await wait(100);
  }
  assert.ok(port,'Chromium must expose its local DevTools port');
  const pages = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  const page = pages.find(t=>t.type==='page');
  assert.ok(page);
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await once(socket,'open');
  let id = 0;
  const pending = new Map();
  const errors=[];
  const requests=[];
  socket.addEventListener('message',e=>{
    const m = JSON.parse(e.data);
    if(m.method==='Network.requestWillBeSent') requests.push(m.params.request.url);
    if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
    if(m.id&&pending.has(m.id)){
      const {resolve,reject,timer}=pending.get(m.id); pending.delete(m.id); clearTimeout(timer);
      m.error?reject(Error(JSON.stringify(m.error))):resolve(m.result);
    }
  });
  function send(method,params={}){
    const n=++id;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{pending.delete(n);reject(Error('CDP timeout: '+method));},5000);
      pending.set(n,{resolve,reject,timer}); socket.send(JSON.stringify({id:n,method,params}));
    });
  }
  async function evaluate(expression){
    const r = await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
    return r.result.value;
  }
  const click = selector=>evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  const set = (selector,value)=>{
    return evaluate('(()=>{const el=document.querySelector('+JSON.stringify(selector)+');el.value='+JSON.stringify(value)+';el.dispatchEvent(new Event(el.matches("select")?"change":"input",{bubbles:true}));})()');
  };
  const read = key => evaluate('document.getElementById('+JSON.stringify(key)+').textContent');
  const number = value => {
    const normalized = value.replace(/−/g,'-').replace(/,/g,'').replace(/\s/g,'');
    const match = normalized.match(/[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/);
    return match ? Number(match[0]) : NaN;
  };
  const expectRead = async (id,exp,tol=0.02) => {
    const actual=number(await read(id));
    assert.ok(Math.abs(actual-exp)<=tol,id+' expected '+exp+'±'+tol+'; observed '+actual);
  };
  async function load(width) {
    await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:width===390?'dark':'light'}]});
    await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/beam-reactions/'});
    for(let i=0;i<80;i++){
      const v=await evaluate('document.querySelector("#reaction-a")?.textContent');
      if(v&&number(v)===17)return;
      await wait(60);
    }
    assert.fail('did not load modeled default');
  }
  const dims = () => evaluate('(()=>{const p=document.querySelector("#span").getBoundingClientRect();const s=document.querySelector("#point-load").getBoundingClientRect();return [innerWidth,document.documentElement.scrollWidth,p.width,s.left,s.width];})()');
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  for(const width of [320,390,1120]) {
    await load(width);
    for(const [id,val] of [['reaction-a',17],['reaction-b',13],['max-moment',28],['max-location',2],['probe-shear-left',11],['probe-shear-right',-1],['probe-moment',28]]) await expectRead(id,val);
    const initial=await dims();
    assert.equal(initial[0],width); assert.ok(initial[1]<=width,'default layout overflow');
    if(width===320&&process.env.BEAM_SHOT){
      const p=await send('Page.captureScreenshot',{format:'png'});
      await writeFile(process.env.BEAM_SHOT,Buffer.from(p.data,'base64'));
      if(process.env.BEAM_RESULT_SHOT){
        await evaluate('window.scrollTo({top:620,behavior:"instant"})');
        const result=await send('Page.captureScreenshot',{format:'png'});
        await writeFile(process.env.BEAM_RESULT_SHOT,Buffer.from(result.data,'base64'));
      }
    }
    await set('#span','500123456789012345678901234567890123456789012345678901234567890123456789');
    const long=await dims();
    assert.ok(long[1]<=width,'long number expands page '+width);
    assert.deepEqual(long.slice(2,5),initial.slice(2,5),'long number shifted adjacent input');
    await click('#reset');
    await set('#span','8'); await set('#point-load','0'); await set('#distributed','2');
    for(const [id,val] of [['reaction-a',8],['reaction-b',8],['max-moment',16],['max-location',4]]) await expectRead(id,val);
    await set('#probe','4');
    await expectRead('probe-moment',16);
    await set('#position','0'); await set('#point-load','12'); await set('#distributed','0');
    for(const [id,val] of [['reaction-a',12],['reaction-b',0],['max-moment',0]]) await expectRead(id,val);
    await set('#probe','0'); await expectRead('probe-shear-right',0); await expectRead('probe-moment',0);
    assert.ok(!Number.isFinite(number(await read('probe-shear-left'))),'left exterior shear not reported at A');
    await set('#position','8');
    for(const [id,val] of [['reaction-a',0],['reaction-b',12],['max-moment',0]]) await expectRead(id,val);
    await set('#probe','8'); await expectRead('probe-shear-left',0); await expectRead('probe-moment',0);
    assert.ok(!Number.isFinite(number(await read('probe-shear-right'))),'right exterior shear not reported at B');
    await set('#point-load','0'); await expectRead('max-moment',0);
    assert.ok(!Number.isFinite(number(await read('max-location'))),'unloaded does not invent unique peak');
    await set('#position','9');
    const invalid = await evaluate('(()=>{const n=document.querySelector("#reaction-b");const s=document.querySelector("#status");return {hidden:!n.getClientRects().length,readout:n.textContent,status:s.textContent};})()');
    assert.ok(invalid.hidden||!Number.isFinite(number(invalid.readout)),'invalid form must not leave visible stale data');
    assert.ok(invalid.status.trim().length>0,'invalid form explains why');
    await click('#reset');
    await expectRead('reaction-a',17);
    console.log('Chromium '+width+'px: independent hand case, UDL, point load at each boundary, interior shear, probe, span validation, long input and reset');
  }
  await send('Page.navigate',{url:new URL('index.html',base).href});
  let fileReady=false;
  for(let i=0;i<80&&!fileReady;i++){
    const v=await evaluate('document.querySelector("#reaction-a")?.textContent');
    fileReady=!!v&&number(v)===17;
    if(!fileReady) await wait(60);
  }
  assert.ok(fileReady,'downloaded static app works directly over file:');
  assert.equal(await evaluate("location.protocol"),"file:");
  await set('#span','8');
  await expectRead('reaction-b',15);
  console.log('Chromium file: path opens without a local server and updates inputs');
  assert.deepEqual(errors,[],'page runtime errors');
  assert.deepEqual(requests.filter(x=>/^https?:/.test(x)&&!x.startsWith('http://127.0.0.1:'+server.address().port+'/')),[],'external page requests');
} finally {
  socket?.close();
  if(browser.exitCode===null){
    browser.kill();
    await Promise.race([once(browser,'exit'),wait(3000)]);
  }
  server.close();
  const confirmed = await realpath(profile).catch(()=>null);
  if(confirmed&&dirname(confirmed)===profileBase&&basename(confirmed).startsWith(profilePrefix))
    await rm(confirmed,{recursive:true,force:true,maxRetries:6,retryDelay:150}).catch(()=>{});
}
