// Ambient declarations so the build does not depend on @types/node being
// installed (Render's production install can skip devDependencies, which is
// where @types/node normally lives). Only the Node globals actually used by
// the code are declared here.

declare const process: {
  env: Record<string, string | undefined>;
  argv: string[];
  exit(code?: number): never;
  platform: string;
};

export {};
