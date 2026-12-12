export type ServiceLifetime = 'singleton' | 'scoped' | 'transient';

export interface InjectionToken<T> {
  readonly id: symbol;
  readonly name: string;
  readonly _phantom?: T;
}

export class ValdevraDIError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValdevraDIError';
  }
}

export function createToken<T>(name: string): InjectionToken<T> {
  return {
    id: Symbol(name),
    name,
  };
}

export interface ServiceDescriptor<T = unknown> {
  token: InjectionToken<T>;
  lifetime: ServiceLifetime;
  dependencies: InjectionToken<unknown>[];
  factory: (...deps: any[]) => T;
  resolvedCount: number;
}

export interface ServiceGraphNode {
  name: string;
  lifetime: ServiceLifetime;
  dependencies: string[];
  resolvedCount: number;
}

export interface ServiceScope {
  resolve<T>(token: InjectionToken<T>): T;
  tryResolve<T>(token: InjectionToken<T>): T | undefined;
  clear(): void;
}

export function createContainer() {
  const registry = new Map<symbol, ServiceDescriptor<unknown>>();
  const singletons = new Map<symbol, unknown>();

  function register<T>(
    token: InjectionToken<T>,
    factory: (...deps: any[]) => T,
    options: {
      lifetime?: ServiceLifetime;
      dependencies?: InjectionToken<unknown>[];
    } = {}
  ) {
    registry.set(token.id, {
      token,
      lifetime: options.lifetime ?? 'singleton',
      dependencies: options.dependencies ?? [],
      factory,
      resolvedCount: 0,
    });
    singletons.delete(token.id);
    return container;
  }

  function registerValue<T>(token: InjectionToken<T>, value: T) {
    registry.set(token.id, {
      token,
      lifetime: 'singleton',
      dependencies: [],
      factory: () => value,
      resolvedCount: 1,
    });
    singletons.set(token.id, value);
    return container;
  }

  function resolveInternal<T>(
    token: InjectionToken<T>,
    scopedInstances: Map<symbol, unknown>,
    stack: string[]
  ): T {
    if (stack.includes(token.name)) {
      throw new ValdevraDIError(
        `Circular dependency detected: ${[...stack, token.name].join(' -> ')}`
      );
    }

    const descriptor = registry.get(token.id);
    if (!descriptor) {
      throw new ValdevraDIError(`Service "${token.name}" is not registered in container.`);
    }

    if (descriptor.lifetime === 'singleton' && singletons.has(token.id)) {
      return singletons.get(token.id) as T;
    }

    if (descriptor.lifetime === 'scoped' && scopedInstances.has(token.id)) {
      return scopedInstances.get(token.id) as T;
    }

    const nextStack = [...stack, token.name];
    const resolvedDeps = descriptor.dependencies.map((dep) =>
      resolveInternal(dep, scopedInstances, nextStack)
    );

    const instance = descriptor.factory(...resolvedDeps) as T;
    descriptor.resolvedCount += 1;

    if (descriptor.lifetime === 'singleton') {
      singletons.set(token.id, instance);
    } else if (descriptor.lifetime === 'scoped') {
      scopedInstances.set(token.id, instance);
    }

    return instance;
  }

  function resolve<T>(token: InjectionToken<T>): T {
    return resolveInternal(token, new Map(), []);
  }

  function tryResolve<T>(token: InjectionToken<T>): T | undefined {
    if (!registry.has(token.id)) return undefined;
    return resolve(token);
  }

  function createScope(): ServiceScope {
    const scopedInstances = new Map<symbol, unknown>();
    return {
      resolve: <T>(token: InjectionToken<T>) => resolveInternal(token, scopedInstances, []),
      tryResolve: <T>(token: InjectionToken<T>) =>
        registry.has(token.id) ? resolveInternal(token, scopedInstances, []) : undefined,
      clear: () => scopedInstances.clear(),
    };
  }

  function has<T>(token: InjectionToken<T>): boolean {
    return registry.has(token.id);
  }

  function validateGraph(): ServiceGraphNode[] {
    const visited = new Set<symbol>();
    const visiting = new Set<symbol>();

    function visit(id: symbol, chain: string[]) {
      if (visited.has(id)) return;
      const descriptor = registry.get(id);
      if (!descriptor) return;
      if (visiting.has(id)) {
        throw new ValdevraDIError(
          `Circular dependency detected: ${[...chain, descriptor.token.name].join(' -> ')}`
        );
      }
      visiting.add(id);
      for (const dep of descriptor.dependencies) {
        if (!registry.has(dep.id)) {
          throw new ValdevraDIError(
            `Service "${descriptor.token.name}" depends on unregistered service "${dep.name}".`
          );
        }
        if (visiting.has(dep.id)) {
          throw new ValdevraDIError(
            `Circular dependency detected: ${[...chain, descriptor.token.name, dep.name].join(' -> ')}`
          );
        }
        visit(dep.id, [...chain, descriptor.token.name]);
      }
      visiting.delete(id);
      visited.add(id);
    }

    for (const id of registry.keys()) {
      visit(id, []);
    }
    return inspectGraph();
  }

  async function dispose(): Promise<void> {
    const entries = Array.from(singletons.values()).reverse();
    for (const instance of entries) {
      if (
        typeof instance === 'object' &&
        instance !== null &&
        'dispose' in instance &&
        typeof (instance as { dispose?: unknown }).dispose === 'function'
      ) {
        await (instance as { dispose: () => Promise<void> | void }).dispose();
      }
    }
    singletons.clear();
  }

  function inspectGraph(): ServiceGraphNode[] {
    return Array.from(registry.values()).map((d) => ({
      name: d.token.name,
      lifetime: d.lifetime,
      dependencies: d.dependencies.map((dep) => dep.name),
      resolvedCount: d.resolvedCount,
    }));
  }

  const container = {
    register,
    registerValue,
    resolve,
    tryResolve,
    createScope,
    has,
    validateGraph,
    dispose,
    inspectGraph,
  };

  return container;
}
