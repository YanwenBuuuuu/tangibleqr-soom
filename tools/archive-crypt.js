// Encrypts the site's card archive so the repository and the site hold no names, registration numbers or meetings in the clear.
// The scanner, the app and the generator open it with the event code (openSiteArchive in generator/index.html).
//
//   TQR_EVENT_CODE=... node tools/archive-crypt.js encrypt archive.json   ->  writes data/archive.enc.json
//   TQR_EVENT_CODE=... node tools/archive-crypt.js decrypt > archive.json  <-  reads data/archive.enc.json
//
// archive.json is the list exported from the generator (Archive -> Export archive JSON). Keep it out of the repository
// (.gitignore lists archive.json and *.plain.json). Share the event code with the team privately, never in the repository.
const fs=require("fs"),path=require("path");const {subtle}=globalThis.crypto;
const ENC=path.join(__dirname,"..","data","archive.enc.json"),ITER=250000;
const normCode=c=>String(c||"").trim().toUpperCase().replace(/\s+/g,"");
async function keyFor(code,salt,usage,iter=ITER){const base=await subtle.importKey("raw",new TextEncoder().encode(normCode(code)),"PBKDF2",false,["deriveKey"]);
  return subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:iter},base,{name:"AES-GCM",length:256},false,[usage])}
(async()=>{const [mode,file]=process.argv.slice(2),code=process.env.TQR_EVENT_CODE;
  if(!normCode(code)||!["encrypt","decrypt"].includes(mode)){console.error("Usage: TQR_EVENT_CODE=<code> node tools/archive-crypt.js encrypt <archive.json> | decrypt");process.exit(2)}
  if(mode==="encrypt"){const list=JSON.parse(fs.readFileSync(file,"utf8"));if(!Array.isArray(list))throw new Error("Expected a list of archive entries.");
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const ct=await subtle.encrypt({name:"AES-GCM",iv},await keyFor(code,salt,"encrypt"),new TextEncoder().encode(JSON.stringify(list)));
    const b64=u=>Buffer.from(u).toString("base64");
    fs.writeFileSync(ENC,JSON.stringify({format:"tqr-archive-enc/1",kdf:"PBKDF2-SHA256",iter:ITER,cipher:"AES-GCM-256",salt:b64(salt),iv:b64(iv),ct:b64(new Uint8Array(ct))})+"\n");
    console.error("Wrote data/archive.enc.json ("+list.length+" entries).")}
  else{const j=JSON.parse(fs.readFileSync(ENC,"utf8")),u=s=>Uint8Array.from(Buffer.from(s,"base64"));
    try{const pt=await subtle.decrypt({name:"AES-GCM",iv:u(j.iv)},await keyFor(code,u(j.salt),"decrypt",j.iter),u(j.ct));process.stdout.write(Buffer.from(pt).toString("utf8")+"\n")}
    catch(e){console.error("That code doesn't open data/archive.enc.json.");process.exit(1)}}
})().catch(e=>{console.error(e.message);process.exit(1)});
