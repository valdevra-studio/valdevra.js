import {
  defineConfig,
  type ResolvedValdevraConfig,
  type RoutingMode,
  type RuntimeTarget,
  type ValdevraBuildConfig,
  type ValdevraPluginConfig,
  type ValdevraUserConfig,
} from './env.ts';
import { utf8 } from './runtimeInternals.ts';

export {
  defineConfig,
  type ResolvedValdevraConfig,
  type RoutingMode,
  type RuntimeTarget,
  type ValdevraBuildConfig,
  type ValdevraPluginConfig,
  type ValdevraUserConfig,
};

export interface GeneratedProjectFile {
  path: string;
  content: string;
  language: 'typescript' | 'json' | 'markdown';
}

const sq = (s: string): string =>
  `'${s.replace(/[\\'\r\n\u2028\u2029]/g, (c) => ({ '\\': '\\\\', "'": "\\'", '\r': '\\r', '\n': '\\n', '\u2028': '\\u2028', '\u2029': '\\u2029' })[c] ?? c)}'`;

export function generateConfigSource(
  config: ResolvedValdevraConfig,
  importPath = './src/lib/valdevra-core.ts'
): string {
  return `import { defineConfig } from ${sq(importPath)};

export default defineConfig({
  appName: ${sq(config.appName)},
  entry: ${sq(config.entry)},
  target: ${sq(config.target)},
  port: ${config.port},
  routing: ${sq(config.routing)},
  plugins: {
    auth: ${config.plugins.auth},
    cache: ${config.plugins.cache},
    validation: ${config.plugins.validation},
    telemetry: ${config.plugins.telemetry},
    compression: ${config.plugins.compression},
    realtime: ${config.plugins.realtime},
    openapi: ${config.plugins.openapi},
    di: ${config.plugins.di},
  },
  build: {
    minify: ${config.build.minify},
    splitting: ${config.build.splitting},
    sourcemap: ${config.build.sourcemap},
    treeShake: ${config.build.treeShake},
  },
});
`;
}

