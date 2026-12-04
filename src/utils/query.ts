export function queryRows<T>(
  source: T[],
  options: { query: string; filter: string; page: number; size: number; text: (item: T) => string; status?: (item: T) => string; compare?: (a: T, b: T) => number; where?: (item: T) => boolean },
): { items: T[]; total: number; pages: number } {
  const keyword = options.query.trim().toLocaleLowerCase('vi');
  const matches = source.filter((item) =>
    options.text(item).toLocaleLowerCase('vi').includes(keyword)
      && (options.filter === 'ALL' || options.status?.(item) === options.filter)
      && (!options.where || options.where(item)),
  );
  if (options.compare) matches.sort(options.compare);
  const pages = Math.max(1, Math.ceil(matches.length / options.size));
  const page = Math.min(Math.max(1, options.page), pages);
  return { items: matches.slice((page - 1) * options.size, page * options.size), total: matches.length, pages };
}
