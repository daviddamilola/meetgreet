import { chromium } from 'playwright';
const B='http://localhost:3999';
const br = await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
const names=['Host','Alice','Bob'];
const ctxs=[],pages=[],errs=[];
for (const n of names){const c=await br.newContext({permissions:['camera','microphone']});const p=await c.newPage();
 p.on('console',m=>{if(m.type()==='error'||m.type()==='warning'||m.text().startsWith('DBG'))errs.push(`[${n}] ${m.type()}: ${m.text()}`)});
 p.on('pageerror',e=>errs.push(`[${n}] pageerror: ${e.message}`));ctxs.push(c);pages.push(p);}
const [h,a,b]=pages;
await h.goto(B+'/');
await h.fill('input[placeholder="Hackathon mixer"]','Test Mixer');
await h.locator('input[type=number]').first().fill('1');
await h.locator('form').first().locator('label:has-text("Your name") input').fill('Host');
await h.click('button:has-text("Create event")');
await h.waitForURL(/\/e\/[A-Z0-9]+/);
const code=h.url().split('/e/')[1];console.log('code',code);
for (const [p,n] of [[a,'Alice'],[b,'Bob']]){await p.goto(`${B}/e/${code}`);await p.fill('input',n);await p.click('button:has-text("Continue")');}
await h.waitForSelector('h3:has-text("Participants (3)")',{timeout:15000});console.log('host sees 3');
async function check(tag){
 const res=[];
 for(let i=0;i<3;i++){const p=pages[i];
  const r=await p.waitForFunction(()=>{
   if(document.body.innerText.includes('sit out'))return 'sitout';
   const v=document.querySelector('video.remote');
   const st=document.querySelector('.status')?.textContent;
   if(v&&st==='connected'&&v.videoWidth>0&&v.readyState>=2)return 'connected';
   return false;},null,{timeout:15000,polling:250}).then(x=>x.jsonValue()).catch(async()=>'FAIL:'+await p.evaluate(()=>{const v=document.querySelector('video.remote');return JSON.stringify({st:document.querySelector('.status')?.textContent,w:v?.videoWidth,rs:v?.readyState,txt:document.body.innerText.slice(0,200)})}));
  res.push(r);await p.screenshot({path:`${tag}-${names[i]}.png`});}
 console.log(tag,res);return res;}
await h.click('button:has-text("Start")');
let r1=await check('round1');
await h.click('button:has-text("Next round")');
await new Promise(r=>setTimeout(r,1500));
let r2=await check('round2');
await h.click('button:has-text("Pause")');
await h.waitForSelector('text=Paused by host',{timeout:5000});
await a.waitForSelector('text=Paused by host',{timeout:5000}).catch(()=>console.log('alice no paused banner (maybe sitting out?)'));
console.log('paused ok');await h.screenshot({path:'paused-Host.png'});
await h.click('button:has-text("Resume")');await h.waitForSelector('button:has-text("Pause")');console.log('resumed');
console.log('ERRORS',errs);
const ok=[...r1,...r2].every(x=>!x.startsWith('FAIL'));console.log(ok?'PASS':'FAIL');
await br.close();process.exit(ok?0:1);
