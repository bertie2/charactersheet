import { writable } from 'svelte/store';

export type PrintMode = 'current' | 'modifiable';

/** Set while a print-only copy of the sheet is mounted; null otherwise. */
export const printMode = writable<PrintMode | null>(null);
