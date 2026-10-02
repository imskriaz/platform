/** The notification transaction capability accepts this bounded SQL subset.
 * It is not a general SQL sandbox. PostgreSQL privileges and forced RLS remain
 * authoritative; executable packages require the documented trust boundary.
 * Host and child consume this exact policy, including qualified function names.
 */
export const PLUGIN_SQL_RELATIONS = Object.freeze(['channels', 'channel_meta']);
const FUNCTIONS = Object.freeze({
  floor: 'pg_catalog', extract: 'pg_catalog', clock_timestamp: 'pg_catalog', now: 'pg_catalog',
  jsonb_build_object: 'pg_catalog', unnest: 'pg_catalog', hashtextextended: 'pg_catalog',
  // Transaction-scoped locks release on commit/rollback and inherit the host lock timeout.
  pg_advisory_xact_lock: 'pg_catalog',
  network_ancestor_chain: 'public', effective_network_plugin_status: 'public',
});
const TYPES = new Set(['bigint', 'integer', 'int', 'int8', 'int4', 'text', 'boolean', 'bool',
  'numeric', 'decimal', 'jsonb', 'uuid', 'timestamptz', 'timestamp']);
const TYPE_NAMES = Object.freeze({ bigint: 'int8', integer: 'int4', int: 'int4', boolean: 'bool', decimal: 'numeric' });
const STRING_PREDECESSORS = new Set(['select', 'where', 'and', 'or', 'not', 'when', 'then', 'else',
  'like', 'ilike', 'is', 'distinct', 'from', 'returning', 'by', 'interval']);
const OPERATORS = new Set(['->>', '->', '::', '<=', '>=', '<>', '!=', '=', '<', '>', '+', '-', '*', '/', '%', '~']);
const SYNTAX_PARENS = new Set(['as', 'materialized', 'select', 'where', 'and', 'or', 'not', 'in',
  'any', 'all', 'exists', 'when', 'then', 'else', 'on', 'values', 'conflict', 'filter']);
const FORBIDDEN = new Set(['copy', 'create', 'alter', 'drop', 'grant', 'revoke', 'vacuum', 'truncate',
  'call', 'reset', 'discard', 'begin', 'commit', 'rollback', 'savepoint', 'release', 'recursive',
  'prepare', 'execute', 'deallocate', 'listen', 'notify', 'unlisten', 'merge']);
const END_FROM = new Set(['where', 'group', 'order', 'limit', 'offset', 'having', 'returning',
  'union', 'except', 'intersect', 'for', 'set', 'values']);

