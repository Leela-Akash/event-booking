import type { SeedSummary } from './runSeed';

export interface CliDeps {
  /** Runs the seed with the given environment. */
  seed: (env: NodeJS.ProcessEnv) => Promise<SeedSummary>;
  log: (message: string) => void;
  error: (message: string) => void;
}

// SKELETON: always succeeds and prints nothing. Replaced in the GREEN commit of the seed group.
export async function runCli(env: NodeJS.ProcessEnv, deps: CliDeps): Promise<number> {
  void env;
  void deps;
  return 0;
}
