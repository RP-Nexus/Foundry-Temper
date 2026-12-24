// Only what this module touches; the real types come from Foundry at runtime.
declare const Hooks: {
  once(event: string, fn: (...args: any[]) => void): void;
  on(event: string, fn: (...args: any[]) => void): void;
  callAll(event: string, ...args: unknown[]): void;
};
declare const game: any;
declare const foundry: any;
declare const ui: any;
declare const CONFIG: any;
