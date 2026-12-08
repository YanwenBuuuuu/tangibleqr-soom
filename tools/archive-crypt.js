// Encrypts the site's card archive so the repository and the site hold no names, registration numbers, meetings or
// recordings in the clear. The scanner, the app and the generator open it with the event code (openSiteArchive and
// recordingURL in generator/index.html).
//
//   TQR_EVENT_CODE=... node tools/archive-crypt.js encrypt archive.json   ->  data/archive.enc.json and data/audio/*.bin
//   TQR_EVENT_CODE=... node tools/archive-crypt.js decrypt > archive.json  <-  data/archive.enc.json
//   node tools/archive-crypt.js attach archive.json "2026-11-08 12:12" 125 voice.m4a
//        keeps a recording for playback with that meeting's person No. 125 (the card's pattern doesn't change)
//
// archive.json is the list exported from the generator (Archive -> Export archive JSON); kept recordings come with it.
// Each recording is encrypted into its own file with a random key; the key is stored inside the encrypted archive, so a
// recording can only be played by someone who has the event code, or (data/archive.cards.json) that meeting's card. Keep archive.json out of the repository (.gitignore),
// and share the event code with the team privately, never in the repository.
const fs=require("fs"),path=require("path");const {subtle}=globalThis.crypto;
const DATA=process.env.TQR_DATA_DIR||path.join(__dirname,"..","data"),ENC=path.join(DATA,"archive.enc.json"),AUD=path.join(DATA,"audio"),ITER=250000;
const normCode=c=>String(c||"").trim().toUpperCase().replace(/\s+/g,"");
const b64=u=>Buffer.from(u).toString("base64"),unb64=s=>Uint8Array.from(Buffer.from(s,"base64"));
const MIME={".m4a":"audio/mp4",".mp4":"audio/mp4",".aac":"audio/aac",".mp3":"audio/mpeg",".wav":"audio/wav",".ogg":"audio/ogg",".oga":"audio/ogg",".opus":"audio/ogg",".webm":"audio/webm",".flac":"audio/flac"};
async function keyFor(code,salt,usage,iter=ITER){const base=await subtle.importKey("raw",new TextEncoder().encode(normCode(code)),"PBKDF2",false,["deriveKey"]);
  return subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:iter},base,{name:"AES-GCM",length:256},false,[usage])}
const peopleOf=list=>list.flatMap(e=>(e&&e.inputs&&Array.isArray(e.inputs.people))?e.inputs.people:[]);
/* move each recording still inside the archive (rec.data) into its own encrypted file */
async function sealRecordings(list){fs.mkdirSync(AUD,{recursive:true});let n=0;const done=new Map();/* the same recording (e.g. a meeting kept with and without corner marks) is stored once */
  for(const p of peopleOf(list)){const r=p.rec;if(!r||typeof r.data!=="string")continue;const m=/^data:([^;,]+)?(;base64)?,(.*)$/s.exec(r.data);if(!m)throw new Error("A recording isn't a data: URL.");
    if(done.has(r.data)){p.rec={...done.get(r.data)};continue}
    const bytes=m[2]?Buffer.from(m[3],"base64"):Buffer.from(decodeURIComponent(m[3]),"latin1");
    const id=Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("hex"),raw=crypto.getRandomValues(new Uint8Array(32)),iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await subtle.importKey("raw",raw,"AES-GCM",false,["encrypt"]);const ct=new Uint8Array(await subtle.encrypt({name:"AES-GCM",iv},key,bytes));
    fs.writeFileSync(path.join(AUD,id+".bin"),Buffer.concat([Buffer.from(iv),Buffer.from(ct)]));p.rec={id,mime:r.mime||m[1]||"audio/mpeg",key:b64(raw)};done.set(r.data,p.rec);n++}
  /* recordings are never deleted here: the generator adds some that this list may not hold. To remove one, delete
     data/audio/<rec.id>.bin by hand */
  const used=new Set(peopleOf(list).map(p=>p.rec&&p.rec.id).filter(Boolean));
  return {n,gone:0,total:used.size}}
