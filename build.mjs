import { readFile, writeFile, mkdir } from 'node:fs/promises';
const [template,style,core,app] = await Promise.all(['index.html','style.css','core.cjs','app.js'].map(p=>readFile(new URL('src/'+p,import.meta.url),'utf8')));
const out=template.replace('/* STYLE */',()=>style).replace('/* CORE */',()=>core).replace('/* APP */',()=>app);
await mkdir(new URL('dist/',import.meta.url),{recursive:true});
await writeFile(new URL('dist/RemainderRelay.html',import.meta.url),out);
