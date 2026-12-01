// Builds "TangibleQR Scanner.html" from tools/scanner.template.html by copying the
// generator's pure code (styles, geometry, raster, scenes) so both draw identical patterns.
// Run after changing the generator:  node tools/build-scanner.js
const fs=require("fs"),path=require("path");
const root=path.join(__dirname,"..");
const gen=fs.readFileSync(path.join(root,"TangibleQR Generator.html"),"utf8");
const start=gen.indexOf('"use strict";'),end=gen.indexOf("/* ============================== app state");
if(start<0||end<0)throw new Error("Couldn't find the generator's core code markers.");
const core=gen.slice(start+'"use strict";'.length,end).trim();
const tpl=fs.readFileSync(path.join(__dirname,"scanner.template.html"),"utf8");
if(!tpl.includes("/*@@CORE@@*/"))throw new Error("Template is missing the /*@@CORE@@*/ marker.");
fs.writeFileSync(path.join(root,"TangibleQR Scanner.html"),tpl.replace("/*@@CORE@@*/",()=>core));
console.log("Wrote TangibleQR Scanner.html ("+core.split("\n").length+" core lines)");
