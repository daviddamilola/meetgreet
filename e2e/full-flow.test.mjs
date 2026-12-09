import { chromium } from 'playwright';
const B='http://localhost:3999', S='/private/tmp/claude-502/s/011155826554/scratchpad/pw/shots/';
const br=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
const names=['Dana Host','Alice','Bob'];const pages=[],errs=[];
for(const n of names){const c=await br.newContext({viewport:{width:1280,height:900},permissions:['camera','microphone']});const p=await c.newPage();
 p.on('console',m=>{if(m.type()==='error')errs.push(`[${n}] console.error: ${m.text()}`)});
 p.on('pageerror',e=>errs.push(`[${n}] pageerror: ${e.message}`));pages.push(p);}
const [h,a,b]=pages;const res=[];
const step=(n,ok,msg='')=>{res.push([n,ok]);console.log(ok?'PASS':'FAIL',n,msg);};
const shot=(p,n)=>p.screenshot({path:S+n+'.png',fullPage:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function run(name,fn){try{await fn();step(name,true)}catch(e){step(name,false,e.message.split('\n')[0]);await Promise.all(pages.map((p,i)=>shot(p,'fail-'+name.replace(/\W+/g,'_')+'-'+i).catch(()=>{})));throw e}}
const kind=p=>p.evaluate(()=>{const t=document.body.innerText.toLowerCase();if(t.includes('that is everyone'))return 'wrap';if(t.includes('the ring is turning'))return 'rotate';if(t.includes('you are talking to'))return 'round';if(t.includes('message all rooms'))return 'console';return 'other'});
const waitAll=async(want,timeout=20000)=>{const t=Date.now();while(Date.now()-t<timeout){const ks=await Promise.all(pages.map(kind));if(want(ks))return ks;await sleep(300)}throw new Error('timeout kinds '+JSON.stringify(await Promise.all(pages.map(kind))))};
const peerName=p=>p.locator('h1').first().innerText();
async function hostClick(name){ // HostBar button, else navigate to console in-page
 const btn=h.getByRole('button',{name});
 if(await btn.count()&&await btn.first().isVisible()){await btn.first().click();return}
 await h.evaluate(()=>{const c=location.pathname.split('/')[2];history.pushState(null,'',`/e/${c}/console`);dispatchEvent(new PopStateEvent('popstate'))});
 await h.getByRole('button',{name}).first().click();
 await h.evaluate(()=>{const c=location.pathname.split('/')[2];history.pushState(null,'',`/e/${c}`);dispatchEvent(new PopStateEvent('popstate'))});
}
async function connected(p){await p.waitForFunction(()=>{const v=document.querySelector('video');const vs=[...document.querySelectorAll('video')].filter(v=>v.videoWidth>0&&!v.muted);return vs.length>0},null,{timeout:15000});}
let code;
try{
await run('1 host setup',async()=>{
 await h.goto(B+'/');
 await h.getByLabel('Your name').fill('Dana Host');
 await h.getByRole('button',{name:'Builder'}).click();
 await h.getByLabel('One line people will see').fill('I run this mixer');
 await h.getByLabel('Session name').fill('Test mixer');
 await h.getByLabel('People expected').fill('3');
 await h.getByRole('group').filter({hasText:'2'}).getByRole('button',{name:'2',exact:true}).first().click();
 await h.getByRole('button',{name:'Yes',exact:true}).click();
 if(!await h.getByRole('checkbox').isChecked())await h.getByRole('checkbox').check();
 await shot(h,'01-setup');
 await h.getByRole('button',{name:'Create session and get link'}).click();
 await h.waitForURL(/\/e\/[A-Z0-9]+\/console/);code=h.url().match(/\/e\/([A-Z0-9]+)/)[1];console.log('code',code);
 await h.getByText('Message all rooms').waitFor();await sleep(500);await shot(h,'02-console-lobby');
});
await run('2 join + lobby',async()=>{
 for(const [p,n,r] of [[a,'Alice','Designer'],[b,'Bob','Builder']]){
  await p.goto(`${B}/e/${code}`);await p.getByLabel('Your name').fill(n);
  await p.getByRole('button',{name:r}).click();
  await p.getByLabel('One line people').fill(`I am ${n}`);
  await p.getByRole('button',{name:'Join',exact:true}).click();
  await p.getByRole('button',{name:'I am ready'}).click();
  await p.getByRole('button',{name:/Saved, you are ready/}).waitFor();
 }
 await shot(a,'03-lobby');
 await h.getByText(/3 of 3 are here/).waitFor({timeout:10000});
});
await run('3a start -> rotate',async()=>{
 await h.getByRole('button',{name:'Start the rotation'}).click();
 await h.evaluate(()=>{const c=location.pathname.split('/')[2];history.pushState(null,'',`/e/${c}`);dispatchEvent(new PopStateEvent('popstate'))});
 const ks=await waitAll(ks=>ks.every(k=>k==='rotate'),10000);
 await sleep(500);await shot(a,'04-rotate');await shot(b,'04-rotate-bob');await shot(h,'04-rotate-host');
});
let ks;
await run('3b running + video',async()=>{
 ks=await waitAll(k=>k.every(x=>x==='round'||x==='other'||x==='console')&&k.filter(x=>x==='round').length>=2,20000);
 console.log('kinds',ks);
 const paired=pages.filter((_,i)=>ks[i]==='round');
 for(const p of paired)await connected(p);
 const pp=paired[paired.length-1===0?0:paired.length-1];
 const sp=pages[ks.findIndex((k,i)=>k!=='round')];
 const pr=pages[ks.findIndex(k=>k==='round')];
 await pr.getByText(/\d+:\d\d/).first().waitFor();
 await pr.getByText('If you need an opener').waitFor();
 await shot(pr,'05-round');
 if(sp)await shot(sp,'06-sitout');
 const hk=ks[0];
 // host console
 await h.evaluate(()=>{const c=location.pathname.split('/')[2];history.pushState(null,'',`/e/${c}/console`);dispatchEvent(new PopStateEvent('popstate'))});
 await h.getByText('Message all rooms').waitFor();await sleep(500);await shot(h,'07-console-running');
 await h.evaluate(()=>{const c=location.pathname.split('/')[2];history.pushState(null,'',`/e/${c}`);dispatchEvent(new PopStateEvent('popstate'))});
 if(hk==='round'){await h.getByText('Host controls').waitFor();}
 else console.log('host is on breather this round; HostBar not applicable');
});
let sat1=ks.findIndex(k=>k!=='round');
// star helper
async function starAndNote(){
 const ks=await Promise.all(pages.map(kind));
 for(const i of [1,2]){ if(ks[i]!=='round')continue;
  const pn=await peerName(pages[i]);
  if(pn.includes('Alice')||pn.includes('Bob')){
   await pages[i].getByRole('button',{name:'Would team up'}).click();
   await pages[i].getByRole('button',{name:'Would team up'}).and(pages[i].locator('[aria-pressed=true]')).waitFor();
   console.log(names[i],'starred',pn);
   if(i===1)await pages[i].getByLabel(/Private note about/).fill('Alice private note about Bob');
  }}
}
await run('4 rotate now again',async()=>{
 await starAndNote();
 await hostClick('Rotate now');
 await waitAll(k=>k.every(x=>x==='rotate'),8000).catch(()=>{});
 const ks2=await waitAll(k=>k.filter(x=>x==='round').length>=2,20000);
 console.log('kinds2',ks2);
 const sat2=ks2.findIndex(k=>k!=='round');
 if(sat2===sat1)throw new Error('same person sat out '+sat2);
 for(const [i,k] of ks2.entries())if(k==='round')await connected(pages[i]);
 await shot(pages[ks2.findIndex(k=>k==='round')],'05b-round2');
});
await run('5 stars + note',async()=>{
 await starAndNote();
 await hostClick('Rotate now');
 await waitAll(k=>k.some(x=>x==='rotate'),10000);
 const ks3=await waitAll(k=>k.filter(x=>x==='round').length>=2,25000);
 await starAndNote();
 const noteVal=await a.getByLabel(/Private note about/).count();
 console.log('kinds3',ks3,'alice has note input',noteVal);
});
await run('6 pause/extend/broadcast',async()=>{
 const ks=await Promise.all(pages.map(kind));const pi=ks.findIndex((k,i)=>i>0&&k==='round');const P=pages[pi];
 await hostClick('Pause everyone');
 await P.getByText('Paused by host').waitFor({timeout:5000});
 await hostClick('Resume everyone');
 await P.getByText('Paused by host').waitFor({state:'hidden',timeout:5000});
 const tsec=async()=>{const t=await P.getByText(/^\d+:\d\d$/).first().innerText();const [m,s]=t.split(':').map(Number);return m*60+s};
 const before=await tsec();await hostClick('Add 30 seconds');await sleep(1200);const after=await tsec();
 console.log('timer',before,after);if(after<=before+10)throw new Error(`timer not extended ${before}->${after}`);
 await h.evaluate(()=>{const c=location.pathname.split('/')[2];history.pushState(null,'',`/e/${c}/console`);dispatchEvent(new PopStateEvent('popstate'))});
 await h.getByLabel('Message all rooms').fill('Hello rooms');await h.getByRole('button',{name:'Send'}).click();
 await P.getByText('Hello rooms').first().waitFor({timeout:5000});
 await shot(P,'06b-broadcast');
 await h.evaluate(()=>{const c=location.pathname.split('/')[2];history.pushState(null,'',`/e/${c}`);dispatchEvent(new PopStateEvent('popstate'))});
});
await run('7 finish + wrap',async()=>{
 for(let i=0;i<6;i++){
  const ks=await Promise.all(pages.map(kind));if(ks.slice(1).every(k=>k==='wrap'))break;
  await starAndNote();
  await hostClick('Rotate now').catch(()=>{});
  await sleep(1500);
 }
 await waitAll(k=>k.every(x=>x==='wrap'),20000);
 await sleep(1000);await shot(a,'08-wrap');await shot(b,'08-wrap-bob');
 const txt=await a.evaluate(()=>document.body.innerText);
 if(!/would team up with you too/.test(txt)||!/Bob/.test(txt.split('Everyone you met')[0]))throw new Error('no mutual match for Bob:\n'+txt.slice(0,600));
 if(!/Showing 2 of 2/.test(txt))throw new Error('met count: '+txt.match(/Showing.*/));
 if(!txt.includes('Alice private note about Bob'))throw new Error('note missing');
});
}catch(e){console.log('ABORT',e.message)}
console.log('ERRORS',JSON.stringify(errs,null,1));
console.log(res.every(r=>r[1])?'ALL PASS':'SOME FAIL');
await br.close();