function buildLocalCoreBundleSource(): string {
  return `// Valdevra.js Pro Core Runtime (zero external deps)
export type ValidatorIssue={path:string;message:string};
export type ParseResult<T>={success:true;data:T}|{success:false;errors:ValidatorIssue[]};
export interface Schema<T>{safeParse(input:unknown,path?:string):ParseResult<T>;optional():Schema<T|undefined>;default(fallback:T):Schema<T>;}
export interface StringSchema extends Schema<string>{trim():StringSchema;min(len:number):StringSchema;max(len:number):StringSchema;}
export interface NumberSchema extends Schema<number>{int():NumberSchema;min(val:number):NumberSchema;max(val:number):NumberSchema;}
const wrap=<T>(fn:(i:unknown,p:string)=>ParseResult<T>):Schema<T>=>{const api:Schema<T>={safeParse:(i,p='')=>fn(i,p),optional:()=>wrap<T|undefined>((i,p)=>i===undefined?{success:true,data:undefined}:api.safeParse(i,p)),default:(fb)=>wrap((i,p)=>i===undefined?{success:true,data:fb}:api.safeParse(i,p))};return api;};
const fail=(p:string,message:string):ParseResult<never>=>({success:false,errors:[{path:p||'root',message}]});
function mkStr(o:{t?:boolean;a?:number;b?:number}={}):StringSchema{
  const base=wrap<string>((i,p)=>{if(typeof i!=='string')return fail(p,'Expected string');const s=o.t?i.trim():i;if(o.a!==undefined&&s.length<o.a)return fail(p,\`Min length \${o.a}\`);if(o.b!==undefined&&s.length>o.b)return fail(p,\`Max length \${o.b}\`);return {success:true,data:s};});
  return {...base,trim:()=>mkStr({...o,t:true}),min:(a)=>mkStr({...o,a:o.a!==undefined?Math.max(o.a,a):a}),max:(b)=>mkStr({...o,b:o.b!==undefined?Math.min(o.b,b):b})};
}
function mkNum(o:{i?:boolean;a?:number;b?:number}={}):NumberSchema{
  const base=wrap<number>((i,p)=>{if(typeof i!=='number'||Number.isNaN(i))return fail(p,'Expected number');if(o.i&&!Number.isInteger(i))return fail(p,'Expected integer');if(o.a!==undefined&&i<o.a)return fail(p,\`Min value \${o.a}\`);if(o.b!==undefined&&i>o.b)return fail(p,\`Max value \${o.b}\`);return {success:true,data:i};});
  return {...base,int:()=>mkNum({...o,i:true}),min:(a)=>mkNum({...o,a:o.a!==undefined?Math.max(o.a,a):a}),max:(b)=>mkNum({...o,b:o.b!==undefined?Math.min(o.b,b):b})};
}
const isUnsafeKey = (key: string) => key === '__proto__' || key === 'constructor' || key === 'prototype';
export const v={
  string:()=>mkStr(),
  number:()=>mkNum(),
  boolean:()=>wrap<boolean>((i,p)=>typeof i==='boolean'?{success:true,data:i}:fail(p,'Expected boolean')),
  enum:<const T extends readonly [string,...string[]]>(vs:T)=>wrap<T[number]>((i,p)=>typeof i==='string'&&vs.includes(i)?{success:true,data:i as T[number]}:fail(p,\`Expected one of \${vs.join(', ')}\`)),
  array:<T>(s:Schema<T>)=>wrap<T[]>((i,p)=>{if(!Array.isArray(i))return fail(p,'Expected array');const out:T[]=[],errors:ValidatorIssue[]=[];for(let x=0;x<i.length;x++){const r=s.safeParse(i[x],\`\${p||'root'}[\${x}]\`);if(!r.success)errors.push(...r.errors);else out.push(r.data);}return errors.length?{success:false,errors}:{success:true,data:out};}),
  object:<S extends Record<string,Schema<any>>>(shape:S)=>wrap<{[K in keyof S]:S[K] extends Schema<infer U>?U:never}>((input,path)=>{
    if(typeof input!=='object'||input===null||Array.isArray(input))return fail(path,'Expected object');
    const record=input as Record<string,unknown>,out:Record<string,unknown>={},errors:ValidatorIssue[]=[];
    for(const [k,s] of Object.entries(shape)){if(isUnsafeKey(k))continue;const r=s.safeParse(Object.prototype.hasOwnProperty.call(record, k)?record[k]:undefined,path?\`\${path}.\${k}\`:k);if(!r.success)errors.push(...r.errors);else if(r.data!==undefined)out[k]=r.data;}
    return errors.length?{success:false,errors}:{success:true,data:out as any};
  }),
};
export function signal<T>(initial:T){let value=initial;const subs=new Set<(n:T)=>void>();return{get:()=>value,peek:()=>value,set:(next:T|((p:T)=>T))=>{const r=typeof next==='function'?(next as(p:T)=>T)(value):next;if(!Object.is(value,r)){value=r;subs.forEach(fn=>fn(value));}},subscribe:(fn:(v:T)=>void)=>{subs.add(fn);return()=>subs.delete(fn);}};}
export const computed=<T>(fn:()=>T)=>({get:()=>fn(),peek:()=>fn()});
export const defineConfig=<T>(cfg:T):T=>cfg;
export const defineRoute=<T>(route:T):T=>route;
export function defineEndpoint<TReq=unknown,TRes=unknown>(def:{id:string;method:'GET'|'POST'|'PUT'|'PATCH'|'DELETE';path:string;summary:string;authRequired?:boolean;requestSchema?:Schema<TReq>;responseSchema?:Schema<TRes>;handler:(ctx:{params:Record<string,string>;query:Record<string,string>;body:TReq})=>Promise<TRes>|TRes;}){return def;}
export const createRouter=(routes:Array<{path:string;meta?:{title?:string};loader?:(ctx:{params:Record<string,string>;query:Record<string,string>})=>unknown}>)=>({async navigate(rawPath:string){const [pathname]=rawPath.split(/[?#]/, 1),matched=routes.find(r=>r.path===pathname);return !matched?{path:pathname,status:'not_found',data:null}:{path:pathname,status:'matched',data:matched.loader?await matched.loader({params:{},query:{}}):null,meta:matched.meta};}});
export function createFetchHandler(options:{endpoints:Array<ReturnType<typeof defineEndpoint<any,any>>>;}){
  const jr=(d:unknown,s=200,h?:Record<string,string>)=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json; charset=utf-8',...h}});
  const strip=(v:unknown,d=0):unknown=>{if(d>32)throw new RangeError('Max JSON depth');return !v||typeof v!=='object'?v:Array.isArray(v)?v.map(x=>strip(x,d+1)):Object.fromEntries(Object.entries(v).filter(([k])=>!isUnsafeKey(k)).map(([k,x])=>[k,strip(x,d+1)]));};
  return async function handleFetch(request:Request):Promise<Response>{
    let url:URL;try{url=new URL(request.url,'http://localhost');}catch{return jr({error:'Invalid request URL'},400);}
    const method=request.method.toUpperCase();
    const ep=options.endpoints.find(e=>e.method===method&&e.path===url.pathname);
    if(!ep)return jr({error:'Not Found',path:url.pathname},404);
    let body:unknown;
    if(method!=='GET'&&method!=='HEAD'&&method!=='DELETE'&&method!=='OPTIONS'&&request.body!==null){
      const t=await request.text();
      if(t.length>1048576||(t.length>262144&&new TextEncoder().encode(t).byteLength>1048576))return jr({error:'Payload too large'},413);
      try{body=t?strip(JSON.parse(t)):undefined;}catch{return jr({error:'Invalid JSON'},400);}
    }
    if(ep.requestSchema){const p=ep.requestSchema.safeParse(body);if(!p.success)return jr({error:'Validation failed',issues:p.errors},400);body=p.data;}
    const query:Record<string,string>={};url.searchParams.forEach((v,k)=>{if(!isUnsafeKey(k))query[k]=v;});
    return jr(await ep.handler({params:{},query,body}),method==='POST'?201:200,{'x-powered-by':'Valdevra.js Edge'});
  };
}
export function parseCookies(header:string|null|undefined):Record<string,string>{
  const out:Record<string,string>={};if(!header)return out;
  for(const part of header.split(';')){const i=part.indexOf('=');if(i<=0)continue;const k=part.slice(0,i).trim();if(!k||isUnsafeKey(k))continue;const r=part.slice(i+1).trim();let v=r;try{v=decodeURIComponent(r);}catch{}Object.defineProperty(out,k,{value:v,enumerable:true,configurable:true,writable:true});}
  return out;
}
export function attachGracefulShutdown(server:{close:(cb:()=>void)=>void;closeIdleConnections?:()=>void;closeAllConnections?:()=>void;},hooks:Array<()=>Promise<void>|void>=[]){
  let closing=false;
  const shutdown=async()=>{if(closing)return;closing=true;for(const h of hooks){try{await h();}catch{}}await new Promise<void>(res=>{let done=false;const fin=()=>{if(!done){done=true;clearTimeout(t);res();}};const t=setTimeout(()=>{try{server.closeAllConnections?.();}catch{}fin();},5000);server.close(fin);try{server.closeIdleConnections?.();}catch{}});};
  if(typeof process!=='undefined'&&typeof process.on==='function'){process.on('SIGTERM',()=>void shutdown());process.on('SIGINT',()=>void shutdown());}
  return{shutdown,isShuttingDown: () => closing};
}
export const defineTable=<TRecord extends Record<string,any>>(def:{name:string;primaryKey:keyof TRecord&string;schema:Schema<TRecord>;uniqueFields?:Array<keyof TRecord&string>;})=>def;
export function createRepository<TRecord extends Record<string,any>>(table:ReturnType<typeof defineTable<TRecord>>,options:{dialect?:'postgres'|'sqlite'}={}){
  const dialect=options.dialect??'postgres',rows=new Map<string,TRecord>();
  const q=(s:{f?:string;d?:'asc'|'desc';l?:number;o?:number}={})=>({
    orderBy:(f:keyof TRecord&string,d:'asc'|'desc'='asc')=>q({...s,f,d}),limit:(l:number)=>q({...s,l}),offset:(o:number)=>q({...s,o}),
    execute:()=>{let list=Array.from(rows.values());if(s.f){const m=s.d==='desc'?-1:1;list=[...list].sort((a,b)=>String(a[s.f!]??'').localeCompare(String(b[s.f!]??''))*m);}const st=s.o??0;return{rows:list.slice(st,s.l!==undefined?st+s.l:list.length),totalCount:list.length,dialect};},
  });
  return{table,insert:(input:unknown)=>{const p=table.schema.safeParse(input);if(!p.success)throw new Error(p.errors.map(e=>\`\${e.path}: \${e.message}\`).join('; '));const pk=String(p.data[table.primaryKey]);if(rows.has(pk))throw new Error(\`Duplicate key "\${pk}" in \${table.name}\`);rows.set(pk,{...p.data});return{...p.data};},findById:(id:string)=>rows.get(String(id))??null,count:()=>rows.size,clear:()=>rows.clear(),query:()=>q()};
}
export function createMigrationRunner<TContext=unknown>(ms:Array<{version:number;name:string;sqlUp:string;sqlDown:string;up:(ctx:TContext)=>Promise<void>|void;down:(ctx:TContext)=>Promise<void>|void;}>){
  const ord=[...ms].sort((a,b)=>a.version-b.version),app=new Set<number>();
  return{async migrateUp(ctx:TContext){for(const m of ord)if(!app.has(m.version)){await m.up(ctx);app.add(m.version);}return Array.from(app);},async rollback(steps=1,ctx?:TContext){const rev=[...ord].reverse().filter(m=>app.has(m.version)).slice(0,steps);for(const m of rev){await m.down(ctx as TContext);app.delete(m.version);}return rev.length;}};
}
export const definePolicy=(rules:Array<{id:string;role:string|'*';action:string|'*';resource:string|'*';effect?:'allow'|'deny';}>)=>({can(sub:{roles:string[]}|null,a:string,r:string){if(!sub)return{allowed:false,reason:'Unauthenticated'};const m=rules.filter(x=>(x.role==='*'||sub.roles.includes(x.role))&&(x.action==='*'||x.action===a)&&(x.resource==='*'||x.resource===r));if(m.some(x=>x.effect==='deny'))return{allowed:false,reason:'Denied'};return{allowed:m.length>0,reason:m.length>0?'Allowed':'No matching policy'};}});
export function createTestSuite(suiteName:string){const cases:Array<{name:string;fn:()=>Promise<void>|void}>=[];return{it:(name:string,fn:()=>Promise<void>|void)=>cases.push({name,fn}),async run(){let passed=0,failed=0;for(const c of cases){try{await c.fn();passed++;}catch(e){failed++;console.error(\`FAIL [\${suiteName}] \${c.name}:\`,e);}}return{suiteName,passed,failed,total:cases.length};}};}
export const expect=<T>(actual:T)=>({toBe(expected:T){if(!Object.is(actual,expected))throw new Error(\`Expected \${JSON.stringify(expected)}, received \${JSON.stringify(actual)}\`);}});
`;
}

