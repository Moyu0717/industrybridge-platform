/* IndustryBridge · trial: a small in-memory stand-in for the database's REST address.
 * The pages and the agents ask for data the way they always do (supabase-js and the agents' REST client build the
 * same URLs), and this file answers from the sample tables instead of the server. It covers the part of the PostgREST
 * grammar the site uses: select with embedded tables, aliases and JSON paths, filters, or(), order, limit, count,
 * insert, upsert, update, delete, and rpc.
 *
 * schema = { tables: { name: { cols: {col: type}, defaults: {col: [kind, value]}, uniques: [[col, …]], pk: [col, …] } },
 *            fks: [[table, col, refTable, refCol]] }
 */

export class RestError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code || 'PGRST'; }
}

export const uuid = () => (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

/* ---------------- parsing ---------------- */

/** Splits on commas that are not inside brackets or quotes. */
export function splitTop(s) {
  const out = [];
  let depth = 0, quoted = false, cur = '';
  for (const ch of s) {
    if (ch === '"') quoted = !quoted;
    if (!quoted) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out.map(x => x.trim()).filter(Boolean);
}

/** "id,name,teams(team_name),lead:profiles!host_id(full_name),draft->plan->>name" → a list of columns and embeds. */
export function parseSelect(sel) {
  return splitTop(sel || '*').map(part => {
    const m = part.match(/^(?:([\w]+):(?!:))?([^()]+?)\((.*)\)$/s);
    if (m) {
      const [table, ...hints] = m[2].split('!');
      return { embed: table, alias: m[1] || table, inner: hints.includes('inner'), hint: hints.find(h => h !== 'inner' && h !== 'left') || null, items: parseSelect(m[3]) };
    }
    const a = part.match(/^(?:([\w]+):(?!:))?(.+?)(?:::(\w+))?$/);
    const path = a[2].split(/->>?/);
    const text = /->>[^>]*$/.test(a[2]);
    return { col: path[0], path: path.slice(1), text, alias: a[1] || path[path.length - 1] };
  });
}

const unquote = v => /^".*"$/s.test(v) ? v.slice(1, -1).replace(/\\(.)/g, '$1') : v;

/** "eq.5" / "not.is.null" / "in.(a,b)" → { op, val, not } */
function parseOp(raw) {
  let not = false, s = raw;
  if (s.startsWith('not.')) { not = true; s = s.slice(4); }
  const i = s.indexOf('.');
  const op = s.slice(0, i), v = s.slice(i + 1);
  if (op === 'in') return { op, not, val: splitTop(v.replace(/^\(|\)$/g, '')).map(unquote) };
  return { op, not, val: v };
}

const num = v => v !== null && v !== '' && !isNaN(Number(v));
function compare(a, b, type) {
  if (/^(timestamp|date)/.test(type || '')) return Date.parse(a) - Date.parse(b);
  if (num(a) && num(b)) return Number(a) - Number(b);
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}
const like = (v, p, i) => new RegExp('^' + p.split(/[*%]/).map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/_/g, '.')).join('.*') + '$', i ? 'is' : 's').test(String(v));

function test(v, f, type) {
  const { op, val } = f;
  let r;
  if (op === 'is') r = val === 'null' ? v == null : val === 'true' ? v === true : val === 'false' ? v === false : v == null;
  else if (op === 'cs') r = Array.isArray(v) && splitTop(val.replace(/^\{|\}$/g, '')).map(unquote).every(x => v.map(String).includes(x));
  else if (op === 'ov') r = Array.isArray(v) && splitTop(val.replace(/^\{|\}$/g, '')).map(unquote).some(x => v.map(String).includes(x));
  else if (v == null) return false;   // like SQL: a comparison with null is never true, with or without not
  else if (op === 'in') r = val.includes(String(v));
  else if (op === 'like' || op === 'ilike') r = like(v, val, op === 'ilike');
  else {
    const c = compare(v, val, type);
    r = { eq: c === 0, neq: c !== 0, gt: c > 0, gte: c >= 0, lt: c < 0, lte: c <= 0 }[op];
    if (r === undefined) throw new RestError(400, `The trial does not know the filter "${op}".`);
  }
  return f.not ? !r : r;
}

/** or=(a.eq.1,and(b.gt.2,c.is.null)) → a function of the row */
function logic(kind, body, typeOf) {
  const parts = splitTop(body.replace(/^\(|\)$/g, '')).map(p => {
    const g = p.match(/^(not\.)?(and|or)\((.*)\)$/s);
    if (g) { const f = logic(g[2], g[3], typeOf); return g[1] ? r => !f(r) : f; }
    const i = p.indexOf('.');
    const col = p.slice(0, i), f = parseOp(p.slice(i + 1));
    return r => test(r[col], f, typeOf(col));
  });
  return kind === 'or' ? r => parts.some(f => f(r)) : r => parts.every(f => f(r));
}