/* data/archive.cards.json: the same meetings, each sealed on its own under its card's seats (which grid cells hold an ID), so
   the scanner and the app need no code. Holding a meeting's card opens that meeting and nothing else; the file can't be listed.
   Meetings that happen to share seats are sealed together, and the scanner tells them apart by their patterns. Each lookup
   costs a full key derivation, which slows guessing, but there are only tens of thousands of seatings: this keeps the archive
   out of casual view, it is not strong secrecy. Seats as in eventScene (generator); must match openCard in tools/scanner.template.html */
const CARD_ITER=200000;
const RING=[[2,0],[3,0],[4,0],[4,1],[4,2],[4,3],[4,4],[3,4],[2,4],[1,4],[0,4],[0,3],[0,2],[0,1],[0,0],[1,0]];
const cheb=(a,b)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]));
function rng(s){return function(){s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function hs(str){let h=2166136261;for(const ch of String(str)){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
function seatsOf(inp){const n=(inp.people||[]).length,tv=inp.time||"00:00",dv=inp.date||"";const tp=tv.split(":").map(Number);const hh=tp[0]||0,mm=tp[1]||0;
  const stampK=RING[Math.round(((hh%12)+mm/60)/12*16)%16].join(",");
  const R=rng(hs(dv+"|"+tv));const cand=[];for(let r=0;r<5;r++)for(let c=0;c<5;c++)if(c+","+r!==stampK)cand.push([c,r]);
  for(let i=cand.length-1;i>0;i--){const j=Math.floor(R()*(i+1));[cand[i],cand[j]]=[cand[j],cand[i]]}
  const cells=[];for(const gap of [2,1]){for(const p of cand){if(cells.length>=n)break;if(cells.some(s=>s[0]===p[0]&&s[1]===p[1]))continue;if(cells.every(s=>cheb(s,p)>=gap))cells.push(p)}if(cells.length>=n)break}
  return cells.map(p=>p.join(",")).sort().join(" ")}
const cardMaterial=e=>"tqr-card|seats|"+seatsOf(e.inputs);
async function cardSecret(material,salt,iter){const base=await subtle.importKey("raw",new TextEncoder().encode(material),"PBKDF2",false,["deriveBits"]);
  const bits=new Uint8Array(await subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt,iterations:iter},base,512));
  return {id:Buffer.from(bits.slice(32,48)).toString("hex"),key:await subtle.importKey("raw",bits.slice(0,32),"AES-GCM",false,["encrypt","decrypt"])}}
const meetingKey=x=>JSON.stringify([x.inputs.date,x.inputs.time,(x.inputs.people||[]).map(p=>[p.name,p.reg,p.dur]),x.machine&&x.machine.shiftDots,!!x.marks,x.styles]);
async function openItem(key,blob){const b=unb64(blob);return JSON.parse(Buffer.from(await subtle.decrypt({name:"AES-GCM",iv:b.slice(0,12)},key,b.slice(12))).toString("utf8"))}
/* adds to the existing file: the generator also adds meetings to it (sendToSite), so keep its salt and every item, and merge
   each seating's meetings with what is already there */
async function sealByCard(list){const file=path.join(DATA,"archive.cards.json");let old=null;try{old=JSON.parse(fs.readFileSync(file,"utf8"))}catch(e){}
  if(old&&old.format!=="tqr-archive-cards/2")old=null;
  const salt=old?unb64(old.salt):crypto.getRandomValues(new Uint8Array(16)),iter=old?old.iter:CARD_ITER,items={...(old?old.items:{})};
  const groups=new Map();
  for(const e of list){if(!e||e.type!=="event"||!e.inputs||!(e.inputs.people||[]).length)continue;const m=cardMaterial(e);if(!groups.has(m))groups.set(m,[]);const {thumb,...rest}=e;groups.get(m).push(rest)}
  for(const [m,entries] of groups){const {id,key}=await cardSecret(m,salt,iter);
    let merged=[];if(items[id]){try{merged=await openItem(key,items[id])}catch(e){merged=[]}}
    for(const e of entries){merged=merged.filter(x=>meetingKey(x)!==meetingKey(e));merged.push(e)}
    const iv=crypto.getRandomValues(new Uint8Array(12)),ct=await subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(merged)));
    items[id]=b64(Buffer.concat([Buffer.from(iv),Buffer.from(new Uint8Array(ct))]))}
  const sorted={};for(const id of Object.keys(items).sort())sorted[id]=items[id];/* no order to give away which is which */
  fs.writeFileSync(file,JSON.stringify({format:"tqr-archive-cards/2",kdf:"PBKDF2-SHA256",iter,salt:b64(salt),items:sorted})+"\n");
  return groups.size}