export function generateProjectFiles(
  config: ResolvedValdevraConfig,
  extraFiles: GeneratedProjectFile[] = []
): GeneratedProjectFile[] {
  const packageJson = JSON.stringify(
    {
      name: config.appName,
      version: '1.0.0',
      private: true,
      type: 'module',
      engines: {
        node: '>=22.18.0',
      },
      imports: {
        '#valdevra/core': './src/lib/valdevra-core.ts',
      },
      scripts: {
        dev: 'node server.ts',
        start: 'node server.ts',
        typecheck: 'tsc --noEmit',
        test: 'node --test src/app.test.ts',
      },
      dependencies: {
        express: '^4.21.2',
        ...(config.plugins.realtime ? { ws: '^8.18.0' } : {}),
      },
      devDependencies: {
        '@types/express': '^4.17.21',
        '@types/node': '^22.14.0',
        ...(config.plugins.realtime ? { '@types/ws': '^8.18.0' } : {}),
        typescript: '^5.8.0',
      },
    },
    null,
    2
  );

  const mainTs = `import config from '../valdevra.config.ts';
import { createRouter, parseCookies } from './lib/valdevra-core.ts';
import { indexRoute } from './routes/index.ts';

export const router = createRouter([indexRoute]);
export { parseCookies };

console.log(\`[\${config.appName}] Valdevra.js Pro ready on target=\${config.target} port=\${config.port}\`);
`;

  const indexRouteTs = `import { defineRoute, signal, computed } from '../lib/valdevra-core.ts';

export const requestCount = signal(0);
export const doubledCount = computed(() => requestCount.get() * 2);

export const indexRoute = defineRoute({
  path: '/',
  meta: { title: ${sq(`${config.appName} — Home`)} },
  loader: async () => {
    requestCount.set((n) => n + 1);
    return {
      app: ${sq(config.appName)},
      target: ${sq(config.target)},
      requests: requestCount.peek(),
    };
  },
});
`;

  const healthRouteTs = `import { defineEndpoint, v } from '../../lib/valdevra-core.ts';

${
  config.plugins.validation
    ? `export const HealthResponse = v.object({
  ok: v.boolean(),
  target: v.string(),
  timestamp: v.string(),
});\n`
    : ''
}
export const healthEndpoint = defineEndpoint({
  id: 'getHealth',
  method: 'GET',
  path: '/api/health',
  summary: 'Runtime health check',
  ${config.plugins.validation ? 'responseSchema: HealthResponse,\n  ' : ''}handler: async () => ({
    ok: true,
    target: ${sq(config.target)},
    timestamp: new Date().toISOString(),
  }),
});
`;

  const workerTs = `import { createFetchHandler } from './lib/valdevra-core.ts';
import { healthEndpoint } from './routes/api/health.ts';

export const handleFetch = createFetchHandler({
  endpoints: [healthEndpoint],
});

export default {
  fetch: handleFetch,
};
`;

  const serverTs = `import http from 'node:http';
import express from 'express';
${config.plugins.realtime ? `import { WebSocketServer } from 'ws';\n` : ''}import config from './valdevra.config.ts';
import { attachGracefulShutdown } from './src/lib/valdevra-core.ts';
import { healthEndpoint } from './src/routes/api/health.ts';

const app = express();
app.use(express.json());

const server = http.createServer(app);
const shutdownHandle = attachGracefulShutdown(server, [
  () => console.log(\`[\${config.appName}] Drained active connections cleanly\`),
]);

app.get('/livez', (_req, res) => {
  res.setHeader('cache-control', 'no-store');
  res.json({ ok: true, status: 'alive', target: config.target });
});

app.get('/readyz', (_req, res) => {
  res.setHeader('cache-control', 'no-store');
  if (shutdownHandle.isShuttingDown()) {
    res.status(503).json({ ok: false, status: 'draining', target: config.target });
    return;
  }
  res.json({ ok: true, status: 'ready', target: config.target });
});

app.get(healthEndpoint.path, async (_req, res) => {
  if (shutdownHandle.isShuttingDown()) {
    res.setHeader('cache-control', 'no-store');
    res.status(503).json({ ok: false, status: 'draining', target: config.target });
    return;
  }
  const payload = await healthEndpoint.handler({ params: {}, query: {}, body: undefined });
  res.json(payload);
});

${
  config.plugins.realtime
    ? `const wss = new WebSocketServer({ server, path: '/ws/channels' });
wss.on('connection', (socket) => {
  socket.send(JSON.stringify({ type: 'channel:welcome', app: config.appName }));
});\n`
    : ''
}
server.listen(config.port, () => {
  console.log(\`[\${config.appName}] Running natively on Node.js (port \${config.port})\`);
});
`;

  const tsconfig = JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'bundler',
        allowImportingTsExtensions: true,
        strict: true,
        skipLibCheck: true,
        noEmit: true,
        paths: {
          '@valdevra/core': ['./src/lib/valdevra-core.ts'],
        },
      },
      include: ['src', 'server.ts', 'valdevra.config.ts'],
    },
    null,
    2
  );

  const readme = `# ${config.appName}

Built with **Valdevra.js Pro** (${config.target} runtime, ${config.routing} routing).
Includes a self-contained \`src/lib/valdevra-core.ts\` bundle so you can run offline without external framework packages.

## Quick Start (Node.js 22.18+)

\`\`\`bash
npm install
npm start
\`\`\`

## Run Tests Natively (Zero Build Tools)

\`\`\`bash
npm test
\`\`\`

## Edge Worker Entry

\`src/worker.ts\` exports a Web-standard \`fetch(request: Request): Promise<Response>\` handler for Cloudflare Workers, Deno Deploy, and Bun.
`;

  const envExample = `PORT=${config.port}
NODE_ENV=development
`;

  const appTestTs = `import test from 'node:test';
import assert from 'node:assert/strict';
import { createFetchHandler } from './lib/valdevra-core.ts';
import { healthEndpoint } from './routes/api/health.ts';

test(${sq(`${config.appName}: portable Edge Fetch and health endpoint work offline`)}, async () => {
  const handleFetch = createFetchHandler({ endpoints: [healthEndpoint] });
  const res = await handleFetch(new Request('http://localhost/api/health'));
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; target: string };
  assert.equal(body.ok, true);
  assert.equal(body.target, ${sq(config.target)});
});
`;

  const baseFiles: GeneratedProjectFile[] = [
    { path: 'valdevra.config.ts', content: generateConfigSource(config), language: 'typescript' },
    { path: 'package.json', content: packageJson + '\n', language: 'json' },
    { path: 'tsconfig.json', content: tsconfig + '\n', language: 'json' },
    { path: '.env.example', content: envExample, language: 'markdown' },
    { path: 'server.ts', content: serverTs, language: 'typescript' },
    { path: 'src/lib/valdevra-core.ts', content: buildLocalCoreBundleSource(), language: 'typescript' },
    { path: 'src/worker.ts', content: workerTs, language: 'typescript' },
    { path: config.entry, content: mainTs, language: 'typescript' },
    { path: 'src/routes/index.ts', content: indexRouteTs, language: 'typescript' },
    { path: 'src/routes/api/health.ts', content: healthRouteTs, language: 'typescript' },
    { path: 'src/app.test.ts', content: appTestTs, language: 'typescript' },
    { path: 'README.md', content: readme, language: 'markdown' },
  ];

  const byPath = new Map<string, GeneratedProjectFile>();
  for (const file of baseFiles) byPath.set(file.path, file);
  for (const extra of extraFiles) byPath.set(extra.path, extra);
  return Array.from(byPath.values());
}

// Pure TypeScript uncompressed ZIP archive builder with CRC-32
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZipArchive(files: Array<{ path: string; content: string }>): Uint8Array {
  if (files.length > 0xffff) {
    throw new RangeError('ZIP archive exceeds 65535 entry limit');
  }
  const encoder = utf8;
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    if (
      !file.path ||
      file.path.startsWith('/') ||
      /[\x00\\]/.test(file.path) ||
      file.path.split('/').some((seg) => seg === '..')
    ) {
      throw new Error(`Unsafe ZIP entry path: "${file.path}"`);
    }
    const nameBytes = encoder.encode(file.path);
    const dataBytes = encoder.encode(file.content);
    if (offset > 0xffffffff || dataBytes.length > 0xffffffff || nameBytes.length > 0xffff) {
      throw new RangeError(`ZIP entry "${file.path}" exceeds 32-bit archive limits`);
    }
    const crc = crc32(dataBytes);

    // Local file header (30 bytes + filename; Uint8Array is zero-initialized)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central directory header (46 bytes + filename; Uint8Array is zero-initialized)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((acc, part) => acc + part.length, 0);
  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const totalLength = offset + centralSize + endRecord.length;
  const archive = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of localParts) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  archive.set(endRecord, cursor);
  return archive;
}
