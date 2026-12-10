/** A count and its noun, agreeing: "1 sounding", "3 soundings". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
