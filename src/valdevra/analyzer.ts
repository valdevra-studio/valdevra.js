import { stripCommentsLexical } from './compiler.ts';
import { utf8 } from './runtimeInternals.ts';

export interface BundleModuleInput {
  name: string;
  code: string;
  imports: string[];
  sideEffects?: boolean;
}

export interface BundleModuleMetric {
  name: string;
  rawBytes: number;
  minifiedBytes: number;
  gzipEstimateBytes: number;
  reachable: boolean;
  imports: string[];
}

export interface BundleReport {
  entry: string;
  totalRawBytes: number;
  totalMinifiedBytes: number;
  totalGzipEstimateBytes: number;
  reachableModules: number;
  deadModules: number;
  treeShakenSavingsPct: number;
  modules: BundleModuleMetric[];
}

function stripCommentsAndWhitespace(source: string): string {
  return stripCommentsLexical(source).replace(/\s+/g, ' ').trim();
}

function utf8ByteLength(text: string): number {
  return utf8.encode(text).length;
}

export function analyzeBundle(
  entryModuleName: string,
  modules: BundleModuleInput[]
): BundleReport {
  const safeEntry = typeof entryModuleName === 'string' ? entryModuleName : '';
  const safeModules = Array.isArray(modules) ? modules : [];
  const byName = new Map<string, BundleModuleInput>();
  for (const mod of safeModules) {
    if (!mod || typeof mod !== 'object' || Array.isArray(mod)) continue;
    if (typeof mod.name !== 'string' || typeof mod.code !== 'string') continue;
    const safeImports = Array.isArray(mod.imports)
      ? mod.imports.filter((dep): dep is string => typeof dep === 'string')
      : [];
    byName.set(mod.name, {
      name: mod.name,
      code: mod.code,
      imports: safeImports,
      ...(mod.sideEffects === true ? { sideEffects: true } : {}),
    });
  }
  const uniqueModules = Array.from(byName.values());
  const reachable = new Set<string>();

  const queue: string[] = [];
  if (byName.has(safeEntry)) {
    queue.push(safeEntry);
  }
  // Side-effectful modules and their transitive dependencies stay reachable
  for (const mod of uniqueModules) {
    if (mod.sideEffects) {
      queue.push(mod.name);
    }
  }
  let cursor = 0;
  while (cursor < queue.length) {
    const current = queue[cursor++];
    if (reachable.has(current)) continue;
    reachable.add(current);
    const mod = byName.get(current);
    if (!mod) continue;
    for (const dep of mod.imports) {
      if (!reachable.has(dep) && byName.has(dep)) {
        queue.push(dep);
      }
    }
  }

  let totalRawBytes = 0;
  let totalMinifiedBytes = 0;
  let activeMinifiedBytes = 0;

  const analyzed: BundleModuleMetric[] = uniqueModules.map((mod) => {
    const rawBytes = utf8ByteLength(mod.code);
    const min = stripCommentsAndWhitespace(mod.code);
    const minifiedBytes = utf8ByteLength(min);
    const gzipEstimateBytes = minifiedBytes === 0 ? 0 : Math.max(24, Math.round(minifiedBytes * 0.42));
    const isReachable = reachable.has(mod.name);

    totalRawBytes += rawBytes;
    totalMinifiedBytes += minifiedBytes;
    if (isReachable) {
      activeMinifiedBytes += minifiedBytes;
    }

    return {
      name: mod.name,
      rawBytes,
      minifiedBytes,
      gzipEstimateBytes,
      reachable: isReachable,
      imports: [...mod.imports],
    };
  });

  const activeGzip = analyzed
    .filter((m) => m.reachable)
    .reduce((acc, m) => acc + m.gzipEstimateBytes, 0);

  const deadBytes = Math.max(0, totalMinifiedBytes - activeMinifiedBytes);
  const treeShakenSavingsPct =
    totalMinifiedBytes > 0 ? Number(((deadBytes / totalMinifiedBytes) * 100).toFixed(1)) : 0;

  return {
    entry: safeEntry,
    totalRawBytes,
    totalMinifiedBytes: activeMinifiedBytes,
    totalGzipEstimateBytes: activeGzip,
    reachableModules: analyzed.filter((m) => m.reachable).length,
    deadModules: analyzed.filter((m) => !m.reachable).length,
    treeShakenSavingsPct,
    modules: analyzed,
  };
}

export function getValdevraDefaultBundleReport(options: {
  includeRealtime?: boolean;
  includeOpenApi?: boolean;
  includeUnusedLegacy?: boolean;
} = {}): BundleReport {
  const opts =
    options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const entryImports = ['valdevra/signals', 'valdevra/router', 'valdevra/validator', 'valdevra/di'];
  if (opts.includeRealtime !== false) entryImports.push('valdevra/realtime');
  if (opts.includeOpenApi !== false) entryImports.push('valdevra/openapi');

  const modules: BundleModuleInput[] = [
    {
      name: 'src/main.ts',
      imports: entryImports,
      code: `import { signal, createRouter, v, createContainer } from '@valdevra/core'; export const app = createRouter([{ path: '/' }]);`,
    },
    {
      name: 'valdevra/signals',
      imports: [],
      code: `export function signal(v){let obs=new Set();return{get:()=>v,set:(n)=>{v=n;obs.forEach(f=>f())}};} export function computed(fn){return{get:fn};} export function batch(fn){return fn();}`,
    },
    {
      name: 'valdevra/router',
      imports: ['valdevra/signals'],
      code: `export function createRouter(routes){const map=new Map();return{match:(p)=>routes.find(r=>r.path===p),navigate:async(p)=>p};}`,
    },
    {
      name: 'valdevra/validator',
      imports: [],
      code: `export const v={string:()=>({safeParse:(x)=>typeof x==='string'?{success:true,data:x}:{success:false}}),number:()=>({safeParse:(x)=>typeof x==='number'?{success:true,data:x}:{success:false}}),object:(s)=>({safeParse:(x)=>({success:true,data:x})})};`,
    },
    {
      name: 'valdevra/di',
      imports: [],
      code: `export function createContainer(){const m=new Map();return{register:(k,f)=>m.set(k,f),resolve:(k)=>m.get(k)()};}`,
    },
    {
      name: 'valdevra/realtime',
      imports: ['valdevra/validator'],
      code: `export function createChannelClient(opts){let ws=null;return{connect:()=>{},publish:(room,evt)=>{},close:()=>{}};}`,
    },
    {
      name: 'valdevra/openapi',
      imports: ['valdevra/validator'],
      code: `export function generateOpenApiSpec(cfg){return{openapi:'3.1.0',info:{title:cfg.title,version:cfg.version},paths:{}};}`,
    },
  ];

  if (opts.includeUnusedLegacy) {
    modules.push({
      name: 'valdevra/legacy-xml-adapter',
      imports: [],
      code: `/* Deprecated XML adapter excluded by tree-shaking when unimported */ export function parseLegacyXml(xml){return xml.split('<').map(s=>s.trim()).filter(Boolean);}`.repeat(4),
    });
  }

  return analyzeBundle('src/main.ts', modules);
}