function tokenize(sql) {
  if (typeof sql !== 'string' || sql.length === 0 || Buffer.byteLength(sql, 'utf8') > 16384) return;
  const tokens = [];
  let index = 0, depth = 0;
  while (index < sql.length) {
    if (tokens.length >= 4096) return;
    const start = index, character = sql[index];
    if (/\s/u.test(character)) { index += 1; continue; }
    if (sql.startsWith('--', index)) {
      index = sql.indexOf('\n', index + 2); if (index < 0) break; continue;
    }
    if (sql.startsWith('/*', index)) {
      index += 2; let nesting = 1;
      while (index < sql.length && nesting) {
        if (sql.startsWith('/*', index)) { if (++nesting > 8) return; index += 2; }
        else if (sql.startsWith('*/', index)) { nesting -= 1; index += 2; }
        else index += 1;
      }
      if (nesting) return; continue;
    }
    if (character === "'" || character === '"') {
      const quote = character; let value = ''; index += 1; let closed = false;
      while (index < sql.length) {
        const next = sql[index++];
        // Do not support E/U& escape syntax, dollar quoting or legacy backslash strings.
        if (next === '\\' || next === '\0') return;
        if (next !== quote) { value += next; continue; }
        if (sql[index] === quote) { value += quote; index += 1; continue; }
        closed = true; break;
      }
      if (!closed || (quote === '"' && !/^[a-z_][a-z0-9_]*$/u.test(value))) return;
      tokens.push({ kind: quote === '"' ? 'word' : 'literal', value, quoted: quote === '"', string: quote === "'", start, end: index, depth }); continue;
    }
    const word = /^[A-Za-z_][A-Za-z0-9_]*/u.exec(sql.slice(index));
    if (word) { index += word[0].length; tokens.push({ kind: 'word', value: word[0].toLowerCase(), start, end: index, depth }); continue; }
    const parameter = /^\$[1-9][0-9]*/u.exec(sql.slice(index));
    if (parameter) { index += parameter[0].length; tokens.push({ kind: 'parameter', value: parameter[0], start, end: index, depth }); continue; }
    const numeric = /^(?:[0-9]+(?:\.[0-9]+)?)/u.exec(sql.slice(index));
    if (numeric) { index += numeric[0].length; tokens.push({ kind: 'literal', value: numeric[0], start, end: index, depth }); continue; }
    const operator = /^(?:::|[~!@#%^&|`?+*/<>=-]+|[(),.\[\]])/u.exec(sql.slice(index));
    if (!operator) return;
    index += operator[0].length;
    const value = operator[0];
    if (!OPERATORS.has(value) && !/^[(),.\[\]]$/u.test(value)) return;
    if (value === ')') { if (--depth < 0) return; }
    tokens.push({ kind: 'symbol', value, start, end: index, depth });
    if (value === '(' && ++depth > 32) return;
    if (tokens.length > 4096) return;
  }
  return depth === 0 && tokens.length > 0 ? tokens : undefined;
}

function inspect(sql, allowedRelations) {
  const tokens = tokenize(sql);
  if (!tokens || !Array.isArray(allowedRelations) || allowedRelations.some(name => !PLUGIN_SQL_RELATIONS.includes(name))
    || !['select', 'with', 'insert', 'update', 'delete'].includes(tokens[0].value)) return;
  const ctes = new Set();
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.kind === 'word' && tokens[index + 1]?.value === 'as'
      && (tokens[index + 2]?.value === '(' || (tokens[index + 2]?.value === 'materialized' && tokens[index + 3]?.value === '('))
      && ['with', ','].includes(tokens[index - 1]?.value)) ctes.add(token.value);
  }
  const replacements = [], targetNames = new Set(), fromStates = new Map();
  const relation = (index, columnList = false) => {
    const first = tokens[index];
    if (!first || first.value === '(' || first.kind !== 'word') return true;
    let name = first.value, nameIndex = index;
    if (tokens[index + 1]?.value === '.') {
      if (tokens[index + 2]?.kind !== 'word') return false;
      if (tokens[index + 3]?.value === '(' && FUNCTIONS[tokens[index + 2].value] === name) return true;
      if (name !== 'public') return false;
      nameIndex += 2; name = tokens[nameIndex].value;
    }
    if (tokens[nameIndex + 1]?.value === '(' && Object.hasOwn(FUNCTIONS, name)) return true;
    if (tokens[nameIndex + 1]?.value === '(' && !columnList) return false;
    if (!allowedRelations.includes(name) && !ctes.has(name)) return false;
    targetNames.add(nameIndex); return true;
  };
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index], next = tokens[index + 1], previous = tokens[index - 1];
    if (token.kind === 'word' && FORBIDDEN.has(token.value)) return;
    // PostgreSQL also invokes type input functions through `type 'literal'`.
    if (token.kind === 'word' && next?.string
      && (token.quoted || !STRING_PREDECESSORS.has(token.value) || previous?.value === '.')) return;
    if (token.value === '::') {
      let typeIndex = index + 1;
      if (tokens[typeIndex]?.value === 'pg_catalog' && tokens[typeIndex + 1]?.value === '.') typeIndex += 2;
      if (!TYPES.has(tokens[typeIndex]?.value)) return;
      if (tokens[typeIndex + 1]?.value === '.') return;
      if (typeIndex === index + 1) replacements.push({ start: tokens[typeIndex].start, end: tokens[typeIndex].end,
        value: `pg_catalog.${TYPE_NAMES[tokens[typeIndex].value] ?? tokens[typeIndex].value}` });
    }
    if (token.value === 'cast' && next?.value === '(') return;
    if (token.value === ')') {
      for (const depth of fromStates.keys()) if (depth > token.depth) fromStates.delete(depth);
    }
    if (token.kind === 'word' && END_FROM.has(token.value)) fromStates.delete(token.depth);
    if (token.kind === 'word' && (['from', 'join', 'using', 'into', 'table'].includes(token.value)
      || (token.value === 'update' && next?.value !== 'set'))) {
      if (!relation(index + 1, token.value === 'into')) return;
      if (['from', 'join', 'using'].includes(token.value)) fromStates.set(token.depth, true);
    }
    if (token.value === ',' && fromStates.has(token.depth) && !relation(index + 1)) return;
    if (token.kind !== 'word' || next?.value !== '(') continue;
    if (targetNames.has(index)
      || (!token.quoted && previous?.value !== '.' && SYNTAX_PARENS.has(token.value))
      || (previous?.kind === 'word' && previous.value === 'as' && !previous.quoted)) continue;
    const schema = FUNCTIONS[token.value];
    if (!schema) return;
    if (previous?.value === '.') {
      if (tokens[index - 2]?.value !== schema || tokens[index - 3]?.value === '.') return;
    } else if (token.value !== 'extract') {
      // EXTRACT is SQL syntax; every executable function uses an exact schema.
      replacements.push({ start: token.start, end: token.end, value: `${schema}.${token.value}` });
    }
  }
  return replacements;
}

export function isAllowedPluginSql(sql, allowedRelations = PLUGIN_SQL_RELATIONS) {
  return inspect(sql, allowedRelations) !== undefined;
}

/** Qualify registered function calls before the host executes the validated query. */
export function preparePluginSql(sql, allowedRelations = PLUGIN_SQL_RELATIONS) {
  const replacements = inspect(sql, allowedRelations);
  if (!replacements) throw new Error('The Plugin SQL query is unavailable.');
  let result = sql;
  for (const replacement of replacements.reverse()) {
    result = `${result.slice(0, replacement.start)}${replacement.value}${result.slice(replacement.end)}`;
  }
  return result;
}
