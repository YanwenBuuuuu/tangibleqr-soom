// Builds the two pages that read cards, so they draw and read patterns exactly like the generator:
//   "TangibleQR Scanner.html"  from tools/scanner.template.html  (the scanner on its own)
//   "TangibleQR.html"          from tools/app.template.html      (the Museum of encounters app, with the same reader)
// Both get the generator's pure code (styles, geometry, raster, scenes); the app also gets the scanner engine.
// Run after changing the generator, the scanner or the app:  node tools/build-scanner.js
const fs=require("fs"),path=require("path");
const root=path.join(__dirname,"..");
const read=f=>fs.readFileSync(f,"utf8");

const gen=read(path.join(root,"TangibleQR Generator.html"));
/* the generator's own script starts with "use strict" right before style.js (the zip library above it has its own) */
const START='"use strict";\n/* ============================== style.js';
const start=gen.indexOf(START),end=gen.indexOf("/* ============================== app state");
if(start<0||end<0)throw new Error("Couldn't find the generator's core code markers.");
const core=gen.slice(start+'"use strict";'.length,end).trim();

const tpl=read(path.join(__dirname,"scanner.template.html"));
if(!tpl.includes("/*@@CORE@@*/"))throw new Error("Scanner template is missing the /*@@CORE@@*/ marker.");
fs.writeFileSync(path.join(root,"TangibleQR Scanner.html"),tpl.replace("/*@@CORE@@*/",()=>core));
console.log("Wrote TangibleQR Scanner.html ("+core.split("\n").length+" core lines)");

const b=tpl.indexOf("/*@@ENGINE-BEGIN@@"),e=tpl.indexOf("/*@@ENGINE-END@@*/");
if(b<0||e<0)throw new Error("Scanner template is missing the engine markers.");
const engine=tpl.slice(b,e).trim();
const app=read(path.join(__dirname,"app.template.html"));
if(!app.includes("/*@@CORE@@*/")||!app.includes("/*@@ENGINE@@*/"))throw new Error("App template is missing the /*@@CORE@@*/ or /*@@ENGINE@@*/ marker.");
fs.writeFileSync(path.join(root,"TangibleQR.html"),app.replace("/*@@CORE@@*/",()=>core).replace("/*@@ENGINE@@*/",()=>engine));
console.log("Wrote TangibleQR.html ("+engine.split("\n").length+" engine lines)");
