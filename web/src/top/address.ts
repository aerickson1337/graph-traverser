// The address that links to this viewer start with.

/** The page with this after the #. A link from a frame that shows the canvas alone is to the whole viewer. */
export function address(hash: string) {
  const query = new URLSearchParams(location.search);
  query.delete('show');
  return `${location.origin}${location.pathname}${query.size ? `?${query}` : ''}#${hash}`;
}
