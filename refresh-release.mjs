/* Optional owner maintenance. Use after modifying content, before uploading updated files.
 * Usage: node refresh-release.mjs 7.0.1  (Node.js 20+); run from any directory.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const next=process.argv[2];
if(!/^\d+\.\d+\.\d+$/.test(next||''))throw Error('Provide a new version, e.g. 7.0.1');
const previous=JSON.parse(fs.readFileSync('version.json','utf8')).version;
if(next===previous)throw Error('New version must differ from current version');
let h=fs.readFileSync('index.html','utf8'),sw=fs.readFileSync('sw.js','utf8');
assert.ok(h.includes("window.HAYTHAM_RELEASE='"+previous+"'"));
h=h.replace("window.HAYTHAM_RELEASE='"+previous+"'","window.HAYTHAM_RELEASE='"+next+"'").replace('الإصدار '+previous,'الإصدار '+next);
assert.ok(sw.includes("const RELEASE='"+previous+"'"));
sw=sw.replace("const RELEASE='"+previous+"'","const RELEASE='"+next+"'");
const data=['data.js','academy-data.js','academy-extra.js','journey-data.js','visual-data.js','foundation-data.js','lexicon-0.js','lexicon-1.js','lexicon-2.js','lexicon-3.js','lexicon-4.js','lexicon-5.js','lexicon-6.js','lexicon-7.js','lexicon-8.js','lexicon-9.js'];
const w={window:{}};vm.createContext(w);data.forEach(f=>vm.runInContext(fs.readFileSync(f,'utf8'),w,{filename:f}));
const inline=[...h.matchAll(/<script id="[^"]+">([\s\S]*?)<\/script>/g)].map(m=>m[1]);
assert.equal(inline.length,3);inline.forEach(c=>new vm.Script(c));new vm.Script(sw);
const safeJSON=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
const content=['LESSONS','ACADEMY','ACADEMY_EXTENSION','JOURNEY_DATA','VISUAL_DATA','FOUNDATION','LEXICON_0','LEXICON_1','LEXICON_2','LEXICON_3','LEXICON_4','LEXICON_5','LEXICON_6','LEXICON_7','LEXICON_8','LEXICON_9'].map(k=>'window.'+k+'='+safeJSON(w.window[k])+';');
const hash=s=>"'sha256-"+crypto.createHash('sha256').update(s,'utf8').digest('base64')+"'";
const policy="default-src 'self'; script-src 'self' "+[...new Set([...inline,...content].map(hash))].join(' ')+"; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; worker-src 'self'; connect-src 'self'; manifest-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'";
h=h.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n?/g,'').replace('<meta charset="utf-8">','<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="'+policy+'">');
const assets=['index.html','styles.css',...data,...Array.from({length:16},(_,i)=>'media-pack-'+i+'.js'),'manifest.webmanifest','icon-192.png','icon-512.png','privacy.html'];
const hashes=Object.fromEntries(assets.map(f=>[f,crypto.createHash('sha256').update(f==='index.html'?h:fs.readFileSync(f)).digest('hex')]));
fs.writeFileSync('index.html',h);fs.writeFileSync('sw.js',sw);fs.writeFileSync('version.json',JSON.stringify({version:next,assets:hashes},null,2)+'\n');
console.log('Prepared release '+next+'; upload all changed files together in the same commit.');