/* ---------------- the store ---------------- */

/**
 * store: { get(table) → rows[], touch(table) } (engine.js keeps it in step with localStorage).
 * hooks: { onWrite(table, op, row, before) } runs after each changed row (the database's triggers).
 */
export function createRest({ schema, store, rpc = {}, hooks = {} }) {
  const T = name => {
    const t = schema.tables[name];
    if (!t) throw new RestError(404, `The trial has no table "${name}".`, '42P01');
    return t;
  };
  const colOf = (table, col) => {
    if (!(col in T(table).cols)) throw new RestError(400, `column ${table}.${col} does not exist`, '42703');
    return T(table).cols[col];
  };

  /** How `from` reaches `to`: { many, get(row) → rows } */
  function relation(from, e) {
    const to = e.embed, hint = e.hint;
    const fits = (t, c) => !hint || hint === c || hint === `${t}_${c}_fkey` || hint === to;
    const out = schema.fks.filter(k => k[0] === from && k[2] === to && fits(k[0], k[1]));
    const back = schema.fks.filter(k => k[0] === to && k[2] === from && fits(k[0], k[1]));
    if (out.length + back.length === 0) throw new RestError(400, `Could not find a relationship between '${from}' and '${to}' in the schema cache`, 'PGRST200');
    if (out.length + back.length > 1) throw new RestError(300, `Could not embed because more than one relationship was found for '${from}' and '${to}'`, 'PGRST201');
    const [t, c, , rc] = out[0] || back[0];
    if (out.length) return { many: false, get: row => row[c] == null ? [] : store.get(to).filter(x => x[rc] === row[c]) };
    const one = T(t).uniques.some(u => u.length === 1 && u[0] === c);
    return { many: !one, get: row => store.get(to).filter(x => x[c] === row[rc]) };
  }

  function shape(table, row, items, sub) {
    const out = {};
    for (const it of items) {
      if (it.embed) {
        const rel = relation(table, it), child = sub[it.alias] || sub[it.embed] || {};
        let rows = rel.get(row).filter(r => (child.filters || []).every(f => f(r)));
        rows = rows.map(r => shape(it.embed, r, it.items, child.sub || {})).filter(Boolean);
        if (it.inner && !rows.length) return null;
        out[it.alias] = rel.many ? rows : rows[0] || null;
      } else if (it.col === '*') Object.assign(out, structuredClone(row));
      else {
        colOf(table, it.col);
        let v = row[it.col] === undefined ? null : row[it.col];
        for (const p of it.path) v = v == null ? null : v[p] === undefined ? null : v[p];
        out[it.alias] = it.text && v !== null && typeof v !== 'string' ? JSON.stringify(v) : structuredClone(v);
      }
    }
    return out;
  }

  const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);
  /** Filters of the query, split into the table's own and those of each embedded table. */
  function filtersOf(table, q) {
    const own = [], sub = {};
    for (const [k, raw] of q) {
      if (RESERVED.has(k)) continue;
      if (k === 'or' || k === 'and') { own.push(logic(k, raw, c => colOf(table, c))); continue; }
      const dot = k.indexOf('.');
      if (dot > 0) {
        const e = k.slice(0, dot), col = k.slice(dot + 1);
        sub[e] ??= { filters: [], sub: {} };
        if (RESERVED.has(col)) continue;
        const f = parseOp(raw);
        sub[e].filters.push(r => test(r[col], f, null));
        continue;
      }
      const type = colOf(table, k.split('->')[0]), f = parseOp(raw);
      own.push(r => test(r[k], f, type));
    }
    return { own, sub };
  }

  function sortRows(table, rows, order) {
    const keys = splitTop(order).map(o => {
      const [col, ...m] = o.split('.');
      const desc = m.includes('desc');
      return { col, desc, nullsFirst: m.includes('nullsfirst') || (desc && !m.includes('nullslast')), type: T(table).cols[col] };
    });
    return [...rows].sort((a, b) => {
      for (const k of keys) {
        const x = a[k.col], y = b[k.col];
        if (x == null && y == null) continue;
        if (x == null) return k.nullsFirst ? -1 : 1;
        if (y == null) return k.nullsFirst ? 1 : -1;
        const c = compare(x, y, k.type);
        if (c) return k.desc ? -c : c;
      }
      return 0;
    });
  }

  const value = d => d[0] === 'uuid' ? uuid() : d[0] === 'now' ? new Date().toISOString() : d[0] === 'today' ? new Date().toISOString().slice(0, 10) : structuredClone(d[1]);
  function complete(table, row) {
    const t = T(table), out = {};
    for (const c of Object.keys(row)) colOf(table, c);
    for (const c of Object.keys(t.cols)) out[c] = row[c] !== undefined ? row[c] : t.defaults[c] ? value(t.defaults[c]) : null;
    return out;
  }
  const same = (a, b, cols) => cols.every(c => a[c] != null && a[c] === b[c]);

  function write(table, op, row, before) {
    if (table === 'scores') row.total = ['innovation', 'creativity', 'functionality'].reduce((s, c) => s + (Number(row[c]) || 0), 0);
    if (op === 'UPDATE' && 'updated_at' in T(table).cols) row.updated_at = new Date().toISOString();
    store.touch(table);
    hooks.onWrite && hooks.onWrite(table, op, row, before);
  }

  const api = {
    select(table, query) { return api.handle('GET', `${table}?${query}`, {}, null).body; },
    insert(table, rows, { conflict = null, ignore = false, merge = false } = {}) {
      T(table);
      const done = [], list = [].concat(rows);
      for (const r of list) {
        const row = complete(table, r), all = store.get(table);
        const keys = conflict ? [conflict] : [T(table).pk, ...T(table).uniques];
        const hit = all.find(x => keys.some(k => k.length && same(x, row, k)));
        if (hit && merge) {
          const before = structuredClone(hit);
          Object.assign(hit, structuredClone(r));
          write(table, 'UPDATE', hit, before); done.push(hit);
        } else if (hit && ignore) continue;
        else if (hit) throw new RestError(409, `duplicate key value violates a unique rule on ${table}`, '23505');
        else { all.push(row); write(table, 'INSERT', row, null); done.push(row); }
      }
      return done;
    },
    update(table, match, patch) {
      for (const c of Object.keys(patch)) colOf(table, c);
      const hit = store.get(table).filter(match);
      for (const row of hit) { const before = structuredClone(row); Object.assign(row, structuredClone(patch)); write(table, 'UPDATE', row, before); }
      return hit;
    },
    remove(table, match) {
      const all = store.get(table), hit = all.filter(match);
      for (const row of hit) { all.splice(all.indexOf(row), 1); write(table, 'DELETE', row, row); }
      // rows that belong to a deleted row go with it
      for (const row of hit) for (const [t, c, rt, rc] of schema.fks) if (rt === table && t !== table && store.get(t).some(x => x[c] === row[rc])) {
        if (T(t).cascade && T(t).cascade.includes(c)) api.remove(t, x => x[c] === row[rc]);
      }
      return hit;
    },

    /** One request: → { status, body, headers }. path is what follows /rest/v1/. */
    handle(method, path, headers, body) {
      const [p, qs = ''] = path.split(/\?(.*)/s);
      const q = [...new URLSearchParams(qs)];
      const get = k => (q.find(x => x[0] === k) || [])[1];
      const prefer = headers.prefer || '';
      const single = /vnd\.pgrst\.object/.test(headers.accept || '');
      const answer = (rows, status = 200, total = rows.length) => {
        if (single && rows.length !== 1) {
          throw Object.assign(new RestError(406, 'JSON object requested, multiple (or no) rows returned', 'PGRST116'), { details: `The result contains ${rows.length} rows` });
        }
        return { status, body: single ? rows[0] : rows, headers: { 'content-range': rows.length ? `0-${rows.length - 1}/${total}` : `*/${total}` } };
      };
      if (p.startsWith('rpc/')) {
        const fn = rpc[p.slice(4)];
        if (!fn) throw new RestError(404, `This button is not part of the trial (${p.slice(4)}).`, 'PGRST202');
        const out = fn(body || Object.fromEntries(q));
        return out instanceof Promise ? out.then(b => ({ status: 200, body: b === undefined ? null : b, headers: {} })) : { status: 200, body: out === undefined ? null : out, headers: {} };
      }
      const table = p, items = parseSelect(get('select'));
      T(table);
      const { own, sub } = filtersOf(table, q);
      const match = r => own.every(f => f(r));
      const show = rows => rows.map(r => shape(table, r, items, sub)).filter(Boolean);
      const back = /return=representation/.test(prefer);
      if (method === 'GET' || method === 'HEAD') {
        let rows = store.get(table).filter(match);
        if (get('order')) rows = sortRows(table, rows, get('order'));
        let out = show(rows);
        const total = out.length, off = Number(get('offset')) || 0;
        out = out.slice(off, get('limit') != null ? off + Number(get('limit')) : undefined);
        const a = answer(out, 200, total);
        return method === 'HEAD' ? { ...a, body: null } : a;
      }
      let rows;
      if (method === 'POST') {
        rows = api.insert(table, body, {
          conflict: get('on_conflict') ? get('on_conflict').split(',') : null,
          merge: /resolution=merge-duplicates/.test(prefer), ignore: /resolution=ignore-duplicates/.test(prefer),
        });
      } else if (method === 'PATCH') rows = api.update(table, match, body);
      else if (method === 'DELETE') rows = api.remove(table, match);
      else throw new RestError(405, 'Not supported in the trial.');
      return back ? answer(show(rows), method === 'POST' ? 201 : 200) : { status: method === 'POST' ? 201 : 204, body: null, headers: {} };
    },
  };
  return api;
}
