/**
 * Build a quoted "contains" pattern for a PostgREST `.or()` filter. Quoting keeps commas
 * and parentheses in the user's text from being parsed as filter syntax.
 */
export function buildSearchPattern(query) {
  const literal = query.replace(/[\\%_]/g, "\\$&");
  return `"%${literal.replace(/[\\"]/g, "\\$&")}%"`;
}
