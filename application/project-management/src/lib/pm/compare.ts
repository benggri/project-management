const collator = new Intl.Collator("ko", { numeric: true });

export const compareIds = (a: string, b: string): number => collator.compare(a, b);
