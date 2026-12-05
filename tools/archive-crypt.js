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
// recording can only be played by someone who has the event code. Keep archive.json out of the repository (.gitignore),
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
  /* recordings no entry points to any more */
  const used=new Set(peopleOf(list).map(p=>p.rec&&p.rec.id).filter(Boolean));let gone=0;
  for(const f of fs.readdirSync(AUD))if(f.endsWith(".bin")&&!used.has(f.slice(0,-4))){fs.unlinkSync(path.join(AUD,f));gone++}
  return {n,gone,total:used.size}}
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
    console.error("Wrote data/archive.enc.json ("+list.length+" entries) with "+rs.total+" recording(s)"+(rs.n?", "+rs.n+" newly encrypted":"")+(rs.gone?", "+rs.gone+" unused removed":"")+".")}
  else{const j=JSON.parse(fs.readFileSync(ENC,"utf8"));
    try{const pt=await subtle.decrypt({name:"AES-GCM",iv:unb64(j.iv)},await keyFor(code,unb64(j.salt),"decrypt",j.iter),unb64(j.ct));process.stdout.write(Buffer.from(pt).toString("utf8")+"\n")}
    catch(e){console.error("That code doesn't open data/archive.enc.json.");process.exit(1)}}
})().catch(e=>{console.error(e.message);process.exit(1)});
