export interface SeedConfig {
  adminEmail: string;
  adminPassword: string;
  bcryptRounds: number;
}

// SKELETON: copies the variables as they are. It checks nothing and normalises nothing.
// Replaced in the GREEN commit of the seed group.
export function parseSeedConfig(env: NodeJS.ProcessEnv): SeedConfig {
  return {
    adminEmail: env.ADMIN_EMAIL ?? '',
    adminPassword: env.ADMIN_PASSWORD ?? '',
    bcryptRounds: 12,
  };
}
