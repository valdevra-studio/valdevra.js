import { type Schema } from './validator.ts';

export class ValdevraEnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValdevraEnvError';
  }
}

function readRuntimeEnv(): Record<string, string | undefined> {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env ?? {};
}

export function defineEnv<S extends Record<string, Schema<unknown>>>(
  shape: S,
  source: Record<string, string | undefined> = readRuntimeEnv()
): { [K in keyof S]: S[K] extends Schema<infer T> ? T : never } {
  const result: Record<string, unknown> = {};
  const errors: string[] = [];

  for (const [key, schema] of Object.entries(shape)) {
    const raw = source[key];
    // Allow stringified numbers or booleans from process.env to coerce cleanly,
    // including when wrapped in .default(), .optional(), or .nullable()
    let candidate: unknown = raw;
    if (typeof raw === 'string') {
      const jsonType = schema.toJsonSchema().type;
      if ((jsonType === 'number' || jsonType === 'integer') && raw.trim() !== '' && !Number.isNaN(Number(raw))) {
        candidate = Number(raw);
      } else if (jsonType === 'boolean') {
        if (raw === 'true' || raw === '1') candidate = true;
        else if (raw === 'false' || raw === '0') candidate = false;
      }
    }

    const parsed = schema.safeParse(candidate, key);
    if (!parsed.success) {
      for (const issue of parsed.errors) {
        errors.push(`${key}: ${issue.message}`);
      }
    } else {
      result[key] = parsed.data;
    }
  }

  if (errors.length > 0) {
    throw new ValdevraEnvError(`Invalid environment configuration:\n  - ${errors.join('\n  - ')}`);
  }

  return result as { [K in keyof S]: S[K] extends Schema<infer T> ? T : never };
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  service: string;
  message: string;
  context?: Record<string, unknown>;
}

export interface LoggerOptions {
  service?: string;
  minLevel?: LogLevel;
  format?: 'json' | 'pretty';
  context?: Record<string, unknown>;
  sink?: (entry: StructuredLogEntry, formatted: string) => void;
}

export function createLogger(options: LoggerOptions = {}) {
  const service = options.service ?? 'valdevra';
  const minLevel = options.minLevel ?? 'info';
  const format = options.format ?? 'pretty';
  const baseContext = options.context ?? {};

  function emit(level: LogLevel, message: string, context?: Record<string, unknown>): StructuredLogEntry | null {
    if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[minLevel]) {
      return null;
    }
    const mergedContext =
      Object.keys(baseContext).length > 0 || (context && Object.keys(context).length > 0)
        ? { ...baseContext, ...context }
        : undefined;

    const entry: StructuredLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      service,
      message,
      ...(mergedContext ? { context: mergedContext } : {}),
    };

    const formatted =
      format === 'json'
        ? JSON.stringify(entry)
        : `[${entry.timestamp}] ${level.toUpperCase()} (${service}): ${message}${
            mergedContext ? ` ${JSON.stringify(mergedContext)}` : ''
          }`;

    if (options.sink) {
      options.sink(entry, formatted);
    } else if (level === 'error') {
      console.error(formatted);
    } else if (level === 'warn') {
      console.warn(formatted);
    } else {
      console.log(formatted);
    }

    return entry;
  }

  return {
    debug: (message: string, ctx?: Record<string, unknown>) => emit('debug', message, ctx),
    info: (message: string, ctx?: Record<string, unknown>) => emit('info', message, ctx),
    warn: (message: string, ctx?: Record<string, unknown>) => emit('warn', message, ctx),
    error: (message: string, ctx?: Record<string, unknown>) => emit('error', message, ctx),
    child: (extraContext: Record<string, unknown>) =>
      createLogger({
        service,
        minLevel,
        format,
        context: { ...baseContext, ...extraContext },
        sink: options.sink,
      }),
  };
}
