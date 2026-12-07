// Types for scripts/install.mjs, so TypeScript tests can import it.

export interface ParsedArgs {
  target: string | undefined;
  withMcp: boolean;
  dryRun: boolean;
  help: boolean;
}

export interface InstallOptions {
  target?: string | undefined;
  withMcp?: boolean;
  dryRun?: boolean;
}

export interface InstallResult {
  target: string;
  added: string[];
  upToDate: string[];
  differs: string[];
  keptOwn: string[];
  warnings: string[];
  withMcp: boolean;
  dryRun: boolean;
}

export interface CheckTargetOptions {
  withMcp?: boolean;
  differs?: string[];
}

export function parseArgs(argv: string[]): ParsedArgs;
export function checkTarget(
  targetAbs: string,
  options?: CheckTargetOptions,
): string[];
export function install(options: InstallOptions): InstallResult;
