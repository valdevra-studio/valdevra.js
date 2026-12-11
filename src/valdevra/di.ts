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

  function createScope(): ServiceScope {
    const scopedInstances = new Map<symbol, unknown>();
    return {
      resolve: <T>(token: InjectionToken<T>) => resolveInternal(token, scopedInstances, []),
      clear: () => scopedInstances.clear(),
    };
  }

  function has<T>(token: InjectionToken<T>): boolean {
    return registry.has(token.id);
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
    createScope,
    has,
    inspectGraph,
  };

  return container;
}