(async()=>{const [mode,...args]=process.argv.slice(2),code=process.env.TQR_EVENT_CODE;
  if(mode==="attach"){const [file,when,reg,audio]=args;if(!file||!when||!reg||!audio){console.error('Usage: node tools/archive-crypt.js attach archive.json "YYYY-MM-DD HH:MM" <reg> <recording>');process.exit(2)}
    const list=JSON.parse(fs.readFileSync(file,"utf8")),[d,t]=when.trim().split(/\s+/),mime=MIME[path.extname(audio).toLowerCase()]||"audio/mpeg";
    const data="data:"+mime+";base64,"+fs.readFileSync(audio).toString("base64");let n=0;
    for(const e of list){if(!e||e.type!=="event"||e.inputs.date!==d||e.inputs.time!==t)continue;for(const p of e.inputs.people||[])if(+p.reg===+reg){p.rec={data,mime};n++}}
    if(!n){console.error("No person No. "+reg+" in a meeting on "+when+".");process.exit(1)}
    fs.writeFileSync(file,JSON.stringify(list,null,1));console.error("Attached "+path.basename(audio)+" to No. "+reg+" in "+n+" entr"+(n===1?"y":"ies")+" for "+when+".");return}
  if(!normCode(code)||!["encrypt","decrypt"].includes(mode)){console.error("Usage: TQR_EVENT_CODE=<code> node tools/archive-crypt.js encrypt <archive.json> | decrypt\n       node tools/archive-crypt.js attach <archive.json> \"YYYY-MM-DD HH:MM\" <reg> <recording>");process.exit(2)}
  if(mode==="encrypt"){const list=JSON.parse(fs.readFileSync(args[0],"utf8"));if(!Array.isArray(list))throw new Error("Expected a list of archive entries.");
    const rs=await sealRecordings(list);
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const ct=await subtle.encrypt({name:"AES-GCM",iv},await keyFor(code,salt,"encrypt"),new TextEncoder().encode(JSON.stringify(list)));
    fs.writeFileSync(ENC,JSON.stringify({format:"tqr-archive-enc/1",kdf:"PBKDF2-SHA256",iter:ITER,cipher:"AES-GCM-256",salt:b64(salt),iv:b64(iv),ct:b64(new Uint8Array(ct))})+"\n");
    const nc=await sealByCard(list);
    console.error("Wrote data/archive.enc.json ("+list.length+" entries) and data/archive.cards.json ("+nc+" meetings) with "+rs.total+" recording(s)"+(rs.n?", "+rs.n+" newly encrypted":"")+(rs.gone?", "+rs.gone+" unused removed":"")+".")}
  else{const j=JSON.parse(fs.readFileSync(ENC,"utf8"));
    try{const pt=await subtle.decrypt({name:"AES-GCM",iv:unb64(j.iv)},await keyFor(code,unb64(j.salt),"decrypt",j.iter),unb64(j.ct));process.stdout.write(Buffer.from(pt).toString("utf8")+"\n")}
    catch(e){console.error("That code doesn't open data/archive.enc.json.");process.exit(1)}}
})().catch(e=>{console.error(e.message);process.exit(1)});
