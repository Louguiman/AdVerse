import { readFileSync } from 'node:fs';

export interface SecretProvider {
  resolve(value: string): string | null;
}

export type SecretProviders = Record<string, SecretProvider>;

export interface SecretResolverOptions {
  env?: NodeJS.ProcessEnv;
  providers?: SecretProviders;
}

const ENV_NAME_PATTERN = /^[A-Z][A-Z0-9_]*$/;
const FILE_PATH_PATTERN = /^\/[A-Za-z0-9._/-]+$/;

const fileProvider: SecretProvider = {
  resolve(filePath) {
    if (!FILE_PATH_PATTERN.test(filePath) || filePath.split('/').includes('..')) return null;
    try {
      return readFileSync(filePath, 'utf8').trim() || null;
    } catch {
      return null;
    }
  },
};

export function createSecretResolver(options: SecretResolverOptions = {}): (ref: string) => string | null {
  const envProvider: SecretProvider = {
    resolve(name) {
      if (!ENV_NAME_PATTERN.test(name)) return null;
      return (options.env ?? process.env)[name]?.trim() || null;
    },
  };
  const providers: SecretProviders = {
    env: envProvider,
    file: fileProvider,
    ...options.providers,
  };
  return (ref: string) => {
    const separator = ref.indexOf(':');
    if (separator <= 0) return null;
    const scheme = ref.slice(0, separator);
    const value = ref.slice(separator + 1);
    const provider = Object.prototype.hasOwnProperty.call(providers, scheme) ? providers[scheme] : null;
    return provider ? provider.resolve(value) : null;
  };
}

export const resolveSecretRef = createSecretResolver();
