// cobgl: a COBOL compiler whose object computer is your GPU.
//
//   fixed-format COBOL --read--> lines --COPY--> tokens --parse--> tree --+--> GLSL ES 3.00
//                                                                         +--> JavaScript
//                                                                         +--> C (a CPU, bytes, the C library)
//
// The contract, which is also what GnuCOBOL sees if you CALL the same program
// once per pixel:
//
//   LOCAL-STORAGE    is born fresh on every CALL, so it is per-pixel state.
//   WORKING-STORAGE  outlives a CALL. On a GPU that means a texture that keeps
//                    each pixel's items for the next frame, which the page has
//                    to provide (memory: true, see stage.js). Without it,
//                    WORKING-STORAGE is read-only.
//   LINKAGE          an 01 with OCCURS is a texture (one texel per innermost
//                    element, up to four fields each). 01 PIXEL is the
//                    fragment coordinate. An 01 the program writes to is its
//                    output colour. Every other item is a uniform.
//   CALL "NAME"      links another COBOL program into this one. BY REFERENCE
//                    means what it says: the callee works on the caller's
//                    storage, with nothing copied.
//
// Anything outside the subset is a loud error with a line number, never
// silently wrong code.

import { RESERVED } from './reserved.js';
import { LIBRARY } from './library.js';

export class CobolError extends Error {
  constructor(message, token) {
    super(message);
    this.line = token?.line ?? 0;
    this.file = token?.file ?? '';
  }
}

/* ------------------------------------------------------------------ reader */

// Columns 1-6 are a sequence number, 7 is the indicator, 8-72 is the program,
// 73-80 name the deck. Text past column 72 does not exist.
// A - in column 7 continues the line before. A literal that line leaves open runs to column 72, spaces and
// all, and goes on after the quote that starts this line; anything else goes on from this line's first
// character.
export function readFixed(source, file) {
  const out = [];
  // The quote a line leaves open, if it does, outside a *> comment.
  const open = text => {
    let q = '';
    for (let k = 0; k < text.length; k++) {
      if (q) { if (text[k] === q) q = text[k + 1] === q ? (k++, q) : ''; }
      else if (text[k] === '"' || text[k] === "'") q = text[k];
      else if (text.startsWith('*>', k)) return '';
    }
    return q;
  };
  source.split(/\r?\n/).forEach((raw, i) => {
    const ind = raw[6] ?? ' ', at = { line: i + 1, file };
    if (ind === '*' || ind === '/' || raw.trim() === '') return;
    if (ind === '-') {
      const last = out.at(-1), rest = raw.slice(7, 72), from = rest.search(/\S/);
      if (!last) throw new CobolError('A - in column 7 continues the line before, and there is none.', at);
      if (from < 0) return;
      const q = open(last.text);
      if (q) {
        if (rest[from] !== q) throw new CobolError(`The line before leaves a literal open, so this one has to go on with ${q}.`, at);
        last.text = last.text.padEnd(65) + rest.slice(from + 1);
      } else last.text = last.text.replace(/\s+$/, '') + rest.slice(from);
      return;
    }
    if (ind !== ' ') throw new CobolError(`Column 7 holds "${ind}". Only a blank, *, / or - is supported there.`, at);
    out.push({ ...at, text: raw.slice(7, 72) });
  });
  for (const l of out) {
    let text = l.text;
    for (let k = 0, q = ''; k < text.length; k++) {      // *> starts a comment, outside a literal
      if (q) { if (text[k] === q) q = ''; }
      else if (text[k] === '"' || text[k] === "'") q = text[k];
      else if (text.startsWith('*>', k)) { text = text.slice(0, k); break; }
    }
    l.text = text;
  }
  return out;
}

const TOKEN = /\s+|==|[Xx]"[0-9A-Fa-f]*"|[Xx]'[0-9A-Fa-f]*'|"(?:[^"]|"")*"|'(?:[^']|'')*'|\*\*|<=|>=|<>|\d+\.\d+(?![\w-])|(?<![\w)])\.\d+(?![\w-])|\d+(?![\w-])|[A-Za-z0-9]+(?:-+[A-Za-z0-9]+)*|[-+*/=<>():.,;$]/y;

function lex(lines) {
  const toks = [];
  for (const { text, line, file } of lines) {
    let pos = 0, space = true;
    while (pos < text.length) {
      TOKEN.lastIndex = pos;
      const m = TOKEN.exec(text);
      if (!m) throw new CobolError(`I can't read "${text.slice(pos, pos + 12).trim()}".`, { line, file });
      const t = m[0];
      if (/^\s/.test(t)) { space = true; pos = TOKEN.lastIndex; continue; }
      const hex = /^[Xx]["']/.test(t);
      const kind = /^(\d+(\.\d+)?|\.\d+)$/.test(t) ? 'num' : hex || t[0] === '"' || t[0] === "'" ? 'str' : /^[A-Za-z0-9]/.test(t) ? 'word' : 'punct';
      // Commas and semicolons are noise in COBOL, except between arguments,
      // where the parser asks whether one was there.
      if (t === ',' || t === ';') { if (toks.length) toks.at(-1).comma = true; }
      else {
        const tok = { kind, t: kind === 'word' ? t.toUpperCase() : t, line, file, col: pos + 8, space };
        // A literal's bytes, one character per byte. X"0D0A" is two of them.
        if (kind === 'str') {
          if (hex) {
            const h = t.slice(2, -1);
            if (h.length % 2) throw new CobolError(`${t} has an odd number of hex digits.`, { line, file });
            tok.v = h.replace(/../g, b => String.fromCharCode(parseInt(b, 16)));
          } else tok.v = t.slice(1, -1).replaceAll(t[0] + t[0], t[0]);
          if ([...tok.v].some(ch => ch.charCodeAt(0) > 255)) throw new CobolError(`${t} holds a character that isn't one byte. Write it in X"..." instead.`, { line, file });
        }
        toks.push(tok);
      }
      pos = TOKEN.lastIndex; space = false;
    }
    // GnuCOBOL drops a comma at the end of a line, so MIN(A,  with  - B)  under it
    // is A - B. test/language.cob holds us to it.
    if (/,\s*$/.test(text) && toks.length) toks.at(-1).comma = false;
  }
  return toks;
}

// COPY name [REPLACING ==a== BY ==b== ...].
function expand(source, file, books, used, depth = 0) {
  if (depth > 8) throw new CobolError('COPY goes more than eight deep. Is a copybook copying itself?', { line: 1, file });
  const toks = lex(readFixed(source, file));
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.t !== 'COPY' || t.kind !== 'word') { out.push(t); continue; }
    const name = toks[++i]?.t.replace(/"/g, '');
    if (!(name in books)) throw new CobolError(`There is no copybook called ${name}.`, t);
    const pairs = [];
    const pseudo = () => {
      if (toks[i]?.t !== '==') throw new CobolError('REPLACING needs ==pseudo-text==.', toks[i] ?? t);
      const a = [];
      for (i++; toks[i] && toks[i].t !== '=='; i++) a.push(toks[i]);
      i++;
      return a;
    };
    i++;
    if (toks[i]?.t === 'REPLACING') {
      i++;
      while (toks[i]?.t === '==') {
        const from = pseudo();
        if (toks[i]?.t !== 'BY') throw new CobolError('REPLACING ==this== needs BY ==that==.', toks[i] ?? t);
        i++;
        pairs.push([from, pseudo()]);
      }
    }
    if (toks[i]?.t !== '.') throw new CobolError(`COPY ${name} needs a period.`, toks[i] ?? t);
    used.set(name, books[name]);
    const body = expand(books[name], name, books, used, depth + 1);
    for (let j = 0; j < body.length;) {
      const hit = pairs.find(([from]) => from.every((f, k) => body[j + k]?.t === f.t));
      if (hit) {
        hit[1].forEach((r, k) => out.push({ ...r, line: body[j].line, file: body[j].file, space: k ? r.space : body[j].space }));
        j += hit[0].length;
      } else out.push(body[j++]);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ parser */

const VERBS = new Set(['MOVE', 'COMPUTE', 'ADD', 'SUBTRACT', 'MULTIPLY', 'DIVIDE', 'IF', 'EVALUATE', 'PERFORM',
  'SET', 'INITIALIZE', 'CONTINUE', 'EXIT', 'GOBACK', 'CALL', 'DISPLAY', 'STOP', 'INSPECT']);
const FUNCS = { SIN: 1, COS: 1, TAN: 1, ASIN: 1, ACOS: 1, ATAN: 1, SQRT: 1, ABS: 1, EXP: 1, LOG: 1, INTEGER: 1,
  'INTEGER-PART': 1, 'FRACTION-PART': 1, SIGN: 1, ORD: 1, LENGTH: 1, MOD: 2, REM: 2, MIN: 0, MAX: 0, PI: -1, E: -1 };
const FIGURATIVE = { ZERO: 0, ZEROS: 0, ZEROES: 0 };
// The figurative constants that are text: as many of the byte as the field holds.
const FIG_TEXT = { SPACE: ' ', SPACES: ' ', 'LOW-VALUE': '\0', 'LOW-VALUES': '\0', 'HIGH-VALUE': '\xff', 'HIGH-VALUES': '\xff',
  QUOTE: '"', QUOTES: '"' };
// USAGE words for binary integers: bytes and whether they are signed.
const BINARY = { 'BINARY-CHAR': 1, 'BINARY-SHORT': 2, 'BINARY-LONG': 4, 'BINARY-DOUBLE': 8 };
const DATA_WORDS = ['PIC', 'PICTURE', 'COMP-1', 'COMP-2', 'COMP-5', 'COMP', 'COMPUTATIONAL', 'BINARY', 'VALUE', 'OCCURS', 'USAGE',
  'VALUES', 'REDEFINES', 'IS', 'EXTERNAL', 'ANY', 'DISPLAY', 'COMP-3', 'PACKED-DECIMAL', ...Object.keys(BINARY)];

/* An edited picture, such as ZZ,ZZ9.99-, $$$,$$9.99 or 9(3)CR: text that a number is written into to be
 * shown. Each character is a digit (9), a digit that is a space while every digit on its left is zero (Z),
 * or a star (*), the point, a character put in (, B 0 /), or a sign or a currency sign, which two or more
 * in a row make float up to the first digit that isn't zero. V is a point that takes no room. */
function edited(pic, tok, ps) {
  const mask = pic.replace(/(.)\((\d+)\)/g, (_, ch, n) => ch.repeat(+n)), pos = [];
  const bad = why => ps.fail(`PIC ${pic}: ${why}`, tok);
  let body = mask, tail = '';
  if (/(CR|DB)$/.test(body)) { tail = body.slice(-2); body = body.slice(0, -2); }
  if (/[+-]$/.test(body) && body.length > 1 && !/^[+-]{2}/.test(body.slice(-2))) { tail = body.at(-1); body = body.slice(0, -1); }
  const floating = ['$', '+', '-'].find(ch => body.split(ch).length > 2);
  let first = true, point = false, star = false;
  for (const ch of body) {
    if (ch === 'V') { if (point) bad('it has two points.'); point = true; pos.push({ k: 'v' }); continue; }
    if (ch === '.') { if (point) bad('it has two points.'); point = true; pos.push({ k: 'point' }); continue; }
    if (ch === floating) { pos.push({ k: first ? 'float0' : 'float', ch, frac: point }); first = false; continue; }
    if (ch === '9') pos.push({ k: 'digit', frac: point });
    else if (ch === 'Z' || ch === '*') { pos.push({ k: 'sup', frac: point }); if (ch === '*') star = true; }
    else if (',B0/'.includes(ch)) pos.push({ k: 'ins', ch: ch === 'B' ? ' ' : ch });
    else if (ch === '$') pos.push({ k: 'char', ch });
    else if (ch === '+' || ch === '-') pos.push({ k: 'sign', ch });
    else bad(`${ch} can't go there.`);
  }
  if (pos.some(p => p.k === 'float' && p.frac)) bad('a floating sign stops at the point.');
  if (tail) pos.push({ k: 'sign', ch: tail });
  // Each digit's place: 10^k of the number with as many decimals as the picture has.
  const digits = pos.filter(p => ['digit', 'sup', 'float'].includes(p.k));
  digits.forEach((p, i) => { p.w = digits.length - 1 - i; });
  if (digits.length > 9) bad('a GPU writes nine digits at most.');
  return { mask, pos: pos.filter(p => p.k !== 'v'), digits: digits.length, scale: digits.filter(p => p.frac).length, star, blank: !digits.some(p => p.k === 'digit') };
}

class Parser {
  constructor(toks, eofLine, file) {
    this.toks = toks; this.i = 0;
    this.eof = { kind: 'eof', t: '', line: eofLine, file };
    this.items = new Map();      // name -> [symbol]
    this.conds = new Map();      // level 88
    this.consts = new Map();     // level 78
    this.roots = [];
    this.all = [];               // every item, in order
    this.paras = new Map();
    this.copied = 0;
  }
  get p() { return this.toks[this.i] ?? this.eof; }
  at(...w) { return this.p.kind !== 'str' && w.includes(this.p.t); }
  peek(n = 1) { return this.toks[this.i + n] ?? this.eof; }
  next() { return this.toks[this.i++] ?? this.eof; }
  eat(...w) { if (this.at(...w)) return this.next(); return null; }
  need(w, why = '') {
    if (this.at(w)) return this.next();
    throw new CobolError(`Expected ${w}${why ? ' ' + why : ''} but found ${this.p.t || 'the end of the program'}.`, this.p);
  }
  fail(msg, tok = this.p) { throw new CobolError(msg, tok); }

  program() {
    this.need('IDENTIFICATION'); this.need('DIVISION'); this.need('.');
    this.need('PROGRAM-ID'); this.need('.');
    const name = this.next().t; let initial = false;
    if (!this.at('.')) { this.eat('IS'); initial = !!this.eat('INITIAL'); this.eat('PROGRAM'); }
    this.need('.');
    // AUTHOR, REMARKS and the ENVIRONMENT are for the reader.
    while (!this.at('DATA', 'PROCEDURE') || this.peek().t !== 'DIVISION') {
      if (this.p.kind === 'eof') this.fail('This program has no PROCEDURE DIVISION.');
      this.next();
    }
    if (this.eat('DATA')) {
      this.need('DIVISION'); this.need('.');
      while (this.at('WORKING-STORAGE', 'LOCAL-STORAGE', 'LINKAGE')) {
        const section = this.next().t; this.need('SECTION'); this.need('.');
        this.data(section);
      }
    }
    this.need('PROCEDURE'); this.need('DIVISION');
    const using = [];
    if (this.eat('USING')) while (!this.at('.')) using.push(this.next().t);
    this.need('.');
    let first = null;
    while (this.p.kind !== 'eof') {
      const t = this.next();
      if (t.kind !== 'word' || VERBS.has(t.t)) this.fail(`Expected a paragraph name but found ${t.t}.`, t);
      if (this.eat('SECTION')) { this.need('.'); continue; }
      this.need('.', `after the paragraph name ${t.t}`);
      if (RESERVED.has(t.t)) this.fail(`${t.t} is a reserved word. COBOL has ${RESERVED.size} of them.`, t);
      if (this.paras.has(t.t)) this.fail(`There are two paragraphs called ${t.t}.`, t);
      const body = [];
      while (this.p.kind !== 'eof' && !this.isPara()) {
        if (this.eat('.')) continue;
        body.push(this.statement());
      }
      this.paras.set(t.t, { name: t.t, body, tok: t });
      first ??= t.t;
    }
    if (!first) this.fail('The PROCEDURE DIVISION has no paragraphs.');
    return { name, using, first, initial };
  }
  isPara() { return this.p.kind === 'word' && !VERBS.has(this.p.t) && (this.peek().t === '.' || this.peek().t === 'SECTION'); }

  /* ---- DATA DIVISION */
  data(section) {
    let stack = [];
    while (this.p.kind === 'num' || /^\d\d$/.test(this.p.t)) {
      const lt = this.next(), level = +lt.t;
      const nt = this.p;
      let name = 'FILLER';
      if (this.p.kind === 'word' && !this.at(...DATA_WORDS)) name = this.next().t;
      if (name !== 'FILLER' && RESERVED.has(name)) this.fail(`${name} is a reserved word. COBOL has ${RESERVED.size} of them.`, nt);
      if (level === 88) {
        const owner = stack.at(-1);
        this.eat('VALUE', 'VALUES'); this.eat('IS', 'ARE');
        const ranges = [];
        while (!this.at('.')) {
          const lo = this.literal(); let hi = null;
          if (this.eat('THRU', 'THROUGH')) hi = this.literal();
          ranges.push([lo, hi]);
        }
        this.need('.');
        if (!owner) this.fail(`Condition ${name} has no item above it.`, nt);
        this.conds.set(name, { owner, ranges, name });
        (owner.conds ??= []).push(ranges);
        continue;
      }
      if (level === 78) {
        this.need('VALUE'); this.eat('IS');
        this.consts.set(name, { ...this.literal(), name });
        this.need('.');
        continue;
      }
      const it = { ps: this, name, level, section, kids: [], parent: null, occurs: 0, type: null, value: null, tok: nt, written: false, read: false };
      while (!this.at('.')) {
        const c = this.next();
        if (c.t === 'USAGE' || c.t === 'IS') continue;
        if (c.t === 'PIC' || c.t === 'PICTURE') {
          this.eat('IS');
          // A picture is everything up to a space: a comma in it is noise to the lexer, and a full stop
          // is the end of the entry only when what follows it is apart.
          let pic = this.next().t;
          while (!this.p.space && this.p.kind !== 'eof' && !(this.at('.') && (this.peek().space || this.peek().kind === 'eof'))) pic += (this.toks[this.i - 1].comma ? ',' : '') + this.next().t;
          if (this.toks[this.i - 1].comma && !this.p.space) pic += ',';
          it.pic = pic; it.picTok = c;
          const count = p => [...p.matchAll(/([X9])(?:\((\d+)\))?/g)].reduce((n, m) => n + (m[2] ? +m[2] : 1), 0);
          if (/^S?(9(\(\d+\))?)+$/.test(pic)) { it.type = 'int'; it.digits = count(pic); it.signed = pic[0] === 'S'; }
          else if (/^S?(9(\(\d+\))?)*V(9(\(\d+\))?)+$/.test(pic)) {
            // Fixed-point: the digits are kept as a whole number, and the V says how many of them are decimals.
            const [whole, part] = pic.split('V');
            it.type = 'int'; it.digits = count(whole) + count(part); it.scale = count(part); it.signed = pic[0] === 'S';
          }
          else if (/^(X(\(\d+\))?)+$/.test(pic)) { it.type = 'alnum'; it.bytes = count(pic); }
          else if (/^[9Z*,.\/B0V$+-]+(\(\d+\)[9Z*,.\/B0$+-]*)*(CR|DB)?$/.test(pic) && /[9Z*$+-]/.test(pic)) { it.edit = edited(pic, c, this); it.type = 'alnum'; it.bytes = it.edit.pos.length + it.edit.pos.filter(p => p.ch === 'CR' || p.ch === 'DB').length; }
          else this.fail(`PIC ${pic} isn't supported. cobgl has integers (PIC S9(n)), decimals (PIC S9(n)V9(n)), floats (COMP-1, COMP-2), text (PIC X(n)) and numbers edited for showing (PIC ZZ,ZZ9.99-).`, c);
        } else if (c.t === 'COMP-1' || c.t === 'COMP-2') { it.type = 'float'; it.usage = c.t; it.bytes = c.t === 'COMP-1' ? 4 : 8; }
        else if (c.t === 'COMP-5') { it.type ??= 'int'; it.usage = 'COMP-5'; }
        else if (c.t === 'COMP-3' || c.t === 'PACKED-DECIMAL') { it.type ??= 'int'; it.usage = 'COMP-3'; }
        else if (c.t === 'DISPLAY') it.usage = 'DISPLAY';
        else if (c.t === 'EXTERNAL') {
          if (level !== 1) this.fail('Only an 01 can be EXTERNAL.', c);
          if (section !== 'WORKING-STORAGE') this.fail(`${name} is EXTERNAL, so it belongs in WORKING-STORAGE.`, c);
          it.external = true;
        } else if (c.t === 'ANY') {
          this.need('LENGTH');
          if (level !== 1 || section !== 'LINKAGE' || it.type !== 'alnum') this.fail('ANY LENGTH is for an 01 PIC X in the LINKAGE SECTION.', c);
          it.any = true;
        }
        else if (c.t === 'COMP' || c.t === 'COMPUTATIONAL' || c.t === 'BINARY') { it.type ??= 'int'; it.usage = 'COMP'; }
        else if (c.t in BINARY) {
          it.type = 'int'; it.usage = c.t; it.bytes = BINARY[c.t]; it.signed = true;
          if (this.eat('UNSIGNED')) it.signed = false; else this.eat('SIGNED');
        }
        else if (c.t === 'VALUE') {
          this.eat('IS');
          const from = this.p; it.value = this.literal();
          const to = this.toks[this.i - 1];
          if (from.line === to.line) it.valueAt = { line: from.line, col: from.col, length: to.col + to.t.length - from.col, file: from.file, literal: to.kind === 'num' };
        }
        else if (c.t === 'OCCURS') { it.occurs = +this.constInt(); this.eat('TIMES'); }
        else if (c.t === 'REDEFINES') {
          it.redefines = this.next();
        }
        else this.fail(`${c.t} isn't supported in the DATA DIVISION.`, c);
      }
      this.need('.');
      while (stack.length && stack.at(-1).level >= level) stack.pop();
      if (level !== 1 && level !== 77 && !stack.length) this.fail(`Level ${lt.t} has no group above it.`, lt);
      it.parent = stack.at(-1) ?? null;
      if (it.parent) it.parent.kids.push(it); else this.roots.push(it);
      stack.push(it);
      if (name !== 'FILLER') { if (!this.items.has(name)) this.items.set(name, []); this.items.get(name).push(it); }
      this.all.push(it);
      if (it.redefines) {
        // It shares the storage of the item before it at the same level.
        const sibs = it.parent ? it.parent.kids : this.roots, prev = sibs.slice(0, -1).reverse().find(x => !x.redefines);
        if (!prev || prev.name !== it.redefines.t) this.fail(`${name} REDEFINES ${it.redefines.t}, which isn't the item before it at level ${lt.t}.`, it.redefines);
        it.redefines = prev;
      }
    }
  }
  literal() {
    let sign = 1;
    if (this.eat('-')) sign = -1; else this.eat('+');
    const t = this.next();
    if (t.kind === 'word' && t.t in FIGURATIVE) return { k: 'num', v: 0, int: true, fig: '0' };
    if (sign === 1 && t.kind === 'word' && t.t in FIG_TEXT) return { k: 'str', v: FIG_TEXT[t.t], fig: FIG_TEXT[t.t], tok: t };
    if (sign === 1 && t.kind === 'str') return { k: 'str', v: t.v, tok: t };
    if (t.kind === 'word' && this.consts.has(t.t)) { const c = this.consts.get(t.t); return { ...c, v: sign * c.v }; }
    if (t.kind !== 'num') this.fail(`Expected a number but found ${t.t}.`, t);
    return { k: 'num', v: sign * +t.t, int: !t.t.includes('.'), src: t.t };
  }
  constInt() { const l = this.literal(); if (!l.int) this.fail('Expected a whole number.'); return l.v; }

  /* ---- references */
  lookup(name, quals, tok) {
    let c = this.items.get(name) ?? [];
    for (const q of quals) c = c.filter(s => { for (let a = s.parent; a; a = a.parent) if (a.name === q) return true; return false; });
    if (!c.length) this.fail(`${[name, ...quals].join(' OF ')} is not defined.`, tok);
    if (c.length > 1) this.fail(`${name} is ambiguous. Say which one with OF.`, tok);
    return c[0];
  }
  ref() {
    const tok = this.next();
    if (tok.kind !== 'word') this.fail(`Expected a data name but found ${tok.t || 'the end of the program'}.`, tok);
    if (this.consts.has(tok.t)) return { ...this.consts.get(tok.t), k: 'const', tok };
    const quals = [];
    while (this.at('OF', 'IN')) { this.next(); quals.push(this.next().t); }
    const sym = this.lookup(tok.t, quals, tok);
    let subs = [], rm = null;
    // NAME(subscripts), then NAME(...)(start:length), which picks bytes out.
    const refmod = () => {
      const start = this.expr(); this.need(':');
      const len = this.at(')') ? null : this.expr();
      this.need(')');
      return { start, len };
    };
    if (this.at('(')) {
      // A comma is only a space in COBOL, so NAME, (X) is a subscript here too.
      this.next();
      const first = this.at(')') ? null : this.expr();
      if (first && this.at(':')) { this.next(); rm = this.refmodFrom(first); }
      else {
        if (first) subs.push(first);
        while (!this.at(')')) subs.push(this.expr());
        this.need(')');
        if (this.at('(')) { this.next(); rm = refmod(); }
      }
    }
    const dims = this.dims(sym);
    if (subs.length !== dims.length) this.fail(dims.length ? `${tok.t} needs ${dims.length} subscript${dims.length === 1 ? '' : 's'}, not ${subs.length}.` : `${tok.t} is not a table, so it can't be followed by a parenthesis.`, tok);
    return { k: 'ref', sym, subs, tok, rm };
  }
  refmodFrom(start) {
    // The colon is already eaten.
    const len = this.at(')') ? null : this.expr();
    this.need(')');
    return { start, len };
  }
  dims(s) { return dimsOf(s); }

  /* ---- expressions */
  expr() {
    let a = this.term();
    // MAX(A, -1) is two arguments, MAX(A -1 ...) is a subtraction.
    while (this.at('+', '-') && !this.toks[this.i - 1]?.comma) { const op = this.next().t; a = { k: 'bin', op, a, b: this.term() }; }
    return a;
  }
  term() {
    let a = this.power();
    while (this.at('*', '/')) { const op = this.next().t; a = { k: 'bin', op, a, b: this.power() }; }
    return a;
  }
  power() {
    const a = this.unary();
    if (this.eat('**')) return { k: 'bin', op: '**', a, b: this.unary() };
    return a;
  }
  unary() {
    if (this.eat('-')) return { k: 'neg', a: this.unary() };
    this.eat('+');
    return this.atom();
  }
  atom() {
    const t = this.p;
    if (t.kind === 'num') { this.next(); return { k: 'num', v: +t.t, int: !t.t.includes('.'), tok: t, src: t.t }; }
    if (this.eat('(')) { const e = this.expr(); this.need(')'); return { k: 'paren', a: e }; }
    if (t.kind === 'word' && t.t in FIGURATIVE) { this.next(); return { k: 'num', v: 0, int: true, fig: '0' }; }
    if (t.kind === 'str') { this.next(); return { k: 'str', v: t.v, tok: t }; }
    if (t.kind === 'word' && t.t in FIG_TEXT) { this.next(); return { k: 'str', v: FIG_TEXT[t.t], fig: FIG_TEXT[t.t], tok: t }; }
    if (this.eat('FUNCTION')) {
      const f = this.next();
      if (!(f.t in FUNCS)) this.fail(`FUNCTION ${f.t} isn't supported.`, f);
      const n = FUNCS[f.t], args = [];
      if (n >= 0) {
        this.need('(', `after FUNCTION ${f.t}`);
        while (!this.at(')')) args.push(this.expr());
        this.need(')');
        if (n ? args.length !== n : args.length < 2) this.fail(`FUNCTION ${f.t} takes ${n || 'at least 2'} argument${n === 1 ? '' : 's'}, not ${args.length}. A comma at the end of a line doesn't count, so start the next one with 0.0 if it begins with a minus.`, f);
      }
      return { k: 'fn', f: f.t, args };
    }
    if (t.kind === 'word' && !VERBS.has(t.t)) return this.ref();
    this.fail(`Expected a value but found ${t.t || 'the end of the program'}.`, t);
  }

  /* ---- conditions, abbreviations included: IF A > 1 AND < 5 OR = 9 */
  cond() { this.subj = null; this.rel = null; return this.or(); }
  or() { let a = this.and(); while (this.eat('OR')) a = { k: 'or', a, b: this.and() }; return a; }
  and() { let a = this.not(); while (this.eat('AND')) a = { k: 'and', a, b: this.not() }; return a; }
  not() {
    if (this.at('NOT') && !this.isRel(this.peek())) { this.next(); return { k: 'not', a: this.not() }; }
    return this.simple();
  }
  isRel(t) { return t.kind !== 'str' && ['=', '<', '>', '<=', '>=', '<>', 'IS', 'GREATER', 'LESS', 'EQUAL'].includes(t.t); }
  simple() {
    if (this.p.kind === 'word' && this.conds.has(this.p.t)) {
      const tok = this.next(), c = this.conds.get(tok.t);
      const subs = [];
      if (this.eat('(')) { while (!this.at(')')) subs.push(this.expr()); this.need(')'); }
      return { k: 'cond88', c, ref: { k: 'ref', sym: c.owner, subs, tok } };
    }
    if (this.isRel(this.p) || this.at('NOT')) {
      if (!this.subj) this.fail('This comparison has nothing on its left.');
      return this.relation(this.subj);
    }
    if (this.at('(')) {           // a parenthesis may hold a condition or a value
      const save = this.i;
      try {
        this.next(); const c = this.or(); this.need(')');
        if (!this.isRel(this.p) && !this.at('+', '-', '*', '/', '**')) return c;
      } catch (e) { if (!(e instanceof CobolError)) throw e; }
      this.i = save;
    }
    const a = this.expr();
    if (!this.isRel(this.p) && !this.at('NOT', 'POSITIVE', 'NEGATIVE', 'ZERO')) {
      if (this.subj && this.rel) return { k: 'rel', op: this.rel, a: this.subj, b: a };
      this.fail('Expected a comparison such as = or >.');
    }
    this.subj = a;
    return this.relation(a);
  }
  relation(a) {
    this.eat('IS');
    const neg = !!this.eat('NOT');
    const sign = this.eat('POSITIVE', 'NEGATIVE', 'ZERO');
    let r;
    if (sign) r = { k: 'rel', op: { POSITIVE: '>', NEGATIVE: '<', ZERO: '==' }[sign.t], a, b: { k: 'num', v: 0, int: true } };
    else {
      const t = this.next(); let op;
      if (t.t === 'GREATER') { this.eat('THAN'); op = '>'; if (this.eat('OR')) { this.need('EQUAL'); this.eat('TO'); op = '>='; } }
      else if (t.t === 'LESS') { this.eat('THAN'); op = '<'; if (this.eat('OR')) { this.need('EQUAL'); this.eat('TO'); op = '<='; } }
      else if (t.t === 'EQUAL') { this.eat('TO'); op = '=='; }
      else op = { '=': '==', '<': '<', '>': '>', '<=': '<=', '>=': '>=', '<>': '!=' }[t.t];
      if (!op) this.fail(`Expected a comparison but found ${t.t}.`, t);
      if (neg) op = { '==': '!=', '<': '>=', '>': '<=', '<=': '>', '>=': '<', '!=': '==' }[op];
      this.rel = op;
      r = { k: 'rel', op, a, b: this.expr() };
      return r;
    }
    return neg ? { k: 'not', a: r } : r;
  }

  /* ---- statements */
  block(...ends) {
    const b = [];
    while (!this.at(...ends)) {
      if (this.at('.') || this.p.kind === 'eof') this.fail(`Expected ${ends.join(' or ')} before the period.`);
      b.push(this.statement());
    }
    return b;
  }
  targets(end) {
    const r = [];
    while (this.p.kind === 'word' && !VERBS.has(this.p.t) && !this.at(...end)) {
      const t = this.ref(); t.rounded = !!this.eat('ROUNDED'); r.push(t);
    }
    if (!r.length) this.fail('Expected somewhere to put the result.');
    return r;
  }
  statement() {
    const t = this.p;
    if (!VERBS.has(t.t)) this.fail(`Expected a statement but found ${t.t || 'the end of the program'}.`);
    this.next();
    const s = { tok: t };
    const stop = ['END-COMPUTE', 'END-ADD', 'END-SUBTRACT', 'END-MULTIPLY', 'END-DIVIDE', 'END-IF', 'END-PERFORM', 'END-EVALUATE', 'ELSE', 'WHEN', 'GIVING', 'TO', 'FROM', 'BY', 'UNTIL', 'END-CALL'];
    switch (t.t) {
      case 'COMPUTE': {
        const to = this.targets(stop); this.need('=');
        const e = this.expr(); this.eat('END-COMPUTE');
        return { ...s, k: 'set', to, e };
      }
      case 'MOVE': {
        if (this.eat('CORRESPONDING', 'CORR')) { const a = this.ref(); this.need('TO'); return { ...s, k: 'corr', op: 'MOVE', a, to: this.targets(stop) }; }
        const e = this.literalOrRef(); this.need('TO');
        return { ...s, k: 'move', e, to: this.targets(stop) };
      }
      case 'ADD': case 'SUBTRACT': {
        const op = t.t === 'ADD' ? '+' : '-', link = t.t === 'ADD' ? 'TO' : 'FROM';
        if (this.eat('CORRESPONDING', 'CORR')) { const a = this.ref(); this.need(link); const to = this.targets(stop); this.eat('END-' + t.t); return { ...s, k: 'corr', op, a, to }; }
        let sum = this.literalOrRef();
        while (!this.at(link, 'GIVING')) sum = { k: 'bin', op: '+', a: sum, b: this.literalOrRef() };
        let r;
        if (this.eat('GIVING')) r = { ...s, k: 'set', to: this.targets(stop), e: sum };
        else {
          this.need(link);
          const save = this.i, first = this.literalOrRef();
          if (this.eat('GIVING')) r = { ...s, k: 'set', to: this.targets(stop), e: { k: 'bin', op, a: first, b: sum } };
          else { this.i = save; r = { ...s, k: 'acc', op, to: this.targets(stop), e: sum }; }
        }
        this.eat('END-' + t.t);
        return r;
      }
      case 'MULTIPLY': {
        const a = this.literalOrRef(); this.need('BY');
        const save = this.i, b = this.literalOrRef(); let r;
        if (this.eat('GIVING')) r = { ...s, k: 'set', to: this.targets(stop), e: { k: 'bin', op: '*', a, b } };
        else { this.i = save; r = { ...s, k: 'acc', op: '*', to: this.targets(stop), e: a }; }
        this.eat('END-MULTIPLY');
        return r;
      }
      case 'DIVIDE': {
        const a = this.literalOrRef(); let r;
        if (this.eat('BY')) { const b = this.literalOrRef(); this.need('GIVING'); r = { ...s, k: 'set', to: this.targets(stop), e: { k: 'bin', op: '/', a, b } }; }
        else {
          this.need('INTO'); const save = this.i, b = this.literalOrRef();
          if (this.eat('GIVING')) r = { ...s, k: 'set', to: this.targets(stop), e: { k: 'bin', op: '/', a: b, b: a } };
          else { this.i = save; r = { ...s, k: 'acc', op: '/', to: this.targets(stop), e: a }; }
        }
        this.eat('END-DIVIDE');
        return r;
      }
      case 'IF': {
        const c = this.cond(); this.eat('THEN');
        const then = this.block('ELSE', 'END-IF');
        const other = this.eat('ELSE') ? this.block('END-IF') : null;
        this.need('END-IF');
        return { ...s, k: 'if', c, then, other };
      }
      case 'EVALUATE': {
        const truth = !!this.eat('TRUE');
        const subject = truth ? null : this.expr();
        const arms = []; let other = null;
        while (this.at('WHEN')) {
          const cs = [];
          let isOther = false;
          while (this.eat('WHEN')) {
            if (this.eat('OTHER')) { isOther = true; continue; }
            if (truth) cs.push(this.cond());
            else {
              const lo = this.expr();
              cs.push(this.eat('THRU', 'THROUGH')
                ? { k: 'and', a: { k: 'rel', op: '>=', a: subject, b: lo }, b: { k: 'rel', op: '<=', a: subject, b: this.expr() } }
                : { k: 'rel', op: '==', a: subject, b: lo });
            }
          }
          const body = this.block('WHEN', 'END-EVALUATE');
          if (isOther) other = body; else arms.push({ c: cs.reduce((a, b) => ({ k: 'or', a, b })), body });
        }
        this.need('END-EVALUATE');
        if (!arms.length) this.fail('This EVALUATE has no WHEN.', t);
        return { ...s, k: 'evaluate', arms, other };
      }
      case 'PERFORM': return this.performStmt(s);
      case 'SET': {
        const names = [];
        while (!this.at('TO')) names.push(this.next());
        this.need('TO'); this.need('TRUE');
        return { ...s, k: 'block', body: names.map(n => {
          const c = this.conds.get(n.t);
          if (!c) this.fail(`${n.t} is not a level-88 condition.`, n);
          return { ...s, k: 'set', to: [{ k: 'ref', sym: c.owner, subs: [], tok: n }], e: c.ranges[0][0] };
        }) };
      }
      case 'INITIALIZE': return { ...s, k: 'init', to: this.targets(stop) };
      case 'CONTINUE': return { ...s, k: 'nop' };
      case 'STOP': this.need('RUN', 'after STOP'); return { ...s, k: 'stop' };
      case 'CALL': {
        const name = this.next();
        if (name.kind !== 'str') this.fail('CALL takes a literal name here, such as CALL "socket".', name);
        const args = []; let by = 'REFERENCE', ret = null;
        const ends = () => this.at('.', 'RETURNING', 'END-CALL', 'ELSE', 'WHEN', 'END-IF', 'END-EVALUATE', 'END-PERFORM', 'ON', 'NOT')
          || (this.p.kind === 'word' && VERBS.has(this.p.t)) || this.p.kind === 'eof';
        if (this.eat('USING')) while (!ends()) {
          if (this.eat('BY')) { by = this.next().t; if (!['REFERENCE', 'VALUE', 'CONTENT'].includes(by)) this.fail(`BY ${by} isn't a way to pass an argument.`); continue; }
          if (this.at('REFERENCE', 'VALUE', 'CONTENT')) { by = this.next().t; continue; }
          args.push({ by, e: this.literalOrRef() });
        }
        if (this.eat('RETURNING')) { this.eat('INTO'); ret = this.ref(); }
        if (this.at('ON', 'EXCEPTION', 'OVERFLOW', 'NOT')) this.fail('CALL ... ON EXCEPTION isn\'t supported.');
        this.eat('END-CALL');
        return { ...s, k: 'xcall', name: name.v, args, ret };
      }
      case 'DISPLAY': {
        const items = []; let advance = true;
        while (!this.at('.', ...stop) && !(this.p.kind === 'word' && VERBS.has(this.p.t)) && this.p.kind !== 'eof') {
          if (this.at('UPON')) this.fail('DISPLAY ... UPON isn\'t supported.');
          if (this.eat('WITH')) { this.need('NO'); this.need('ADVANCING'); advance = false; continue; }
          if (this.at('NO') && this.peek().t === 'ADVANCING') { this.next(); this.next(); advance = false; continue; }
          items.push(this.literalOrRef());
        }
        if (!items.length) this.fail('DISPLAY needs something to show.', t);
        this.eat('END-DISPLAY');
        return { ...s, k: 'display', items, advance };
      }
      case 'INSPECT': {
        const to = this.ref();
        if (!this.eat('CONVERTING')) this.fail('Only INSPECT ... CONVERTING is supported.');
        const from = this.literalOrRef(); this.need('TO'); const into = this.literalOrRef();
        if (from.k !== 'str' || into.k !== 'str' || from.fig || into.fig) this.fail('INSPECT CONVERTING takes two literals here.', t);
        if (from.v.length !== into.v.length) this.fail('INSPECT CONVERTING needs two literals of the same length.', t);
        return { ...s, k: 'inspect', target: to, from: from.v, into: into.v };
      }
      case 'GOBACK': return { ...s, k: 'goback' };
      case 'EXIT':
        if (this.eat('PERFORM')) return { ...s, k: this.eat('CYCLE') ? 'cycle' : 'break' };
        if (this.eat('PARAGRAPH')) return { ...s, k: 'return' };
        this.fail('Use EXIT PERFORM, EXIT PERFORM CYCLE or EXIT PARAGRAPH.');
    }
  }
  literalOrRef() {
    if (this.at('-', '+') || this.p.kind === 'num' || this.p.kind === 'str' || (this.p.kind === 'word' && (this.p.t in FIGURATIVE || this.p.t in FIG_TEXT))) return this.literal();
    return this.ref();
  }
  performStmt(s) {
    let target = null;
    if (this.p.kind === 'word' && !this.at('VARYING', 'UNTIL', 'WITH', 'TEST') && !VERBS.has(this.p.t) &&
      !(this.peek().t === 'TIMES')) target = this.next();
    let after = false, loop = null;
    this.eat('WITH');
    if (this.eat('TEST')) { after = !!this.eat('AFTER'); if (!after) this.need('BEFORE'); }
    if (this.eat('VARYING')) {
      const v = this.ref(); this.need('FROM'); const from = this.expr(); this.need('BY'); const by = this.expr();
      this.need('UNTIL'); loop = { v, from, by, until: this.cond() };
    } else if (this.eat('UNTIL')) loop = { until: this.cond() };
    else if (this.p.kind === 'num' || this.peek().t === 'TIMES') { const n = this.literalOrRef(); this.need('TIMES'); loop = { times: n }; }
    if (target) {
      const call = { ...s, k: 'call', name: target.t, tok: target };
      return loop ? { ...s, k: 'loop', after, ...loop, body: [call] } : call;
    }
    const body = this.block('END-PERFORM'); this.need('END-PERFORM');
    return { ...s, k: 'loop', after, ...(loop ?? { times: { k: 'num', v: 1, int: true } }), body };
  }
}

/* ----------------------------------------------------------- the analysis */

function dimsOf(s) { const d = []; for (let a = s; a; a = a.parent) if (a.occurs) d.unshift(a.occurs); return d; }
const rootOf = s => { while (s.parent) s = s.parent; return s; };
// A CALL's parameter stands for an item of its caller. This is the item itself.
const real = s => { while (s.alias) s = s.alias.sym; return s; };
// Two facts about a number, the same one (see Words.fact).
const same = (f, g) => f.sym === g.sym && f.op === g.op && f.v === g.v;
const leaves = s => s.kids.length ? s.kids.flatMap(leaves) : [s];
// Note that something is 'read' or 'written'.
const touch = (sym, how) => {
  const m = rootOf(sym).mem;
  if (m) m[how] = true;
  for (const l of leaves(sym)) real(l)[how] = true;
};

function analyse(ps, head, everything = false, link = null) {
  const reach = new Set(), order = [];
  const recur = [];
  const mark = r => touch(r.sym, 'written');
  const seeE = e => {
    if (!e) return;
    if (e.k === 'ref') { touch(e.sym, 'read'); e.subs.forEach(seeE); if (e.rm) { seeE(e.rm.start); seeE(e.rm.len); } }
    if (e.ref) seeE(e.ref);
    if (e.a) seeE(e.a); if (e.b) seeE(e.b);
    e.args?.forEach(seeE);
  };
  const seeS = s => {
    s.to?.forEach(r => { mark(r); r.subs.forEach(seeE); if (s.k === 'acc' || s.k === 'corr') seeE(r); });
    seeE(s.e); seeE(s.c); seeE(s.a);
    if (s.k === 'loop') { if (s.v) { mark(s.v); seeE(s.v); } seeE(s.from); seeE(s.by); seeE(s.until); seeE(s.times); }
    s.then?.forEach(seeS); s.other?.forEach(seeS); s.body?.forEach(seeS);
    s.arms?.forEach(a => { seeE(a.c); a.body.forEach(seeS); });
    if (s.k === 'call') visit(s.name, s.tok);
    if (s.k === 'xcall' && link) { link(s); return; }
    if (s.k === 'xcall') { s.args.forEach(a => { seeE(a.e); if (a.e.k === 'ref' && a.by === 'REFERENCE') mark(a.e); }); if (s.ret) { mark(s.ret); s.ret.subs.forEach(seeE); } }
    if (s.k === 'display') s.items.forEach(seeE);
    if (s.k === 'inspect') { mark(s.target); seeE(s.target); }
  };
  const visit = (name, tok) => {
    const p = ps.paras.get(name);
    if (!p) throw new CobolError(`There is no paragraph called ${name}.`, tok);
    if (recur.includes(name)) throw new CobolError(`${name} performs itself. A GPU has no stack for that.`, tok);
    if (reach.has(name)) return;
    reach.add(name); recur.push(name);
    p.body.forEach(seeS);
    recur.pop(); order.push(p);
  };
  // A GPU starts at the first paragraph and keeps only what it performs. A CPU
  // falls from one paragraph into the next, as COBOL does, so it keeps them all.
  if (everything) for (const p of ps.paras.values()) visit(p.name, p.tok);
  else visit(head.first, ps.paras.get(head.first).tok);
  return order;                      // callees before callers
}

/* -------------------------------------------------------------- back ends */

const isFloat = e => {
  switch (e.k) {
    case 'num': case 'const': return !e.int;
    case 'ref': return e.sym.type === 'float' || !!e.sym.scale;
    case 'neg': case 'paren': return isFloat(e.a);
    case 'bin': return e.op === '/' || e.op === '**' || isFloat(e.a) || isFloat(e.b);
    case 'raw': return false;
    case 'fn': return !['ORD', 'LENGTH'].includes(e.f) && !(['ABS', 'MIN', 'MAX', 'SIGN', 'MOD', 'REM'].includes(e.f) && e.args.every(a => !isFloat(a)));
  }
  return true;
};

/* ---- decimals: PIC S9(n)V9(m) is a whole number of 10^-m */

/** A number as a decimal item of `s` decimals holds it: its digits, as a whole number. 12.34 in PIC 9V99 is 1234.
 *  The number is read as JavaScript writes it, so 12.34 is 12.34 and not the binary fraction just under it. */
export function scaled(v, s = 0, rounded = false) {
  v = Number(v) || 0;
  let t = String(Math.abs(v));
  if (t.includes('e')) t = Math.abs(v).toFixed(Math.min(100, s + 20));
  const [a, b = ''] = t.split('.'), digits = (b + '0'.repeat(s)).slice(0, s);
  let r = Number(a + digits);
  if (rounded && b[s] >= '5') r++;
  return v < 0 ? -r : r;
}
// The digits of a whole number of 10^-s, written out: 1234 and 2 is 12.34.
const decimalText = (raw, s) => {
  if (!s) return String(raw);
  const t = String(Math.abs(raw)).padStart(s + 1, '0');
  return `${raw < 0 ? '-' : ''}${t.slice(0, -s)}.${t.slice(-s)}`;
};
// 0.0006000 has four decimals that count: trailing zeros change nothing but how big the number looks.
const decimalsOf = e => e.src?.includes('.') ? e.src.split('.')[1].replace(/0+$/, '').length : 0;
const unparen = e => e.k === 'paren' ? unparen(e.a) : e;
const some = (e, f) => !!e && (f(e) || some(e.a, f) || some(e.b, f) || (e.args ?? []).some(x => some(x, f)));
const hasV = e => some(e, x => x.k === 'ref' && !!x.sym.scale);
const hasDiv = e => some(e, x => x.k === 'bin' && x.op === '/');
// Whether an expression can be worked out in whole numbers: no floats, no text, and only the functions that keep a number whole.
const exactly = e => {
  switch (e.k) {
    case 'num': case 'const': return true;
    case 'ref': return e.sym.type === 'int' && !e.sym.kids.length && !e.rm;
    case 'neg': case 'paren': return exactly(e.a);
    case 'bin': return e.op === '**' ? unparen(e.b).k === 'num' && unparen(e.b).int && unparen(e.b).v >= 0 && unparen(e.b).v <= 8 && exactly(e.a) : exactly(e.a) && exactly(e.b);
    case 'fn': return ['ABS', 'MIN', 'MAX'].includes(e.f) && e.args.every(exactly);
  }
  return false;
};
// How many digits a native integer has room for.
const NATIVE_DIGITS = { 1: 3, 2: 5, 4: 10, 8: 19 };

class Backend {
  constructor(ps, head, order) { this.ps = ps; this.head = head; this.order = order; this.out = []; this.depth = 0; }
  line(s) { this.out.push('  '.repeat(this.depth) + s); }
  id(s) {
    if (s.id) return s.id;
    const dup = (s.ps.items.get(s.name) ?? []).length > 1;
    const path = []; for (let a = s; a; a = a.parent) if (a.name !== 'FILLER') path.unshift(a.name);
    return s.id = (s.ps.prefix ?? '') + this.mangle(dup ? path.join('_') : s.name);
  }
  mangle(n) { n = n.replace(/-+/g, '_'); return /^\d/.test(n) ? 'N' + n : n; }
  num(v, float) {
    if (!float) return String(Math.trunc(v));
    let s = String(v); if (s.includes('e')) s = v.toFixed(20).replace(/0+$/, ''); return /\./.test(s) ? s : s + '.0';
  }
  // A whole-number expression, exactly: its code, how many decimals it has, and how big it can get.
  fixed(e) {
    switch (e.k) {
      case 'num': case 'const': { const s = decimalsOf(e), raw = scaled(e.v, s); return this.literal_(raw, s); }
      case 'ref': return { code: this.raw(e), s: e.sym.scale ?? 0, max: 10 ** (e.sym.digits ?? NATIVE_DIGITS[e.sym.bytes] ?? 19) - 1 };
      case 'paren': { const a = this.fixed(e.a); return { ...a, code: `(${a.code})` }; }
      case 'neg': {
        const a = this.fixed(e.a);
        if (a.raw !== undefined) return this.literal_(-a.raw, a.s);
        return { ...a, code: a.w ? `${this.wfn('w_neg')}(${a.code})` : `(-${a.code})` };
      }
      case 'fn': {
        const xs = e.args.map(x => this.fixed(x));
        if (e.f === 'ABS') return { ...xs[0], code: xs[0].w ? `${this.wfn('w_abs')}(${xs[0].code})` : `${this.intFn('ABS')}(${xs[0].code})` };
        const s = Math.max(...xs.map(x => x.s)), all = xs.map(x => this.align(x, s)), max = Math.max(...all.map(x => x.max));
        if (all.some(x => x.w)) return { code: all.map(x => this.wide(x)).reduce((a, b) => `${this.wfn(e.f === 'MIN' ? 'w_min' : 'w_max')}(${a}, ${b})`), s, max, w: true };
        return { code: all.map(x => x.code).reduce((a, b) => `${this.intFn(e.f)}(${a}, ${b})`), s, max };
      }
      case 'bin': {
        if (e.op === '/') throw new CobolError('A division inside a bigger expression with decimals in it can\'t be worked out exactly. Divide on its own first, as in COMPUTE Q = A / B, and use Q.', this.tok);
        if (e.op === '**') {
          const n = unparen(e.b).v;
          if (n === 0) return { code: '1', s: 0, max: 1 };
          let r = this.fixed(e.a);
          for (let k = 1; k < n; k++) r = this.times(r, this.fixed(e.a));
          return r;
        }
        const a = this.fixed(e.a), b = this.fixed(e.b);
        if (e.op === '*') return this.times(a, b);
        const s = Math.max(a.s, b.s), x = this.align(a, s), y = this.align(b, s), max = this.check(x.max + y.max);
        if (max > this.limit) return { code: `${this.wfn(e.op === '+' ? 'w_add' : 'w_sub')}(${this.wide(x)}, ${this.wide(y)})`, s, max, w: true };
        return { code: `(${x.code} ${e.op} ${y.code})`, s, max };
      }
    }
  }
  // A number written in the program, whole or wide.
  literal_(raw, s) {
    const max = Math.abs(raw);
    if (max <= this.limit) return { code: this.num(raw, false), s, max, raw };
    this.check(max);
    const h = Math.trunc(raw / 1e9);
    return { code: `${this.wfn('w_v')}(${h}, ${raw - h * 1e9})`, s, max, raw, w: true };
  }
  times(a, b) {
    const s = a.s + b.s, max = this.check(a.max * b.max);
    if (max <= this.limit) return { code: `(${a.code} * ${b.code})`, s, max };
    // A wide number times one of up to nine digits.
    if (a.w || a.max > b.max) [a, b] = [b, a];
    if (a.w || a.max >= 1e9) throw new CobolError(`This multiplies two numbers of more than nine digits, and ${this.room}. Give the items fewer digits.`, this.tok);
    return { code: `${this.wfn('w_mul')}(${this.wide(b)}, ${a.code})`, s, max, w: true };
  }
  // The same number with s decimals.
  align(x, s) {
    if (x.s >= s) return x;
    let m = 10 ** (s - x.s), max = this.check(x.max * m);
    if (x.raw !== undefined) return this.literal_(x.raw * m, s);
    if (max <= this.limit) return { code: `(${x.code} * ${this.num(m, false)})`, s, max };
    let code = this.wide(x);
    for (; m > 1e8; m /= 1e8) code = `${this.wfn('w_mul')}(${code}, 100000000)`;
    if (m > 1) code = `${this.wfn('w_mul')}(${code}, ${m})`;
    return { code, s, max, w: true };
  }
  /* ---- wide numbers
   * A GPU's whole numbers have 32 bits, and GLSL ES has no longer ones, so a number of ten to eighteen
   * digits along the way is two of them: ivec2(hi, lo) is hi * 10^9 + lo, both with the number's sign.
   * The helpers are written once, and JavaScript runs them as they are, so the GnuCOBOL test checks
   * the GPU's arithmetic too. Items still hold nine digits; an answer too big for its item loses the
   * digits on the left, as COBOL's do. The C target has 64-bit numbers and needs none of this. */
  wide(x) { return x.w ? x.code : `${this.wfn('w_n')}(${x.code})`; }
  wfn(name) { if (!this.wideLimit) throw new CobolError(`This needs numbers of more than ${String(this.limit).length - 1} digits along the way.`, this.tok); return this.help(null, name); }
  // A wide number in an item: cut to the item's digits if it might not fit.
  narrow(x, sym) {
    if (!x.w) return x.code;
    if (x.max <= this.limit) return `${this.wfn('w_int')}(${x.code})`;
    const d = sym?.digits;
    if (!d || d > 9) throw new CobolError(`${sym ? `${sym.name} has ${d ?? 'no'} digits` : 'This answer has more than nine digits'}, and a GPU's items hold nine. The C target holds 18.`, this.tok);
    return `${this.wfn('w_cut')}(${x.code}, ${this.num(10 ** d, false)})`;
  }
  // x / 10^k, cut toward zero or rounded half away from it.
  wshift(x, k, rounded) {
    let code = this.wide(x), rest = rounded ? k - 1 : k;
    for (; rest > 8; rest -= 8) code = `${this.wfn('w_divn')}(${code}, 100000000)`;
    if (rest > 0) code = `${this.wfn('w_divn')}(${code}, ${this.num(10 ** rest, false)})`;
    if (rounded) code = `${this.wfn('w_round10')}(${code})`;
    return { code, s: x.s - k, max: Math.ceil(x.max / 10 ** k), w: true };
  }
  // Every number along the way has to fit in a whole number, or in two.
  check(max) {
    if (max > (this.wideLimit ?? this.limit)) {
      const digits = Math.floor(Math.log10(max)) + 1;
      throw new CobolError(`This needs numbers of ${digits} digits along the way, and ${this.room}. Give the items fewer digits, or use COMP-1 where it doesn't have to be exact.`, this.tok);
    }
    return max;
  }
  limit = 2147483647; wideLimit = 999999999999999999; room = 'cobgl works to 18 on a GPU';
  // What to store in an item: a float, or a whole number that has as many decimals as the item.
  rvalue(to, e, rounded) {
    const sym = to.sym, t = sym.scale ?? 0;
    if (sym.type === 'float') {
      if (hasV(e) && exactly(e) && !hasDiv(e)) {
        const x = this.fixed(e), f = x.w ? `${this.wfn('w_float')}(${x.code})` : this.toFloat(x.code);
        return x.s ? `(${f} / ${this.num(10 ** x.s, true)})` : f;
      }
      return this.ex(e, true);
    }
    if (t || hasV(e)) {
      const q = unparen(e);
      if (q.k === 'bin' && q.op === '/' && exactly(q.a) && exactly(q.b)) return this.divide(to, q, t, rounded);
      if (q.k === 'bin' && q.op === '*' && exactly(q)) return this.product(q, t, rounded, sym);
      if (exactly(e)) return this.rescale(this.fixed(e), t, rounded, sym);
      // A float on the way: cut, or rounded away from zero, as GnuCOBOL does.
      return `${this.intFn('cob_fraw')}(${this.ex(e, true)}, ${this.num(10 ** t, true)}, ${t}, ${rounded ? 1 : 0})`;
    }
    if (!isFloat(e)) return this.ex(e, false);
    return rounded ? this.round(this.ex(e, true)) : this.toInt(this.ex(e, true));
  }
  rescale(x, t, rounded, sym) {
    // MOVE 1234567 TO an item of three whole digits keeps 567, as COBOL does, and 567.00 fits where 1234567.00 might not.
    if (x.s < t && x.max * 10 ** (t - x.s) > this.limit && sym?.digits) {
      const m = 10 ** (sym.digits - t + x.s);
      if (m - 1 < x.max && (!x.w || m <= 1e9)) x = { code: x.w ? `${this.wfn('w_cut')}(${x.code}, ${this.num(m, false)})` : `${this.intFn('cob_cut')}(${x.code}, ${this.num(m, false)})`, s: x.s, max: m - 1 };
    }
    if (x.s <= t) return this.narrow(this.align(x, t), sym);
    if (x.w) return this.narrow(this.wshift(x, x.s - t, rounded), sym);
    const m = this.num(10 ** (x.s - t), false);
    return `${this.intFn(rounded ? 'cob_round' : 'cob_sdiv')}(${x.code}, ${m})`;
  }
  // A * B, where the product would be too big but what is kept of it isn't, as in money times a rate:
  // the part of A over the decimals that are dropped, times B, plus what is left of A times B, cut.
  // Where that doesn't fit either, the product is wide.
  product(q, t, rounded, sym) {
    const a = this.fixed(q.a), b = this.fixed(q.b), d = a.s + b.s - t - (rounded ? 1 : 0), m = 10 ** d;
    if (a.max * b.max <= this.limit || d <= 0 || a.w || b.w || Math.ceil(a.max / m) * b.max + b.max > this.limit || (m - 1) * b.max > this.limit) {
      if (!this.wideLimit) { this.check(Math.ceil(a.max / m) * b.max + b.max); this.check((m - 1) * b.max); }
      return this.rescale(this.times(a, b), t, rounded, sym);
    }
    const v = `${this.intFn('cob_mulcut')}(${a.code}, ${b.code}, ${this.num(m, false)})`;
    return rounded ? `${this.intFn('cob_round')}(${v}, 10)` : v;
  }
  // A / B, exactly, to as many decimals as the item has. Dividing by zero leaves the item as it was, as GnuCOBOL does.
  divide(to, q, t, rounded) {
    const a = this.fixed(q.a), b = this.fixed(q.b), k = t + b.s - a.s + (rounded ? 1 : 0), div = this.intFn('cob_sdiv');
    let top = a.code, v;
    // By a power of ten, which only moves the point.
    const n = b.raw > 0 && /^10*$/.test(String(b.raw)) ? String(b.raw).length - 1 - b.s : -1;
    if (n >= 0) return this.rescale({ ...a, s: a.s + n, raw: undefined }, t, rounded, to.sym);
    if (b.w) throw new CobolError(`This divides by a number of more than nine digits, and ${this.room}. Give the items fewer digits.`, this.tok);
    // ROUNDED wants a digit more than the item has, and an item of nine has no room for it in one whole number.
    const longer = rounded && k > 0 && a.max * 10 ** k > this.limit && (to.sym.digits ?? 18) + 1 > String(this.limit).length - 1;
    if (a.w || (longer && this.wideLimit && a.max * 10 ** k <= this.wideLimit)) {
      // A wide number over one of up to eight digits, a digit at a time.
      if (b.max * 10 > this.limit) throw new CobolError(`This divides a number of more than nine digits by one of nine, and a GPU's whole numbers hold the one digit more that long division needs. Give the divisor fewer digits.`, this.tok);
      const x = k > 0 ? this.align(a, a.s + k) : k < 0 ? this.wshift(a, -k, false) : a;
      let w = { code: `${this.wfn('w_divn')}(${this.wide(x)}, ${b.code})`, s: t, max: x.max, w: true };
      if (rounded) w = { ...w, code: `${this.wfn('w_round10')}(${w.code})`, max: Math.ceil(w.max / 10) };
      return `(${b.code} != 0 ? ${this.narrow(w, to.sym)} : ${this.raw(to)})`;
    }
    if (k > 0 && a.max * 10 ** k > this.limit) {
      // Long division, a digit at a time, so that A times 10^k needn't fit. The answer keeps as many digits
      // as the item has, the ones on the right, which is what COBOL keeps of an answer too big for it.
      if (b.max * 10 > this.limit) throw new CobolError(`This needs numbers of ${String(Math.round(b.max * 10)).length} digits along the way, and long division here holds ${String(this.limit).length - 1}. Give the divisor fewer digits.`, this.tok);
      const keep = Math.min(to.sym.digits ?? 18, String(this.limit).length - 1) + (rounded ? 1 : 0);
      v = `${this.intFn('cob_divk')}(${a.code}, ${b.code}, ${k}, ${this.num(10 ** Math.min(keep, String(this.limit).length - 1), false)})`;
    } else {
      if (k > 0) top = `(${a.code} * ${this.num(10 ** k, false)})`;
      else if (k < 0) top = `${div}(${a.code}, ${this.num(10 ** -k, false)})`;
      v = `${div}(${top}, ${b.code})`;
    }
    if (rounded) v = `${this.intFn('cob_round')}(${v}, 10)`;
    return `(${b.code} != 0 ? ${v} : ${this.raw(to)})`;
  }
  raw(r) { return this.load(r); }
  // Emit expression e as a float (want = true) or leave integers alone.
  ex(e, want) {
    if (e.k === 'fn' && (e.f === 'ORD' || e.f === 'LENGTH')) { const c = this.textFn(e); return want ? this.toFloat(c) : c; }
    const f = isFloat(e);
    if (want && !f && e.k !== 'num' && e.k !== 'const') return this.toFloat(this.ex(e, false));
    switch (e.k) {
      case 'num': case 'const': return this.num(e.v, want || f);
      case 'ref': { const c = this.load(e); return e.sym.scale ? `(${this.toFloat(c)} / ${this.num(10 ** e.sym.scale, true)})` : c; }
      case 'raw': return e.code;
      case 'paren': return `(${this.ex(e.a, want)})`;
      case 'neg': return `(-${this.ex(e.a, want)})`;
      case 'bin': {
        if (e.op === '**') return this.pow(e);
        const w = f || want;
        return `(${this.ex(e.a, w)} ${e.op} ${this.ex(e.b, w)})`;
      }
      case 'fn': return this.call(e, want);
      case 'str': throw new CobolError(`${e.fig ? 'A figurative constant such as SPACE' : 'Text'} can't be used as a number.`, e.tok);
    }
  }
  pow(e) {
    const b = e.b.k === 'paren' ? e.b.a : e.b;
    // pow() of a negative base is undefined on a GPU, but not in COBOL. Whole
    // powers are multiplied out, which is also exact where pow() is not.
    if (b.k === 'num' && b.int && b.v >= 2 && b.v <= 4096) { (this.powers ??= new Set()).add(b.v); return `pow${b.v}(${this.ex(e.a, true)})`; }
    return this.powFn(this.ex(e.a, true), this.ex(e.b, true));
  }
  cond(c) {
    switch (c.k) {
      case 'and': return `(${this.cond(c.a)} && ${this.cond(c.b)})`;
      case 'or': return `(${this.cond(c.a)} || ${this.cond(c.b)})`;
      case 'not': return `!(${this.cond(c.a)})`;
      case 'rel': {
        // Decimals compare exactly, at the same number of decimals.
        if ((hasV(c.a) || hasV(c.b)) && exactly(c.a) && exactly(c.b) && !hasDiv(c.a) && !hasDiv(c.b)) {
          const a = this.fixed(c.a), b = this.fixed(c.b), s = Math.max(a.s, b.s), x = this.align(a, s), y = this.align(b, s);
          if (x.w || y.w) return `${this.wfn('w_cmp')}(${this.wide(x)}, ${this.wide(y)}) ${c.op} 0`;
          return `${x.code} ${c.op} ${y.code}`;
        }
        const w = isFloat(c.a) || isFloat(c.b); return `${this.ex(c.a, w)} ${c.op} ${this.ex(c.b, w)}`;
      }
      case 'cond88': return '(' + c.c.ranges.map(([lo, hi]) => hi
        ? this.cond({ k: 'and', a: { k: 'rel', op: '>=', a: c.ref, b: lo }, b: { k: 'rel', op: '<=', a: c.ref, b: hi } })
        : this.cond({ k: 'rel', op: '==', a: c.ref, b: lo })).join(' || ') + ')';
    }
  }
  assign(to, e, rounded) {
    this.checkWrite(to);
    this.line(`${this.load(to)} = ${this.rvalue(to, e, rounded)};`);
  }
  leafRefs(r) { return leaves(r.sym).map(s => ({ k: 'ref', sym: s, subs: r.subs, tok: r.tok })); }
  st(s) {
    this.tok = s.tok;
    switch (s.k) {
      case 'set': for (const t of s.to) { this.scalar(t); this.assign(t, s.e, t.rounded); } break;
      case 'acc': for (const t of s.to) { this.scalar(t); this.assign(t, { k: 'bin', op: s.op, a: t, b: s.e }, t.rounded); } break;
      case 'move': for (const t of s.to) {
        if (!t.sym.kids.length) { if (s.e.k === 'ref') this.scalar(s.e); this.assign(t, s.e); continue; }
        if (s.e.k !== 'ref' || !s.e.sym.kids.length) throw new CobolError('Only a group can be moved to a group here.', s.tok);
        const a = this.leafRefs(s.e), b = this.leafRefs(t);
        if (a.length !== b.length || a.some((x, i) => x.sym.type !== b[i].sym.type || (x.sym.scale ?? 0) !== (b[i].sym.scale ?? 0))) throw new CobolError(`${s.e.sym.name} and ${t.sym.name} are laid out differently.`, s.tok);
        b.forEach((x, i) => this.assign(x, a[i]));
      } break;
      case 'corr': for (const t of s.to) {
        const a = s.a.sym.kids, b = t.sym.kids; let n = 0;
        for (const x of a) for (const y of b) if (x.name === y.name && !x.kids.length && !y.kids.length) {
          const xr = { k: 'ref', sym: x, subs: s.a.subs, tok: s.tok }, yr = { k: 'ref', sym: y, subs: t.subs, tok: s.tok };
          this.assign(yr, s.op === 'MOVE' ? xr : { k: 'bin', op: s.op, a: yr, b: xr }); n++;
        }
        if (!n) throw new CobolError(`${s.a.sym.name} and ${t.sym.name} have no names in common.`, s.tok);
      } break;
      case 'init': for (const t of s.to) for (const l of this.leafRefs(t)) this.assign(l, { k: 'num', v: 0, int: true }); break;
      case 'if':
        this.line(`if (${this.cond(s.c)}) {`); this.body(s.then);
        if (s.other) { this.line('} else {'); this.body(s.other); }
        this.line('}'); break;
      case 'evaluate':
        s.arms.forEach((a, i) => { this.line(`${i ? '} else ' : ''}if (${this.cond(a.c)}) {`); this.body(a.body); });
        if (s.other) { this.line('} else {'); this.body(s.other); }
        this.line('}'); break;
      case 'block': s.body.forEach(x => this.st(x)); break;
      case 'loop': this.loop(s); break;
      case 'call': this.line(`${this.fnName(s.name)}();`); break;
      case 'nop': break;
      case 'break': this.line('break;'); break;
      case 'cycle': this.line('continue;'); break;
      case 'return': this.line('return;'); break;
      case 'goback':
        if (this.para !== this.head.first) throw new CobolError('GOBACK is only supported in the first paragraph.', s.tok);
        this.line('return;'); break;
      default: throw new CobolError(`${s.tok.t}${s.tok.t === 'STOP' ? ' RUN' : ''} needs the C target (-t c). A GPU can't do that.`, s.tok);
    }
  }
  lay(it, at) {
    it.at = at;
    if (it.kids.length) {
      if (it.type || it.pic) throw new CobolError(`${it.name} has items under it, so it can't have a PIC or USAGE.`, it.tok);
      let pos = at, end = at;
      for (const k of it.kids) {
        if (k.redefines) this.lay(k, k.redefines.at);
        else { this.lay(k, pos); pos += k.span; }
        end = Math.max(end, k.at + k.span);
      }
      it.size = end - at;
    } else it.size = this.leafBytes(it);
    it.span = it.size * (it.occurs || 1);
  }
  scalar(r) { if (r.sym.kids.length) throw new CobolError(`${r.sym.name} is a group, not a number.`, r.tok); }
  body(b) { this.depth++; b.forEach(x => this.st(x)); this.depth--; }
  loop(s) {
    if (s.times) {
      const n = `t${this.tmp = (this.tmp ?? 0) + 1}`;
      this.line(`for (${this.intDecl} ${n} = 0; ${n} < ${isFloat(s.times) ? this.toInt(this.ex(s.times, true)) : this.ex(s.times, false)}; ${n}++) {`);
      this.body(s.body); this.line('}'); return;
    }
    let step = '';
    if (s.v) {
      this.assign(s.v, s.from);
      const keep = this.out, d = this.depth; this.out = []; this.depth = 0;
      this.assign(s.v, { k: 'bin', op: '+', a: s.v, b: s.by });
      step = this.out[0].replace(/;$/, ''); this.out = keep; this.depth = d;
    }
    if (s.after) {
      const f = `f${this.tmp = (this.tmp ?? 0) + 1}`;
// Body, test, then step. The test lives in the loop's own condition so
      // that EXIT PERFORM CYCLE can't jump over it.
      const stay = `!(${this.cond(s.until)})`;
      this.line(`for (${this.boolDecl} ${f} = true; ${f} || ${step ? `(${stay} && (${step}, true))` : stay}; ${f} = false) {`);
    } else this.line(`for (; !(${this.cond(s.until)}); ${step}) {`);
    this.body(s.body); this.line('}');
  }
  fnName(n) { return 'do_' + (this.ps.prefix ?? '') + this.mangle(n); }      // lower case, so it can't meet a data name
}

// x to the n by repeated squaring.
function wholePower(n, head, type) {
  const declare = type || 'let ';
  let body = '', have = false;
  for (let k = n; k; k >>= 1) {
    if (k & 1) { body += have ? ' r *= x;' : ` ${declare}r = x;`; have = true; }
    if (k > 1) body += ' x *= x;';
  }
  return `${head}pow${n}(${type}x) {${body} return r; }`;
}

/* ------------------------------------------------- what a GPU and JavaScript share */

// Most records are numbers, and each number is a variable. A record that holds
// text, or that is looked at two ways with REDEFINES, is bytes instead, laid out
// as GnuCOBOL lays them out and kept in an array of 32-bit words. The functions
// that take the words apart are written once, in the part of GLSL that is also
// JavaScript but for its type names, so checking one back end against GnuCOBOL
// checks the logic of both.
const HELPERS = {
  b: m => `int ${m.id}_b(int at) { return (${m.w('at >> 2')} >> ((at & 3) * 8)) & 255; }`,
  pb: m => `void ${m.id}_pb(int at, int v) { int s = (at & 3) * 8; ${m.w('at >> 2')} = (${m.w('at >> 2')} & ~(255 << s)) | ((v & 255) << s); }`,
  l1: m => `int ${m.id}_l1(int at, int sg) { int v = ${m.id}_b(at); return sg != 0 ? (v << 24) >> 24 : v; }`,
  l2: m => `int ${m.id}_l2(int at, int sg) { int v = ${m.id}_b(at) | (${m.id}_b(at + 1) << 8); return sg != 0 ? (v << 16) >> 16 : v; }`,
  l4: m => `int ${m.id}_l4(int at) { return ${m.id}_b(at) | (${m.id}_b(at + 1) << 8) | (${m.id}_b(at + 2) << 16) | (${m.id}_b(at + 3) << 24); }`,
  b2: m => `int ${m.id}_b2(int at, int sg) { int v = ${m.id}_b(at + 1) | (${m.id}_b(at) << 8); return sg != 0 ? (v << 16) >> 16 : v; }`,
  b4: m => `int ${m.id}_b4(int at) { return ${m.id}_b(at + 3) | (${m.id}_b(at + 2) << 8) | (${m.id}_b(at + 1) << 16) | (${m.id}_b(at) << 24); }`,
  pl2: m => `void ${m.id}_pl2(int at, int v) { ${m.id}_pb(at, v); ${m.id}_pb(at + 1, v >> 8); }`,
  pl4: m => `void ${m.id}_pl4(int at, int v) { ${m.id}_pb(at, v); ${m.id}_pb(at + 1, v >> 8); ${m.id}_pb(at + 2, v >> 16); ${m.id}_pb(at + 3, v >> 24); }`,
  pb2: m => `void ${m.id}_pb2(int at, int v) { ${m.id}_pb(at + 1, v); ${m.id}_pb(at, v >> 8); }`,
  pb4: m => `void ${m.id}_pb4(int at, int v) { ${m.id}_pb(at + 3, v); ${m.id}_pb(at + 2, v >> 8); ${m.id}_pb(at + 1, v >> 16); ${m.id}_pb(at, v >> 24); }`,
  // DISPLAY: a digit in each byte. A negative number has bit 64 set in its last one.
  d: m => `int ${m.id}_d(int at, int n, int sg) { int v = 0; for (int k = 0; k < n; k++) { v = v * 10 + (${m.id}_b(at + k) & 15); } return sg != 0 && (${m.id}_b(at + n - 1) & 64) != 0 ? -v : v; }`,
  pd: m => `void ${m.id}_pd(int at, int n, int sg, int v) { int x = v < 0 ? -v : v; for (int k = n - 1; k >= 0; k--) { ${m.id}_pb(at + k, 48 + x % 10); x = cob_div(x, 10); } if (sg != 0 && v < 0) { ${m.id}_pb(at + n - 1, ${m.id}_b(at + n - 1) | 64); } }`,
  // COMP-3: a digit in each half byte, then the sign: C, D or, with no S in the PIC, F.
  p: m => `int ${m.id}_p(int at, int n, int sg) { int v = 0; int o = (n & 1) ^ 1; for (int k = 0; k < n; k++) { int q = k + o; v = v * 10 + ((${m.id}_b(at + (q >> 1)) >> ((q & 1) == 0 ? 4 : 0)) & 15); } return sg != 0 && (${m.id}_b(at + (n >> 1)) & 15) == 13 ? -v : v; }`,
  pp: m => `void ${m.id}_pp(int at, int n, int sg, int v) { int x = v < 0 ? -v : v; int low = sg == 0 ? 15 : v < 0 ? 13 : 12; for (int k = n >> 1; k >= 0; k--) { ${m.id}_pb(at + k, low | (k == 0 && (n & 1) == 0 ? 0 : (x % 10) << 4)); x = cob_div(x, 10); low = x % 10; x = cob_div(x, 10); } }`,
};
// Wide numbers, ivec2(hi, lo) for hi * 10^9 + lo, both with the number's sign (see Backend.wide).
// Written in the part of GLSL that JavaScript runs too, and no number along the way passes 2^31.
const WIDE = {
  w_v: '',
  w_norm: 'ivec2 w_norm(int h, int l) { int q = cob_div(l, 1000000000); h = h + q; l = l - q * 1000000000; if (h > 0 && l < 0) { h = h - 1; l = l + 1000000000; } if (h < 0 && l > 0) { h = h + 1; l = l - 1000000000; } return w_v(h, l); }',
  w_n: 'ivec2 w_n(int v) { return w_norm(0, v); }',
  w_neg: 'ivec2 w_neg(ivec2 a) { return w_v(-a.x, -a.y); }',
  w_add: 'ivec2 w_add(ivec2 a, ivec2 b) { return w_norm(a.x + b.x, a.y + b.y); }',
  w_sub: 'ivec2 w_sub(ivec2 a, ivec2 b) { return w_norm(a.x - b.x, a.y - b.y); }',
  w_cmp: 'int w_cmp(ivec2 a, ivec2 b) { return a.x != b.x ? (a.x < b.x ? -1 : 1) : a.y != b.y ? (a.y < b.y ? -1 : 1) : 0; }',
  w_abs: 'ivec2 w_abs(ivec2 a) { return a.x < 0 || a.y < 0 ? w_neg(a) : a; }',
  w_min: 'ivec2 w_min(ivec2 a, ivec2 b) { return w_cmp(a, b) <= 0 ? a : b; }',
  w_max: 'ivec2 w_max(ivec2 a, ivec2 b) { return w_cmp(a, b) >= 0 ? a : b; }',
  w_int: 'int w_int(ivec2 a) { return a.x * 1000000000 + a.y; }',
  w_cut: 'int w_cut(ivec2 a, int m) { return cob_cut(a.y, m); }',
  w_float: 'float w_float(ivec2 a) { return float(a.x) * 1000000000.0 + float(a.y); }',
  // x times m, both under 10^9 and neither negative, in groups of three digits.
  w_mul9: 'ivec2 w_mul9(int x, int m) { int x0 = x % 1000; int x1 = cob_div(x, 1000) % 1000; int x2 = cob_div(x, 1000000); int m0 = m % 1000; int m1 = cob_div(m, 1000) % 1000; int m2 = cob_div(m, 1000000); int c0 = x0 * m0; int c1 = x1 * m0 + x0 * m1 + cob_div(c0, 1000); int c2 = x2 * m0 + x1 * m1 + x0 * m2 + cob_div(c1, 1000); int c3 = x2 * m1 + x1 * m2 + cob_div(c2, 1000); int c4 = x2 * m2 + cob_div(c3, 1000); return w_v(c4 * 1000 + c3 % 1000, (c2 % 1000) * 1000000 + (c1 % 1000) * 1000 + c0 % 1000); }',
  w_mul: 'ivec2 w_mul(ivec2 a, int m) { int am = m < 0 ? -m : m; ivec2 p = w_mul9(a.y < 0 ? -a.y : a.y, am); ivec2 q = w_mul9(a.x < 0 ? -a.x : a.x, am); ivec2 r = w_norm(p.x + q.y, p.y); return (a.x < 0 || a.y < 0) != (m < 0) ? w_neg(r) : r; }',
  // Long division by d, a digit at a time: d * 10 has to fit.
  w_divn: 'ivec2 w_divn(ivec2 a, int d) { int ad = d < 0 ? -d : d; int h = a.x < 0 ? -a.x : a.x; int l = a.y < 0 ? -a.y : a.y; int qh = cob_div(h, ad); int r = h - qh * ad; int ql = 0; int p = 100000000; for (int i = 0; i < 9; i++) { r = r * 10 + cob_div(l, p) % 10; int g = cob_div(r, ad); ql = ql * 10 + g; r = r - g * ad; p = cob_div(p, 10); } return (a.x < 0 || a.y < 0) != (d < 0) ? w_v(-qh, -ql) : w_v(qh, ql); }',
  w_round10: 'ivec2 w_round10(ivec2 a) { ivec2 q = w_divn(a, 10); int r = a.y < 0 ? -a.y : a.y; return r % 10 < 5 ? q : a.x < 0 || a.y < 0 ? w_add(q, w_v(0, -1)) : w_add(q, w_v(0, 1)); }',
};
// What JavaScript makes of them: an ivec2 is an object with x and y.
const wideJs = t => t ? t.replace(/^(?:ivec2|int|float) (\w+)\(([^)]*)\)/, (_, n, a) => `function ${n}(${a.replace(/\b(?:ivec2|int) /g, '')})`)
  .replace(/\b(?:ivec2|int) (?=\w+ =)/g, 'let ').replace(/\bfloat\(/g, '(') : 'function w_v(x, y) { return { x, y }; }';

// Which helper needs which, so that each is declared before it is used.
const NEEDS = { w_norm: ['$div', 'w_v'], w_n: ['w_norm'], w_neg: ['w_v'], w_add: ['w_norm'], w_sub: ['w_norm'], w_min: ['w_cmp'], w_max: ['w_cmp'], w_abs: ['w_neg'],
  w_cut: ['cob_cut'], w_mul9: ['$div', 'w_v'], w_mul: ['w_mul9', 'w_norm', 'w_neg'], w_divn: ['$div', 'w_v'], w_round10: ['w_divn', 'w_add'], cob_round: ['cob_sdiv'], cob_cut: ['$div'], l1: ['b'], l2: ['b'], l4: ['b'], b2: ['b'], b4: ['b'], d: ['b'], p: ['b'], pl2: ['pb'], pl4: ['pb'], pb2: ['pb'], pb4: ['pb'], pd: ['b', 'pb', '$div'], pp: ['pb', '$div'] };

// How many bytes an item takes, as GnuCOBOL counts them.
function byteSize(it) {
  if (it.any && !it.bytes) throw new CobolError(`${it.name} is ANY LENGTH, so it gets its length from a CALL. This program is the one being run.`, it.tok);
  if (it.type === 'alnum') return it.bytes;
  if (it.type === 'float') {
    if (it.usage === 'COMP-1') return 4;
    throw new CobolError(`${it.name} is COMP-2, eight bytes, in a record that has text or REDEFINES. A GPU's numbers are four bytes, so use COMP-1 there.`, it.tok);
  }
  if (it.type === 'int') {
    let n = it.bytes;
    if (!n) {
      if (it.digits > 9) throw new CobolError(`${it.name} has ${it.digits} digits. In a record that has text or REDEFINES, nine is the most a GPU can hold.`, it.tok);
      n = it.usage === 'COMP-3' ? (it.digits >> 1) + 1 : it.usage === 'COMP' || it.usage === 'COMP-5' ? (it.digits <= 2 ? 1 : it.digits <= 4 ? 2 : 4) : it.digits;
      if (it.usage !== 'COMP' && it.usage !== 'COMP-5') return n;
    }
    if (n > 4) throw new CobolError(`${it.name} is eight bytes, and a GPU's integers have four.`, it.tok);
    if (n === 4 && !it.signed) throw new CobolError(`${it.name} is four bytes without a sign, and a GPU's integers have one. Give it one: PIC S9(9).`, it.tok);
    return n;
  }
  throw new CobolError(`${it.name} has no PIC and no USAGE, so it has no size.`, it.tok);
}

// Put a value in a record's bytes, for VALUE clauses and for a page that fills in LINKAGE.
function putBytes(buf, at, it, v, raw = false) {
  const n = it.bytes ?? it.size;
  if (it.type === 'alnum') { const t = String(v); for (let k = 0; k < n; k++) buf[at + k] = k < t.length ? t.charCodeAt(k) : 32; return; }
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (it.type === 'float') { view.setFloat32(at, v, true); return; }
  v = raw ? v : scaled(v, it.scale ?? 0);
  let x = Math.abs(v);
  if (it.usage === 'COMP-3') {
    let low = !it.signed ? 15 : v < 0 ? 13 : 12;
    for (let k = n - 1; k >= 0; k--) { buf[at + k] = low | (k || it.digits & 1 ? (x % 10) << 4 : 0); x = Math.trunc(x / 10); low = x % 10; x = Math.trunc(x / 10); }
  } else if (!it.usage || it.usage === 'DISPLAY') {
    for (let k = n - 1; k >= 0; k--) { buf[at + k] = 48 + x % 10; x = Math.trunc(x / 10); }
    if (it.signed && v < 0) buf[at + n - 1] |= 64;
  } else {
    if (it.usage === 'COMP') x %= 10 ** it.digits;
    v = it.signed && v < 0 ? -x : x;
    const little = it.usage !== 'COMP';
    if (n === 1) view.setInt8(at, v); else if (n === 2) view.setInt16(at, v, little); else view.setInt32(at, v, little);
  }
}

/** The bytes of a LINKAGE record that holds text. `values` maps COBOL names to a number, a string, or an array for a table.
 *  `old` is the record as it was, for the names that `values` leaves out. */
export function pack(record, values, old) {
  const buf = new Uint8Array(Math.ceil(record.size / 4) * 4);
  if (old) buf.set(old);
  for (const f of record.fields) {
    const n = f.dims.reduce((a, b) => a * b, 1), given = values[f.name] ?? (record.fields.length === 1 ? values[record.name] : undefined);
    if (given === undefined && old) continue;
    for (let i = 0; i < n; i++) {
      let at = f.at, rest = i;
      for (let d = f.dims.length - 1; d >= 0; d--) { at += (rest % f.dims[d]) * f.steps[d]; rest = Math.floor(rest / f.dims[d]); }
      putBytes(buf, at, f, (Array.isArray(given) || ArrayBuffer.isView(given) ? given[i] : i ? undefined : given) ?? (f.type === 'alnum' ? '' : 0));
    }
  }
  return buf;
}

// Everything the GLSL and JavaScript back ends have in common: records of bytes,
// text, and CALLs of other COBOL programs.
class Words extends Backend {
  constructor(options) {
    super(null, null, null);
    this.options = options; this.books = options.books; this.used = options.used;
    this.units = [];                 // programs, callees first
    this.linked = new Map();         // a CALL with its arguments -> the copy of the callee that serves it
    this.shared = new Map();         // PROGRAM-ID -> the copy that owns the WORKING-STORAGE
    this.externals = new Map();      // name -> the 01 that owns it
    this.helpers = new Map(); this.literals = new Map(); this.pins = 0; this.stack = [];
  }

  /* ---- programs and the CALLs between them */
  add(ps, head, bind) {
    ps.head = head;
    bind?.();
    this.settle(ps);
    const first = this.shared.get(head.name);
    if (ps.prefix && first) this.join(ps, first); else if (ps.prefix) this.shared.set(head.name, ps);
    this.stack.push(ps.key ?? head.name);
    const order = analyse(ps, head, false, s => this.link(s, ps));
    this.stack.pop();
    this.units.push({ ps, head, order });
    return ps;
  }
  // Decide which records are bytes, and give those their storage.
  settle(ps) {
    const bytes = r => leaves(r).some(l => l.type === 'alnum' || l.usage === 'COMP-3' || l.usage === 'DISPLAY');
    for (const it of ps.all) {
      if (it.redefines) { rootOf(it).asBytes = true; rootOf(it.redefines).asBytes = true; }
      if (it.value?.k === 'str') rootOf(it).asBytes = true;
      if (it.kids.length && it.type) throw new CobolError(`${it.name} has items under it, so it can't have a PIC or USAGE.`, it.tok);
    }
    for (const r of ps.roots) {
      if (r.mem || leaves(r).some(l => l.alias)) continue;           // a parameter: bound already
      if (r.external) {
        const first = this.externals.get(r.name);
        if (first) { this.share(r, first); continue; }
        this.externals.set(r.name, r);
      }
      if (!r.asBytes && !bytes(r)) continue;
      this.lay(r, 0);
      if (r.redefines) { r.mem = r.redefines.mem; r.mem.size = Math.max(r.mem.size, r.span); r.off = { c: 0, terms: [] }; continue; }
      const id = 'm_' + (ps.prefix ?? '') + this.mangle(r.name === 'FILLER' ? `FILLER${ps.roots.indexOf(r)}` : r.name);
      r.mem = this.memory(id, r.span, r); r.off = { c: 0, terms: [] };
    }
  }
  memory(id, size, root) { return { id, size, root, read: false, written: false, w: i => `${id}[${i}]` }; }
  leafBytes(it) { return byteSize(it); }
  // Two descriptions of the same storage: the second one stands for the first.
  share(b, a) {
    const x = leaves(a), y = leaves(b);
    const same = x.length === y.length && x.every((l, i) => kind(l) === kind(y[i]) && String(dimsOf(l)) === String(dimsOf(y[i])));
    if (!same) throw new CobolError(`${b.name} is EXTERNAL, and it is laid out differently in another program.`, b.tok);
    if (a.mem) { this.lay(b, 0); b.mem = a.mem; b.off = a.off; }
    y.forEach((l, i) => { l.alias = { sym: x[i], subs: [] }; });
  }
  // A second copy of a program works on the first one's storage.
  join(ps, first) {
    const a = first.roots.filter(r => r.section !== 'LINKAGE'), b = ps.roots.filter(r => r.section !== 'LINKAGE');
    b.forEach((r, i) => { if (!r.external) { if (a[i].mem) { r.mem = a[i].mem; r.off = a[i].off; } leaves(r).forEach((l, k) => { l.alias = { sym: leaves(a[i])[k], subs: [] }; }); } });
    ps.joined = true;
  }
  link(s, caller) {
    const name = s.name.toUpperCase(), { programs } = this.options;
    const source = programs[name] ?? LIBRARY[name];
    if (source === undefined) throw new CobolError(`CALL needs the C target (-t c) to reach the C library. For a COBOL program, pass the source of ${s.name} in programs.`, s.tok);
    if (this.stack.length > 16) throw new CobolError('These CALLs go more than sixteen deep.', s.tok);
    if (this.stack.some(k => k.split('|')[0] === name)) throw new CobolError(`${name} ends up calling itself. A GPU has no stack for that.`, s.tok);
    if (s.ret) throw new CobolError('CALL ... RETURNING is for the C library. Pass the result BY REFERENCE.', s.tok);
    const pin = [], args = s.args.map(a => this.argument(a, s, pin));
    const key = [name, ...args.map(a => a.key)].join('|');
    let unit = this.linked.get(key);
    if (!unit) {
      const ps = new Parser(expand(source, name, this.books, this.used), source.split('\n').length, name), head = ps.program();
      ps.prefix = `c${this.linked.size + 1}_`; ps.key = key;
      ps.pins = pin.map(() => `pin${++this.pins}`);
      const names = pin.map((_, i) => ({ k: 'raw', code: ps.pins[i] }));
      this.linked.set(key, ps);
      unit = this.add(ps, head, () => {
        if (head.using.length !== args.length) throw new CobolError(`${name} takes ${head.using.length} argument${head.using.length === 1 ? '' : 's'}, not ${args.length}.`, s.tok);
        const params = head.using.map(n => ps.roots.find(r => r.section === 'LINKAGE' && r.name === n) ?? ps.fail(`USING ${n}: there is no 01 called ${n} in the LINKAGE SECTION.`, ps.paras.get(head.first).tok));
        const spare = ps.roots.find(r => r.section === 'LINKAGE' && !params.includes(r));
        if (spare) throw new CobolError(`${spare.name} is in the LINKAGE SECTION but not in PROCEDURE DIVISION USING.`, spare.tok);
        params.forEach((p, i) => this.bind(p, args[i], names, s, ps));
      });
    }
    s.unit = unit; s.pin = pin;
    // The subscripts are worked out here, by the caller.
    const see = e => { if (!e) return; if (e.k === 'ref') { touch(e.sym, 'read'); e.subs.forEach(see); see(e.rm?.start); see(e.rm?.len); } see(e.a); see(e.b); e.args?.forEach(see); };
    pin.forEach(see);
    for (const [p, ref] of unit.copies ?? []) { touch(p, 'written'); touch(ref.sym, 'read'); }
  }
  // What an argument is: which storage, and which of its subscripts are only known when the CALL happens.
  argument(a, s, pin) {
    const e = a.e;
    if (a.by === 'VALUE') throw new CobolError('BY VALUE is for the C library. A COBOL program takes its arguments BY REFERENCE or BY CONTENT.', s.tok);
    if (e.k === 'str' && !e.fig) return { lit: e.v, key: 'text ' + JSON.stringify(e.v) };
    if (e.k !== 'ref') throw new CobolError('A number can\'t be passed BY REFERENCE. Put it in an item with the PIC or USAGE the program expects.', s.tok);
    const hold = x => x.k === 'num' ? { x, key: x.v } : { pin: pin.push(x) - 1, key: 'p' };
    const subs = e.subs.map(hold); let cut = null;
    if (e.rm) {
      const n = this.sizeOf(e);
      if (n.cn === null) throw new CobolError(`The length of ${e.sym.name}(start:length) has to be a number here.`, e.tok);
      cut = { start: hold(e.rm.start), n: n.cn };
    }
    const sym = e.sym; sym.uid ??= ++Words.uid;
    return { e, by: a.by, subs, cut, key: `${a.by === 'CONTENT' ? 'copy ' : ''}${sym.uid}(${subs.map(x => x.key)})${cut ? `${cut.start.key}:${cut.n}` : ''}` };
  }
  static uid = 0;
  bind(p, a, pins, s, ps) {
    const text = leaves(p).some(l => l.type === 'alnum');
    if (a.lit !== undefined) {
      if (p.any) p.bytes = a.lit.length;
      this.lay(p, 0);
      if (!text) throw new CobolError(`${p.name} is not text, and this CALL passes some.`, s.tok);
      if (p.span > a.lit.length) throw new CobolError(`${p.name} is ${p.span} bytes, and this CALL passes ${a.lit.length}.`, s.tok);
      p.mem = this.literal(a.lit); p.off = { c: 0, terms: [] };
      return;
    }
    const sub = x => x.x ?? pins[x.pin], ref = { k: 'ref', sym: a.e.sym, subs: a.subs.map(sub), tok: s.tok, rm: a.cut && { start: sub(a.cut.start), len: { k: 'num', v: a.cut.n, int: true } } };
    const from = rootOf(ref.sym);
    if (a.by === 'CONTENT') {                       // the parameter has storage of its own
      if (p.any) p.bytes = from.mem ? this.sizeOf(ref).n0 : 0;
      if (from.mem) p.asBytes = true;
      (ps.copies ??= []).push([p, ref]);
      p.copy = true;
      const whole = from.mem ? null : leaves(ref.sym);
      if (whole && (text || whole.length !== leaves(p).length || whole.some((l, i) => kind(l) !== kind(leaves(p)[i])))) throw new CobolError(`${p.name} and ${ref.sym.name} are laid out differently.`, s.tok);
      return;
    }
    if (from.mem) {
      const { cn } = this.sizeOf(ref);
      if (p.any) p.bytes = cn;
      this.lay(p, 0);
      if (p.span > cn) throw new CobolError(`${p.name} is ${p.span} bytes, and this CALL passes ${cn}. ${p.kids.length ? '' : 'PIC X ANY LENGTH takes what it gets.'}`.trim(), s.tok);
      p.mem = from.mem; p.off = this.place(ref);
      return;
    }
    const x = leaves(ref.sym), y = leaves(p), n = ref.subs.length;
    if (text) throw new CobolError(`${p.name} is text, and ${ref.sym.name} is numbers.`, s.tok);
    if (x.length !== y.length || x.some((l, i) => kind(l) !== kind(y[i]) || String(dimsOf(l).slice(n)) !== String(dimsOf(y[i])))) throw new CobolError(`${p.name} and ${ref.sym.name} are laid out differently.`, s.tok);
    y.forEach((l, i) => { l.alias = { sym: x[i], subs: ref.subs }; });
  }
  literal(v) {
    if (!this.literals.has(v)) this.literals.set(v, { ...this.memory(`text${this.literals.size + 1}`, v.length, null), constant: true, bytes: Uint8Array.from({ length: Math.ceil(v.length / 4) * 4 }, (_, i) => i < v.length ? v.charCodeAt(i) : 0) });
    return this.literals.get(v);
  }

  /* ---- where bytes are */
  // The first byte a reference names: a number known now, and terms that aren't.
  place(r) {
    const root = rootOf(r.sym), occ = [];
    for (let a = r.sym; a; a = a.parent) if (a.occurs) occ.unshift(a);
    let c = root.off.c + r.sym.at; const terms = [...root.off.terms];
    const add = (x, scale) => {
      if (x.k === 'num') c += (Math.trunc(x.v) - 1) * scale;
      else { c -= scale; terms.push({ code: isFloat(x) ? this.toInt(this.ex(x, true)) : this.ex(x, false), scale }); }
    };
    r.subs.forEach((x, i) => add(x, occ[i].size));
    if (r.rm) add(r.rm.start, 1);
    return { c, terms };
  }
  at({ c, terms }, by = 1) {
    const t = terms.map(x => x.scale / by === 1 ? x.code : `${x.code} * ${x.scale / by}`);
    if (c || !t.length) t.push(String(c / by));
    return t.join(' + ').replace('+ -', '- ');
  }
  aligned({ c, terms }) { return c % 4 === 0 && terms.every(t => t.scale % 4 === 0); }
  // How many bytes: code, and the number if it is known now.
  sizeOf(r) {
    const n = r.sym.size;
    const known = v => ({ n: String(v), cn: v, n0: v });
    if (!r.rm) return known(n);
    const { start, len } = r.rm;
    if (len) return len.k === 'num' ? known(len.v) : { n: `(${this.ex(len, false)})`, cn: null, n0: n };
    return start.k === 'num' ? known(n - start.v + 1) : { n: `(${n + 1} - ${this.ex(start, false)})`, cn: null, n0: n };
  }
  // A number written into an edited picture, a character at a time, by a helper of its own.
  editor(m, ed) {
    // GLSL keeps names with two underscores in a row for itself.
    const key = `${m.id}_e${ed.mask.replace(/[^0-9A-Z]/g, c => `x${c.charCodeAt(0).toString(16)}`)}`;
    if (this.helpers.has(key)) return key;
    this.help(m, 'pb'); this.help(null, 'cob_div');
    const p10 = k => this.num(10 ** k, false), dg = p => `48 + cob_div(x, ${p10(p.w)}) % 10`, fill = this.ed_fill = ed.star ? 42 : 32;
    // A digit is left out while every digit on its left is zero. A $ or a floating sign before the
    // digits stands in a digit's place too, as GnuCOBOL lines a number up, so a digit there, too big
    // to show, still ends the leading zeros: 1000.00 in $ZZ9V99 is $00000.
    const sup = p => `y < ${p10(p.w)}`;
    const first = ed.pos.findIndex(p => ['digit', 'sup', 'float'].includes(p.k));
    const extra = ed.pos.slice(0, first).some(p => p.k === 'float0' || (p.k === 'char' && p.ch === '$')) ? 1 : 0;
    // The nearest digit on each side of a position.
    const near = (i, d) => { for (let j = i + d; j >= 0 && j < ed.pos.length; j += d) if (['digit', 'sup', 'float'].includes(ed.pos[j].k)) return ed.pos[j]; return null; };
    const sign = ch => ch === '+' ? 'n != 0 ? 45 : 43' : 'n != 0 ? 45 : 32';
    // The floating string, from its first sign to its last, and whether a place in it is left out.
    const f0 = ed.pos.findIndex(p => p.k === 'float0'), f1 = ed.pos.findLastIndex(p => p.k === 'float');
    const left = i => { const p = ed.pos[i]; if (p.k === 'float0') return 'true'; if (p.k === 'float') return sup(p); const l = near(i, -1); return l && l.k === 'float' ? sup(l) : 'true'; };
    const out = [];
    let at = 0;
    for (const [i, p] of ed.pos.entries()) {
      let v;
      switch (p.k) {
        case 'digit': v = dg(p); break;
        case 'sup': v = p.frac ? dg(p) : `${sup(p)} ? ${fill} : ${dg(p)}`; break;
        case 'float': case 'float0': case 'ins':
          if (i >= f0 && i <= f1) {
            // In a floating string the sign goes in the last place that is left out, a , or a 0 too.
            const here = left(i), next = i < f1 ? left(i + 1) : 'false', slot = next === 'false' ? here : `${here} && !(${next})`;
            const shown = p.k === 'ins' ? String(p.ch.charCodeAt(0)) : p.k === 'float' ? dg(p) : '32';
            v = `${slot} ? ${p.ch === '$' || ed.pos[f0].ch === '$' ? 36 : `(${sign(ed.pos[f0].ch)})`} : ${here} ? 32 : ${shown}`;
            break;
          }
          { const l = near(i, -1) ?? near(i, 1), ch = p.ch.charCodeAt(0);
            v = l && l.k !== 'digit' && !l.frac ? `${sup(l)} ? ${fill} : ${ch}` : String(ch); }
          break;
        case 'point': v = '46'; break;
        case 'char': v = String(p.ch.charCodeAt(0)); break;
        case 'sign':
          // CR and DB stay off a minus zero, though a - or + doesn't.
          if (p.ch === 'CR' || p.ch === 'DB') { out.push(`${m.id}_pb(at + ${at++}, n != 0 && x != 0 ? ${p.ch.charCodeAt(0)} : 32);`); v = `n != 0 && x != 0 ? ${p.ch.charCodeAt(1)} : 32`; break; }
          v = sign(p.ch); break;
      }
      // A picture with no 9 is all spaces when the number is zero, or all stars but the point.
      if (ed.blank) v = `z != 0 ? ${ed.star && p.k === 'point' ? 46 : fill} : ${v.includes('?') ? `(${v})` : v}`;
      out.push(`${m.id}_pb(at + ${at++}, ${v});`);
    }
    // s is the sign: 1 for minus, 0 for plus, or -1 for v's own, so that -0.004 is 0.00- as in GnuCOBOL.
    const all = ed.digits + extra, y = all < 10 ? `cob_cut(v < 0 ? -v : v, ${p10(all)})` : 'v < 0 ? -v : v';
    const code = `void ${key}(int at, int v, int s) { int y = ${y}; int x = cob_cut(y, ${p10(ed.digits)}); int n = s < 0 ? (v < 0 ? 1 : 0) : s; int z = x == 0 ? 1 : 0; ${out.join(' ')} }`;
    this.help(null, 'cob_cut');
    this.helpers.set(key, this.dialect(code));
    return key;
  }
  // MOVE, COMPUTE and the rest into an edited picture: the number, with as many decimals as the picture has.
  editTo(t, e, rounded) {
    this.checkWrite(t);
    const sym = t.sym, ed = sym.edit, q = unparen(e);
    const as = { ...t, sym: { ...sym, type: 'int', digits: ed.digits, scale: ed.scale || undefined, signed: true, kids: [], edit: undefined } };
    const v = this.rvalue(as, e, rounded), m = this.inBytes(sym);
    // A float on its way keeps its sign when what is kept of it is zero.
    const sg = isFloat(e) && !(hasV(e) && exactly(e)) ? `${this.ex(e, true)} < ${this.num(0, true)} ? 1 : 0` : '-1';
    const put = `${this.editor(m, ed)}(${this.at(this.place(t))}, ${v}, ${sg});`;
    // Dividing by zero leaves the picture as it was, as GnuCOBOL does.
    const exact = q.k === 'bin' && q.op === '/' && exactly(q.a) && exactly(q.b) && (ed.scale || hasV(e));
    if (exact) { this.line(`if (${this.fixed(q.b).code} != 0) {`); this.depth++; this.line(put); this.depth--; this.line('}'); }
    else this.line(put);
  }
  help(m, h) {
    const key = m ? `${m.id}_${h}` : h;
    if (!this.helpers.has(key)) {
      for (const n of NEEDS[h] ?? []) n === '$div' ? this.help(null, 'cob_div') : this.help(m, n);
      this.helpers.set(key, m ? this.dialect(HELPERS[h](m)) : this.common[h]);
    }
    return key;
  }

  /* ---- numbers in bytes */
  inBytes(s) { return rootOf(s).mem; }
  fetch(r) {
    const s = r.sym, m = this.inBytes(s), p = this.place(r), sg = s.signed ? 1 : 0;
    if (r.rm || s.type === 'alnum') throw new CobolError(`${s.name}${r.rm ? '(start:length)' : ''} is text, not a number.`, r.tok);
    const word = () => this.aligned(p) ? m.w(this.at(p, 4)) : `${this.help(m, 'l4')}(${this.at(p)})`;
    if (s.type === 'float') return `intBitsToFloat(${word()})`;
    if (s.usage === 'COMP-3') return `${this.help(m, 'p')}(${this.at(p)}, ${s.digits}, ${sg})`;
    if (!s.usage || s.usage === 'DISPLAY') return `${this.help(m, 'd')}(${this.at(p)}, ${s.digits}, ${sg})`;
    if (s.size === 1) return `${this.help(m, 'l1')}(${this.at(p)}, ${sg})`;
    if (s.usage === 'COMP') return s.size === 2 ? `${this.help(m, 'b2')}(${this.at(p)}, ${sg})` : `${this.help(m, 'b4')}(${this.at(p)})`;
    return s.size === 2 ? `${this.help(m, 'l2')}(${this.at(p)}, ${sg})` : word();
  }
  store(r, v) {
    const s = r.sym, m = this.inBytes(s), p = this.place(r), sg = s.signed ? 1 : 0;
    if (r.rm || s.type === 'alnum') throw new CobolError(`${s.name}${r.rm ? '(start:length)' : ''} is text, and this puts a number there.`, r.tok);
    const word = x => this.aligned(p) ? `${m.w(this.at(p, 4))} = ${x}` : `${this.help(m, 'pl4')}(${this.at(p)}, ${x})`;
    if (s.type === 'float') return word(`floatBitsToInt(${v})`);
    if (s.usage === 'COMP-3') return `${this.help(m, 'pp')}(${this.at(p)}, ${s.digits}, ${sg}, ${v})`;
    if (!s.usage || s.usage === 'DISPLAY') return `${this.help(m, 'pd')}(${this.at(p)}, ${s.digits}, ${sg}, ${v})`;
    if (s.usage === 'COMP') { this.help(null, 'cob_div'); v = `${this.help(null, 'cob_cut')}(${v}, ${10 ** s.digits})`; }
    if (!sg) v = `${this.help(null, 'cob_abs')}(${v})`;
    if (s.size === 1) return `${this.help(m, 'pb')}(${this.at(p)}, ${v})`;
    if (s.usage === 'COMP') return `${this.help(m, s.size === 2 ? 'pb2' : 'pb4')}(${this.at(p)}, ${v})`;
    return s.size === 2 ? `${this.help(m, 'pl2')}(${this.at(p)}, ${v})` : word(v);
  }
  common = {
    cob_div: 'int cob_div(int a, int b) { return a / b; }',
    cob_rem: 'int cob_rem(int a, int b) { return a - a / b * b; }',
    cob_mod: 'int cob_mod(int a, int b) { int r = a - a / b * b; return r != 0 && (r < 0) != (b < 0) ? r + b : r; }',
    cob_abs: 'int cob_abs(int v) { return v < 0 ? -v : v; }',
    cob_cut: 'int cob_cut(int v, int m) { return v < 0 ? -((-v) - cob_div(-v, m) * m) : v - cob_div(v, m) * m; }',
    // Division that cuts toward zero whatever the signs, and rounding half away from zero, for decimals.
    cob_sdiv: 'int cob_sdiv(int a, int b) { int q = abs(a) / abs(b); return (a < 0) != (b < 0) ? -q : q; }',
    cob_round: 'int cob_round(int a, int m) { int q = cob_sdiv(a, m); int r = a - q * m; return r * 2 >= m ? q + 1 : r * 2 <= -m ? q - 1 : q; }',
    cob_mulcut: 'int cob_mulcut(int x, int y, int m) { int ax = abs(x); int ay = abs(y); int hi = ax / m; int v = hi * ay + ((ax - hi * m) * ay) / m; return (x < 0) != (y < 0) ? -v : v; }',
    cob_divk: 'int cob_divk(int a, int b, int k, int m) { int ab = abs(b); int q = abs(a) / ab; int r = abs(a) - q * ab; q = q % m; for (int i = 0; i < k; i++) { r = r * 10; int d = r / ab; q = (q % (m / 10)) * 10 + d; r = r - d * ab; } return (a < 0) != (b < 0) ? -q : q; }',
    cob_fraw: 'int cob_fraw(float x, float m, int s, int r) { return r != 0 ? int(sign(x) * floor(abs(x) * m + 0.5)) : int(x * m); }',
    ...WIDE, w_v: 'ivec2 w_v(int h, int l) { return ivec2(h, l); }',
  };
  intFn(f) { return { ABS: 'abs', MIN: 'min', MAX: 'max' }[f] ?? this.help(null, f); }
  // Reads go through a parameter to the caller's item.
  load(r) {
    if (r.sym.kids.length) throw new CobolError(`${r.sym.name} is a group, not a number.`, r.tok);
    if (this.inBytes(r.sym)) return this.fetch(r);
    if (r.rm) throw new CobolError(`${r.sym.name} is a number, so (start:length) can't pick bytes out of it. A REDEFINES with PIC X can.`, r.tok);
    let { sym, subs } = r;
    while (sym.alias) { subs = [...sym.alias.subs, ...subs]; sym = sym.alias.sym; }
    if (!sym.type) throw new CobolError(`${sym.name} has no PIC and no USAGE, so it has no value.`, r.tok);
    return this.variable(sym, subs);
  }
  index(sym, subs) {
    const d = dimsOf(sym), ix = subs.map(x => isFloat(x) ? this.toInt(this.ex(x, true)) : this.ex(x, false));
    let y = `${ix[0]} - 1`;
    for (let i = 1; i < d.length; i++) y = `(${y}) * ${d[i]} + ${ix[i]} - 1`;
    return y;
  }
  assign(to, e, rounded) {
    this.checkWrite(to);
    this.forget(real(to.sym));
    const m = this.inBytes(to.sym);
    if (!m) return super.assign(to, e, rounded);
    this.line(`${this.store(to, this.rvalue(to, e, rounded))};`);
  }
  checkWrite(r) {
    const m = this.inBytes(r.sym);
    if (m?.constant) throw new CobolError(`${r.sym.name} is a literal in the CALL that got here, so it can't be written to.`, r.tok);
  }

  /* ---- text */
  isText(e) { return e.k === 'str' || (e.k === 'ref' && (!!e.rm || e.sym.type === 'alnum' || (e.sym.kids.length > 0 && !!this.inBytes(e.sym)))); }
  operand(e, tok) {
    if (e.k === 'num' && e.fig) return { fig: 48 };
    if (e.k === 'str' && e.fig) return { fig: e.fig.charCodeAt(0) };
    if (e.k === 'str') { if (!e.v.length) return { fig: 32 }; const m = this.literal(e.v); return { m, p: { c: 0, terms: [] }, n: String(e.v.length), cn: e.v.length, lit: e.v }; }
    if (e.k === 'ref' && e.rm && !this.inBytes(e.sym)) this.load(e);
    if (e.k === 'ref' && e.sym.scale && !e.rm) throw new CobolError(`${e.sym.name} has decimals (V), and GnuCOBOL doesn't treat those as text either. MOVE it to a whole number first.`, e.tok ?? tok);
    if (e.k !== 'ref' || !(this.isText(e) || (this.inBytes(e.sym) && e.sym.type === 'int' && !e.sym.signed && (!e.sym.usage || e.sym.usage === 'DISPLAY')))) throw new CobolError('A number and text can\'t be mixed here. Move the number to an item such as PIC 9(4), in a record with text, and use that.', e.tok ?? tok);
    return { m: this.inBytes(e.sym), p: this.place(e), ...this.sizeOf(e) };
  }
  byte(o) { return o.fig ?? (o.lit ? o.lit.charCodeAt(0) : `${this.help(o.m, 'b')}(${this.at(o.p)})`); }
  textFn(e) {
    const x = e.args[0];
    if (e.f === 'LENGTH') {
      if (x.k === 'str') return String(x.v.length);
      if (x.k !== 'ref' || !this.inBytes(x.sym)) throw new CobolError('FUNCTION LENGTH takes text here.', x.tok ?? this.tok);
      return this.sizeOf(x).n;
    }
    if (!this.isText(x)) throw new CobolError('FUNCTION ORD takes a character.', x.tok ?? this.tok);
    return `(${this.byte(this.operand(x))} + 1)`;
  }
  cond(c) {
    if (c.k !== 'rel' || !(this.isText(c.a) || this.isText(c.b))) return super.cond(c);
    let a = this.operand(c.a), b = this.operand(c.b), op = c.op;
    if (a.fig !== undefined && b.fig !== undefined) return `(${a.fig} ${op} ${b.fig})`;
    if (a.fig !== undefined) { [a, b] = [b, a]; op = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' }[op] ?? op; }
    if (a.cn === 1 && (b.cn === 1 || b.fig !== undefined)) return `(${this.byte(a)} ${op} ${this.byte(b)})`;
    if (b.fig !== undefined) {
      const f = `${a.m.id}_is`; this.help(a.m, 'b');
      if (!this.helpers.has(f)) this.helpers.set(f, this.dialect(`int ${f}(int a, int n, int c) { for (int k = 0; k < n; k++) { int d = ${a.m.id}_b(a + k) - c; if (d != 0) { return d; } } return 0; }`));
      return `(${f}(${this.at(a.p)}, ${a.n}, ${b.fig}) ${op} 0)`;
    }
    const f = `cmp_${a.m.id}_${b.m.id}`; this.help(a.m, 'b'); this.help(b.m, 'b');
    if (!this.helpers.has(f)) this.helpers.set(f, this.dialect(`int ${f}(int a, int n, int b, int m) { for (int k = 0; k < n || k < m; k++) { int d = (k < n ? ${a.m.id}_b(a + k) : 32) - (k < m ? ${b.m.id}_b(b + k) : 32); if (d != 0) { return d; } } return 0; }`));
    return `(${f}(${this.at(a.p)}, ${a.n}, ${this.at(b.p)}, ${b.n}) ${op} 0)`;
  }
  next(name) { return `${name}${this.tmp = (this.tmp ?? 0) + 1}`; }
  moveText(e, t, tok) {
    this.checkWrite(t);
    if (e.k === 'num' && !e.fig) throw new CobolError(`${t.sym.name} is text. Put quotes round the number.`, tok);
    const d = this.operand(t, tok), s = this.operand(e, tok), i = this.intDecl;
    const put = (at, v) => this.line(`${this.help(d.m, 'pb')}(${at}, ${v});`);
    if (d.cn === 1) return put(this.at(d.p), this.byte(s));
    const plus = (p, k) => ({ c: p.c + k, terms: p.terms });
    // Known text into a known place: whole words where they fit.
    if ((s.lit || s.fig !== undefined) && d.cn !== null && d.cn <= 64) {
      const v = k => s.lit ? (k < s.lit.length ? s.lit.charCodeAt(k) : 32) : s.fig;
      for (let k = 0; k < d.cn;) {
        if (k + 4 <= d.cn && this.aligned(plus(d.p, k))) { this.line(`${d.m.w(this.at(plus(d.p, k), 4))} = ${v(k) | v(k + 1) << 8 | v(k + 2) << 16 | v(k + 3) << 24};`); k += 4; }
        else put(this.at(plus(d.p, k)), v(k++));
      }
      return;
    }
    const a = this.next('a'), k = this.next('k');
    this.line('{'); this.depth++;
    this.line(`${i} ${a} = ${this.at(d.p)};`);
    if (s.fig !== undefined) this.line(`for (${i} ${k} = 0; ${k} < ${d.n}; ${k}++) { ${this.help(d.m, 'pb')}(${a} + ${k}, ${s.fig}); }`);
    else {
      const b = this.next('b'), src = q => {
        const get = `${this.help(s.m, 'b')}(${b} + ${q})`;
        return s.cn !== null && d.cn !== null && s.cn >= d.cn ? get : `${q} < ${s.n} ? ${get} : 32`;
      };
      this.line(`${i} ${b} = ${this.at(s.p)};`);
      if (s.m === d.m) {                     // the two may overlap, so start from the end that is safe
        const q = this.next('q'), n = this.next('n');
        this.line(`${i} ${n} = ${d.n};`);
        this.line(`for (${i} ${k} = 0; ${k} < ${n}; ${k}++) { ${i} ${q} = ${a} > ${b} ? ${n} - 1 - ${k} : ${k}; ${this.help(d.m, 'pb')}(${a} + ${q}, ${src(q)}); }`);
      } else this.line(`for (${i} ${k} = 0; ${k} < ${d.n}; ${k}++) { ${this.help(d.m, 'pb')}(${a} + ${k}, ${src(k)}); }`);
    }
    this.depth--; this.line('}');
  }

  /* ---- statements that take a whole record */
  // fn(subscripts) for every element under a reference to `sym` that has `subs` already.
  every(sym, subs, fn) {
    const left = dimsOf(sym).slice(subs.length), more = [];
    for (const n of left) {
      const k = this.next('k');
      this.line(`for (${this.intDecl} ${k} = 1; ${k} <= ${n}; ${k}++) {`); this.depth++;
      more.push({ k: 'raw', code: k });
    }
    fn([...subs, ...more]);
    for (const _ of left) { this.depth--; this.line('}'); }
  }
  clear(sym, subs, tok, top = true) {
    if (!top && (sym.redefines || (sym.name === 'FILLER' && !sym.kids.length))) return;
    if (sym.kids.length) return sym.kids.forEach(k => this.clear(k, subs, tok, false));
    this.every(sym, subs, all => {
      const to = { k: 'ref', sym, subs: all, tok };
      if (sym.type === 'alnum') this.moveText({ k: 'str', v: ' ', fig: ' ' }, to, tok); else this.assign(to, { k: 'num', v: 0, int: true });
    });
  }
  st(s) {
    this.tok = s.tok;
    switch (s.k) {
      case 'set': if (s.to.some(t => t.sym.edit && !t.rm) && s.e.k !== 'str') {
        for (const t of s.to) if (t.sym.edit && !t.rm) this.editTo(t, s.e, t.rounded); else { this.scalar(t); this.assign(t, s.e, t.rounded); }
        return;
      } else if (s.e.k === 'str' || s.to.some(t => this.isText(t))) { for (const t of s.to) { if (s.e.k !== 'str') throw new CobolError(`${t.sym.name} is text, and this puts a number there.`, s.tok); this.moveText(s.e, t, s.tok); } return; } break;
      case 'move': for (const t of s.to) this.move(s.e, t, s.tok); return;
      case 'corr': if (s.op === 'MOVE') {
        for (const t of s.to) {
          let n = 0;
          for (const x of s.a.sym.kids) for (const y of t.sym.kids) if (x.name === y.name && x.name !== 'FILLER' && !(x.kids.length && y.kids.length)) {
            this.move({ k: 'ref', sym: x, subs: s.a.subs, tok: s.tok }, { k: 'ref', sym: y, subs: t.subs, tok: s.tok }, s.tok); n++;
          }
          if (!n) throw new CobolError(`${s.a.sym.name} and ${t.sym.name} have no names in common.`, s.tok);
        }
        return;
      } break;
      case 'init': for (const t of s.to) this.clear(t.sym, t.subs, s.tok); return;
      case 'xcall': {
        const { unit, pin } = s;
        pin.forEach((x, i) => this.line(`${unit.pins[i]} = ${isFloat(x) ? this.toInt(this.ex(x, true)) : this.ex(x, false)};`));
        for (const [p, ref] of unit.copies ?? []) this.move(ref, { k: 'ref', sym: p, subs: [], tok: s.tok }, s.tok);
        // What is known here is known where the callee starts: the facts every CALL of this copy has.
        const here = this.known().map(({ sym, op, v }) => ({ sym, op, v }));
        unit.entry = unit.entry ? unit.entry.filter(f => here.some(g => same(f, g))) : here;
        this.line(`call_${unit.prefix}();`);
        this.forget();
        return;
      }
      case 'if': {
        const before = this.facts, { c, learnt } = this.settled(s.c);
        this.line(c ? `if (${this.cond(c)}) {` : '{');
        this.facts = [...before, ...learnt.map(f => this.remember(f))]; this.body(s.then); this.facts = before;
        if (s.other && c) { this.line('} else {'); this.body(s.other); }
        this.line('}');
        return;
      }
      case 'evaluate': {
        const before = this.facts;
        for (const [i, a] of s.arms.entries()) {
          const { c, learnt } = this.settled(a.c);
          this.line(`${i ? '} else ' : ''}${c ? `if (${this.cond(c)}) ` : ''}{`);
          this.facts = [...before, ...learnt.map(f => this.remember(f))]; this.body(a.body); this.facts = before;
          if (!c) { this.line('}'); return; }
        }
        if (s.other) { this.line('} else {'); this.body(s.other); }
        this.line('}');
        return;
      }
      // A loop comes round again, so nothing known before it holds inside. What it writes is
      // forgotten outside too.
      case 'loop': { const before = this.facts; this.facts = []; super.st(s); this.facts = before; return; }
      case 'call': super.st(s); this.forget(); return;
    }
    super.st(s);
  }

  /* ---- tests already made
   * Inside IF X > 0 AND X < 4, a test of X >= 0 is true. Direct3D 11's shader compiler crashes on some
   * programs that make such a test again, as DRAW-TEXT does after Night Shift had tested the same bounds
   * round its CALL, so cobgl doesn't make it: a test that the IFs round it settle is dropped. A fact is
   * a number, unsubscripted, against a constant; it holds until something writes the number, and a
   * loop, a PERFORM or a CALL forgets them all. */
  fact(c) {
    if (c.k !== 'rel') return null;
    let a = unparen(c.a), b = unparen(c.b), op = c.op, v = this.constant(b);
    if (v === null) { [a, b] = [b, a]; v = this.constant(b); op = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' }[op] ?? op; }
    if (v === null || a.k !== 'ref' || a.subs.length || a.rm) return null;
    let sym = a.sym;
    while (sym.alias) { if (sym.alias.subs.length) return null; sym = sym.alias.sym; }
    if (sym.kids.length || sym.scale || sym.occurs || this.inBytes(a.sym) || this.inBytes(sym)) return null;
    // A whole number is compared as a whole number only with a whole number.
    if (sym.type === 'int') { if (!Number.isInteger(v) || isFloat(b)) return null; }
    else if (sym.type === 'float') v = this.f32 ? Math.fround(v) : v;
    else return null;
    return { sym, op, v };
  }
  constant(e) {
    e = unparen(e);
    if (e.k === 'num' || e.k === 'const') return typeof e.v === 'number' && !e.fig ? e.v : null;
    if (e.k === 'neg') { const v = this.constant(e.a); return v === null ? null : -v; }
    if (e.k === 'fn' && e.f === 'LENGTH') { try { const n = Number(this.textFn(e)); return Number.isInteger(n) ? n : null; } catch { return null; } }
    return null;
  }
  // Whether what is known makes f true.
  implied(f) {
    return this.known().some(g => {
      if (g.sym !== f.sym) return false;
      switch (f.op) {
        case '>': return (g.op === '>' && g.v >= f.v) || ((g.op === '>=' || g.op === '==') && g.v > f.v);
        case '>=': return ['>', '>=', '=='].includes(g.op) && g.v >= f.v;
        case '<': return (g.op === '<' && g.v <= f.v) || ((g.op === '<=' || g.op === '==') && g.v < f.v);
        case '<=': return ['<', '<=', '=='].includes(g.op) && g.v <= f.v;
        case '==': return g.op === '==' && g.v === f.v;
        case '!=': return (g.op === '!=' && g.v === f.v) || (g.op === '==' && g.v !== f.v)
          || (g.op === '>' && g.v >= f.v) || (g.op === '>=' && g.v > f.v) || (g.op === '<' && g.v <= f.v) || (g.op === '<=' && g.v < f.v);
      }
      return false;
    });
  }
  // A condition without the tests that are known to be true (null if that is all of them), and what it shows.
  settled(c) {
    if (!this.facts) return { c, learnt: [] };
    const parts = [], flat = x => x.k === 'and' ? (flat(x.a), flat(x.b)) : parts.push(x);
    flat(c);
    const facts = parts.map(x => this.fact(x));
    const keep = parts.filter((x, i) => !facts[i] || !this.implied(facts[i]));
    return { c: keep.length ? keep.reduce((a, b) => ({ k: 'and', a, b })) : null, learnt: facts.filter(Boolean) };
  }
  remember(f) { const g = { ...f }; this.ever.push(g); return g; }
  known() { return this.facts?.filter(f => !f.dead) ?? []; }
  // Something wrote sym, or, with no sym, anything might have been written.
  forget(sym) { if (!this.facts) return; for (const f of this.ever) if (!sym || f.sym === sym) f.dead = true; }
  move(e, t, tok) {
    const a = e.k === 'ref' ? e : null, group = t.sym.kids.length > 0;
    if (t.sym.edit && !t.rm && !this.isText(e)) { if (a) this.scalar(a); return this.editTo(t, e); }
    if (this.isText(t)) return this.moveText(e, t, tok);
    if (!group) {
      if (this.isText(e)) throw new CobolError(`${t.sym.name} is a number, and this moves text to it.`, tok);
      if (a) this.scalar(a);
      return this.assign(t, e);
    }
    if (!a || !a.sym.kids.length) throw new CobolError('Only a group can be moved to a group here.', tok);
    const x = leaves(a.sym), y = leaves(t.sym), inner = (l, r) => String(dimsOf(l).slice(r.subs.length));
    if (this.inBytes(a.sym) || x.length !== y.length || x.some((l, i) => l.type !== y[i].type || (l.scale ?? 0) !== (y[i].scale ?? 0) || inner(l, a) !== inner(y[i], t))) throw new CobolError(`${a.sym.name} and ${t.sym.name} are laid out differently.`, tok);
    y.forEach((l, i) => this.every(l, t.subs, all => this.assign({ k: 'ref', sym: l, subs: all, tok }, { k: 'ref', sym: x[i], subs: [...a.subs, ...all.slice(t.subs.length)], tok })));
  }

  /* ---- putting the output together */
  // A program as functions: one for each paragraph, and one that starts it as a CALL does.
  // Callers are written first, so that a callee knows what every CALL of it has tested already,
  // and put after their callees, which GLSL wants declared first.
  functions() {
    const parts = [];
    for (const { ps, head, order } of [...this.units].reverse()) {
      this.ps = ps; this.head = head; this.out = [];
      const again = order.some(p => p.body.some(function performs(s) { return (s.k === 'call' && s.name === head.first) || [s.then, s.other, s.body, ...(s.arms ?? []).map(a => a.body)].some(b => b?.some(performs)); }));
      for (const p of order) {
        this.para = p.name; this.ever = [];
        this.facts = p.name === head.first && !again ? (ps.entry ?? []).map(f => this.remember(f)) : [];
        this.line(`${this.voidDecl} ${this.fnName(p.name)}() {`); this.body(p.body); this.line('}'); this.line('');
      }
      this.facts = undefined;
      parts.unshift(this.out);
      if (!ps.prefix) continue;
      this.line(`${this.voidDecl} call_${ps.prefix}() {`); this.depth++;
      const own = this.shared.get(head.name);
      for (const r of own.roots) if (!r.external && (r.section === 'LOCAL-STORAGE' || (r.section === 'WORKING-STORAGE' && own.head.initial))) this.reset(r);
      this.line(`${this.fnName(head.first)}();`);
      this.depth--; this.line('}'); this.line('');
    }
    ({ ps: this.ps, head: this.head } = this.units.at(-1));
    this.out = [];
    return parts.flat();
  }
  // Every 01 that has storage of its own, over all the programs.
  storage() {
    return this.units.flatMap(({ ps, head }) => ps.roots.filter(r => !r.redefines
      && (r.external ? this.externals.get(r.name) === r : r.section === 'LINKAGE' ? !ps.prefix || r.copy : !ps.joined))
      .map(root => ({ root, ps, fresh: root.section === 'LOCAL-STORAGE' || root.section === 'LINKAGE' || head.initial })));
  }
  used_(l) { return l.type && (l.read || l.written); }
  // The words a record of bytes starts with: its VALUEs, and spaces and zeros where there are none.
  image(root) {
    const buf = new Uint8Array(Math.ceil(root.mem.size / 4) * 4);
    const fill = (it, at) => {
      for (let i = 0; i < (it.occurs || 1); i++) {
        const here = at + i * it.size, v = it.value;
        if (it.kids.length) {
          if (v) putBytes(buf, here, { type: 'alnum', bytes: it.size }, v.k === 'num' ? '0'.repeat(it.size) : v.fig ? v.fig.repeat(it.size) : v.v);
          else for (const k of it.kids) if (!k.redefines) fill(k, here + k.at - it.at);
        } else if (it.type === 'alnum') {
          if (v?.k === 'num' && !v.fig) throw new CobolError(`${it.name} is text, and its VALUE is a number.`, it.tok);
          putBytes(buf, here, it, !v ? '' : v.k === 'num' ? '0'.repeat(it.size) : v.fig ? v.fig.repeat(it.size) : v.v);
        } else {
          if (v?.k === 'str') throw new CobolError(`${it.name} is a number, and its VALUE is text.`, it.tok);
          putBytes(buf, here, it, it.type === 'float' ? v?.v ?? 0 : scaled(v?.v ?? 0, it.scale ?? 0), true);
        }
      }
    };
    fill(root, 0);
    return buf;
  }
  // The dials: numbers in WORKING-STORAGE that have a VALUE and that nothing writes to.
  dials() {
    const list = [];
    for (const { root, ps } of this.storage()) {
      if (root.section !== 'WORKING-STORAGE' || root.external || root.mem) continue;
      for (const l of leaves(root)) {
        if (!l.type || !l.read || l.written || !l.value || !l.valueAt?.literal || dimsOf(l).length) continue;
        const range = l.conds?.find(c => c.length === 1 && c[0][1])?.[0], { literal, ...where } = l.valueAt;
        list.push({ name: l.name, id: this.id(l), type: l.type, ...(l.scale ? { scale: l.scale } : {}), value: l.value.v, min: range?.[0].v ?? null, max: range?.[1].v ?? null, ...where, program: ps.head.name });
        l.dial = true;
      }
    }
    return list;
  }
}
// Two items with the same kind can stand for each other in a CALL.
const kind = l => l.type === 'float' ? l.usage : l.type === 'alnum' ? `X${l.bytes}` : `${l.usage ?? 'DISPLAY'} ${l.signed ? 'S' : ''}${l.digits ?? ''}${l.scale ? `V${l.scale}` : ''}`;

const words = buf => Array.from(new Int32Array(buf.buffer, buf.byteOffset, buf.byteLength >> 2));

class Glsl extends Words {
  intDecl = 'int'; boolDecl = 'bool'; voidDecl = 'void'; f32 = true;
  dialect(t) { return t; }
  toFloat(s) { return `float(${s})`; }
  toInt(s) { return `int(${s})`; }
  round(s) { return `int(floor(${s} + 0.5))`; }
  powFn(a, b) { return `pow(${a}, ${b})`; }
  call(e, want) {
    const a = e.args.map(x => this.ex(x, true));
    const n = (g) => `${g}(${a.join(', ')})`;
    switch (e.f) {
      case 'PI': return '3.14159265358979'; case 'E': return '2.71828182845905';
      case 'INTEGER': return n('floor'); case 'INTEGER-PART': return n('trunc');
      case 'FRACTION-PART': return `(${a[0]} - trunc(${a[0]}))`;
      // Whole numbers stay whole: a float has 24 bits, and these have 32.
      case 'MOD': case 'REM': if (!isFloat(e)) return `${this.help(null, e.f === 'MOD' ? 'cob_mod' : 'cob_rem')}(${e.args.map(x => this.ex(x, false)).join(', ')})`;
        return e.f === 'MOD' ? n('mod') : `(${a[0]} - ${a[1]} * trunc(${a[0]} / ${a[1]}))`;
      case 'MIN': case 'MAX': {
        const f = isFloat(e) || want, g = e.f.toLowerCase();
        return e.args.map(x => this.ex(x, f)).reduce((x, y) => `${g}(${x}, ${y})`);
      }
      case 'ABS': case 'SIGN': return `${e.f.toLowerCase()}(${this.ex(e.args[0], isFloat(e) || want)})`;
      default: return n(e.f.toLowerCase());
    }
  }
  variable(s, subs) {
    if (s.tex) {
      const d = dimsOf(s), ix = subs.map(x => isFloat(x) ? `int(${this.ex(x, true)})` : this.ex(x, false));
      const x = ix.at(-1); let y = '0';
      for (let i = 0; i < d.length - 1; i++) y = i ? `(${y}) * ${d[i]} + ${ix[i]} - 1` : `${ix[i]} - 1`;
      return `texelFetch(${s.tex.id}, ivec2(${x} - 1, ${y}), 0)${s.chan}`;
    }
    return subs.length ? `${this.id(s)}[${this.index(s, subs)}]` : this.id(s);
  }
  // A MOVE of one whole texel (a group of a texture's fields, with every subscript given) to a group of the
  // same numbers reads the texel once, where moving the fields one at a time would read it once for each.
  move(e, t, tok) {
    const a = e.k === 'ref' ? e : null, x = a?.sym.kids.length ? leaves(a.sym) : null;
    if (x && x.length > 1 && t.sym.kids.length && !t.subs.length && !this.isText(t) && x.every(l => l.tex && l.tex === x[0].tex && dimsOf(l).length === a.subs.length)) {
      const y = leaves(t.sym);
      if (y.length === x.length && y.every((l, i) => l.type === x[i].type && !l.scale && !dimsOf(l).length && !l.tex)) {
        y.forEach(l => this.checkWrite({ k: 'ref', sym: l, subs: [], tok }));
        const texel = `texel_${this.texels = (this.texels ?? 0) + 1}`;
        this.line(`{ ${x[0].type === 'int' ? 'ivec4' : 'vec4'} ${texel} = ${this.variable({ ...x[0], chan: '' }, a.subs)}; ${y.map((l, i) => `${this.id(l)} = ${texel}${x[i].chan};`).join(' ')} }`);
        return;
      }
    }
    return super.move(e, t, tok);
  }
  checkWrite(r) {
    super.checkWrite(r);
    const s = real(r.sym), m = this.inBytes(r.sym), root = m ? m.root : rootOf(s), at = m ? r.sym : s;
    if (root.section === 'WORKING-STORAGE' && !this.options.memory && !(root.ps.head.initial && !root.external)) {
      throw new CobolError(`${at.name} is in WORKING-STORAGE, which outlives a CALL. A pixel can't write there unless the page keeps it for the next frame (memory: true). Or move it to LOCAL-STORAGE.`, r.tok);
    }
    if (root.section === 'WORKING-STORAGE' && this.vertex && !(root.ps.head.initial && !root.external)) throw new CobolError(`${at.name} is in WORKING-STORAGE, and a vertex program has no pixel to keep it in. Move it to LOCAL-STORAGE.`, r.tok);
    if (s.tex) throw new CobolError(`${s.name} is a texture. It can be read, not written.`, r.tok);
    if (root.passed) throw new CobolError(`${root.name} comes from the vertex program. It can be read, not written.`, r.tok);
    if (m?.uniform) throw new CobolError(`${at.name} is set by the page. It can be read, not written.`, r.tok);
  }
  type(l) { return l.type; }
  value(l) { return l.scale ? this.num(scaled(l.value?.v ?? 0, l.scale), false) : this.num(l.value?.v ?? 0, l.type === 'float'); }
  count(l) { return dimsOf(l).reduce((a, b) => a * b, 1); }
  start(l) { const n = this.count(l), v = this.value(l); return dimsOf(l).length ? `${l.type}[${n}](${Array(n).fill(v).join(', ')})` : v; }
  array(buf) { const w = words(buf); return `int[${w.length}](${w.map(x => x === -2147483648 ? '(-2147483647 - 1)' : x).join(', ')})`; }
  reset(root) {
    if (root.redefines) return;
    if (root.mem) { if (root.mem.written) this.line(`${root.mem.id} = ${this.array(this.image(root))};`); return; }
    for (const l of leaves(root)) if (this.used_(l) && l.written) this.line(`${this.id(l)} = ${this.start(l)};`);
  }
  texture(root, ls) {
    root.id = 'tex_' + this.mangle(root.name);
    if (ls.length > 4) throw new CobolError(`${root.name} has more than four fields, and a texel has four.`, root.tok);
    const isInt = ls[0].type === 'int', v = ls.find(l => l.scale);
    if (v) throw new CobolError(`${v.name} has decimals (V), and a texture holds COMP-1 or whole numbers. Use COMP-1 there.`, v.tok);
    ls.forEach((l, i) => { l.tex = root; l.chan = '.' + 'rgba'[i]; });
    if (!ls.some(l => l.read)) return null;
    return { decl: `uniform highp ${isInt ? 'i' : ''}sampler2D ${root.id};`, sampler: { name: root.name, id: root.id, int: isInt } };
  }
  // A record that lives in textures between frames: its items as words, four to a texel.
  keep(items) {
    const cells = [];
    for (const { root, leaf } of items) {
      if (root.mem) { for (let i = 0; i < Math.ceil(root.mem.size / 4); i++) cells.push({ name: root.name, get: v => `${root.mem.id}[${i}] = ${v};`, put: `${root.mem.id}[${i}]` }); continue; }
      const id = this.id(leaf), f = leaf.type === 'float';
      for (let i = 0; i < this.count(leaf); i++) {
        const cell = dimsOf(leaf).length ? `${id}[${i}]` : id;
        cells.push({ name: leaf.name, get: v => `${cell} = ${f ? `intBitsToFloat(${v})` : v};`, put: f ? `floatBitsToInt(${cell})` : cell });
      }
    }
    return cells;
  }
  emit(sourceName) {
    const main = this.units.at(-1), { ps, head } = main;
    const uniforms = [], samplers = [], decl = [], outs = [], begin = [], end = [], passes = [], received = this.options.from?.passes ?? [];
    this.vertex = ps.roots.some(r => r.section === 'LINKAGE' && r.name === 'VERTEX');
    const dials = this.dials(), live = this.options.dials;
    const kept = [], shared = [];
    let place = null;
    // The records a vertex program writes, in the order of USING: the first is the position.
    const order = [...head.using.map(n => ps.roots.find(r => r.section === 'LINKAGE' && r.name === n)).filter(Boolean), ...ps.roots.filter(r => r.section === 'LINKAGE' && !head.using.includes(r.name))];
    for (const root of order) {
      const ls = leaves(root), hasTable = ls.some(l => dimsOf(l).length), written = root.mem ? root.mem.written : ls.some(l => l.written);
      const from = this.vertex ? null : received.find(r => r.name === root.name);
      if (from) {
        const mine = ls.map(kind).join();
        if (from.kind !== mine) throw new CobolError(`${root.name} is laid out differently in the vertex program.`, root.tok);
        root.passed = true;
        if (root.mem) { root.mem.id = 'v_' + this.mangle(root.name); const id = root.mem.id; root.mem.w = i => `${id}[${i}]`; decl.push(`flat in int ${id}[${Math.ceil(root.mem.size / 4)}];`); }
        else ls.forEach((l, i) => { l.id = `v_${this.mangle(root.name)}_${i}`; decl.push(`${l.type === 'int' ? 'flat ' : ''}in ${l.type} ${l.id};`); });
      } else if (root.mem && !(this.vertex && written)) {
        if (written) throw new CobolError(`${root.name} holds text, so it can't be the colour.`, root.tok);
        root.mem.uniform = true;
        const n = Math.ceil(root.mem.size / 16), id = root.mem.id;
        if (n > 128) throw new CobolError(`${root.name} is ${root.mem.size} bytes. The page can pass a GPU 2048 bytes of text at a time.`, root.tok);
        root.mem.w = i => /^\d+$/.test(i) ? `${id}[${i >> 2}][${i & 3}]` : `${id}[(${i}) >> 2][(${i}) & 3]`;
        if (root.mem.read) { decl.push(`uniform highp ivec4 ${id}[${n}];`); uniforms.push({ name: root.name, id, type: 'bytes', size: root.mem.size }); }
      } else if (hasTable && !root.mem) {
        const t = this.texture(root, ls);
        if (t) { decl.push(t.decl); samplers.push(t.sampler); }
      } else if (root.name === 'PIXEL' && !this.vertex) {
        ls.forEach((l, i) => { l.id = i ? 'PIXEL_Y' : 'PIXEL_X'; decl.push(`float ${l.id};`); });
        begin.push(`PIXEL_X = gl_FragCoord.x;${ls.length > 1 ? ' PIXEL_Y = gl_FragCoord.y;' : ''}`);
      } else if (root.name === 'POINT-AT' && !this.vertex && !written) {
        ls.forEach(l => decl.push(`float ${this.id(l)};`));
        ls.slice(0, 2).forEach((l, i) => begin.push(`${this.id(l)} = ${i ? '1.0 - gl_PointCoord.y' : 'gl_PointCoord.x'};`));
      } else if (root.name === 'VERTEX') {
        ls[0].id = 'gl_VertexID'; if (ls[1]) ls[1].id = 'gl_InstanceID';
      } else if (written && this.vertex && place && root.name === 'POINT-SIZE') {
        decl.push(`float ${this.id(ls[0])} = 1.0;`); end.push(`gl_PointSize = ${this.id(ls[0])};`);
      } else if (written && this.vertex && place) {
        passes.push({ name: root.name, kind: ls.map(kind).join(), fields: ls.map(l => ({ name: l.name, type: l.type })) });
        if (root.mem) {
          const n = Math.ceil(root.mem.size / 4), id = 'v_' + this.mangle(root.name);
          if (n > 16) throw new CobolError(`${root.name} is ${root.mem.size} bytes. A vertex can pass on 64 bytes of text.`, root.tok);
          decl.push(`int ${root.mem.id}[${n}] = ${this.array(this.image(root))};`, `flat out int ${id}[${n}];`);
          end.push(`for (int k = 0; k < ${n}; k++) { ${id}[k] = ${root.mem.id}[k]; }`);
        } else ls.forEach((l, i) => {
          const id = `v_${this.mangle(root.name)}_${i}`;
          decl.push(`${l.type} ${this.id(l)} = ${this.value(l)};`, `${l.type === 'int' ? 'flat ' : ''}out ${l.type} ${id};`); end.push(`${id} = ${this.id(l)};`);
        });
      } else if (written) {
        if (root.mem) throw new CobolError(`${root.name} holds text, so it can't be the position.`, root.tok);
        place ??= root;
        const v = ls.find(l => l.scale);
        if (v) throw new CobolError(`${v.name} has decimals (V), so it can't be the ${this.vertex ? 'position' : 'colour'}. Use COMP-1.`, v.tok);
        ls.forEach(l => { outs.push(l.type === 'int' ? `float(${this.id(l)})` : this.id(l)); decl.push(`${l.type} ${this.id(l)} = ${l.type === 'int' ? '0' : '0.0'};`); });
      } else for (const l of ls) if (l.read) { decl.push(`uniform ${l.type} ${this.id(l)};`); uniforms.push({ name: l.name, id: this.id(l), type: l.type, ...(l.scale ? { scale: l.scale } : {}) }); }
    }
    for (const { root, fresh } of this.storage()) {
      if (root.section === 'LINKAGE' && !root.copy) continue;
      const ls = leaves(root), hasTable = ls.some(l => dimsOf(l).length);
      if (root.external) {
        if (root.mem ? !root.mem.read && !root.mem.written : !ls.some(l => this.used_(l))) continue;
        if (hasTable && !root.mem) { const t = this.texture(root, ls); if (t) { decl.push(t.decl); samplers.push(t.sampler); } continue; }
        shared.push(root);
        if (root.mem) decl.push(`int ${root.mem.id}[${Math.ceil(root.mem.size / 4)}];`);
        else ls.forEach(l => decl.push(`${l.type} ${this.id(l)}${dimsOf(l).length ? `[${this.count(l)}]` : ''};`));
        continue;
      }
      const ws = root.section === 'WORKING-STORAGE';
      if (root.mem) {
        if (!root.mem.read && !root.mem.written) continue;
        const buf = this.image(root);
        decl.push(`${ws && !root.mem.written ? 'const ' : ''}int ${root.mem.id}[${buf.length >> 2}] = ${this.array(buf)};`);
        if (!fresh && root.mem.written) kept.push({ root });
        continue;
      }
      for (const l of ls) {
        if (!this.used_(l)) continue;
        const n = this.count(l), t = dimsOf(l).length;
        if (l.dial && live) { decl.push(`uniform ${l.type} ${this.id(l)};`); continue; }
        decl.push(`${ws && !l.written ? 'const ' : ''}${l.type} ${this.id(l)}${t ? `[${n}]` : ''} = ${this.start(l)};`);
        if (!fresh && l.written) kept.push({ root, leaf: l });
      }
    }
    for (const u of this.units) for (const p of u.ps.pins ?? []) decl.push(`int ${p};`);
    const tok = ps.paras.get(head.first).tok;
    if (!outs.length) throw new CobolError('This program never writes to a LINKAGE item, so it has no colour.', tok);
    while (outs.length < 4) outs.push(outs.length === 3 ? '1.0' : '0.0');

    const body = this.functions();

    // WORKING-STORAGE that is written, and EXTERNAL records, come from last frame's
    // textures and go to this frame's.
    let location = 1;
    const mrt = [], here = 'ivec2(gl_FragCoord.xy)';
    const lodge = (items, name, writes, onlyIf) => {
      const cells = this.keep(items), n = Math.ceil(cells.length / 4), ids = [], locations = [];
      if (onlyIf) begin.push(`if (cobgl_fresh == 0) {`);
      for (let t = 0; t < n; t++) {
        ids.push(`${name}_${t}`);
        decl.push(`uniform highp isampler2D ${name}_${t};`);
        begin.push(`{ ivec4 w = texelFetch(${name}_${t}, ${here}, 0); ${cells.slice(t * 4, t * 4 + 4).map((c, i) => c.get('w.' + 'xyzw'[i])).join(' ')} }`);
        if (!writes) continue;
        mrt.push(`layout(location = ${location}) out highp ivec4 to_${name}_${t};`); locations.push(location++);
        end.push(`to_${name}_${t} = ivec4(${[0, 1, 2, 3].map(i => cells[t * 4 + i]?.put ?? '0').join(', ')});`);
      }
      if (onlyIf) begin.push('}');
      return { ids, locations, fields: cells.map(c => c.name) };
    };
    let state = null;
    const externals = [];
    if (kept.length || shared.length) {
      if (this.vertex) throw new CobolError(`${(kept[0]?.root ?? shared[0]).name} is kept for each pixel, and a vertex program has none.`, (kept[0]?.root ?? shared[0]).tok);
      if (!this.options.memory) throw new CobolError(`${(kept[0]?.root ?? shared[0]).name} is ${kept.length ? 'WORKING-STORAGE that outlives a CALL' : 'EXTERNAL'}, so the page has to keep it from frame to frame (memory: true).`, (kept[0]?.root ?? shared[0]).tok);
      if (kept.length) { decl.push('uniform int cobgl_fresh;'); state = { fresh: 'cobgl_fresh', ...lodge(kept, 'state', true, true) }; }
      for (const root of shared) {
        const ls = leaves(root), w = root.mem ? root.mem.written : ls.some(l => l.written);
        externals.push({ name: root.name, kind: ls.map(kind).join(), written: w, ...lodge(root.mem ? [{ root }] : ls.map(leaf => ({ root, leaf })), 'ext_' + this.mangle(root.name), w, false) });
      }
      if (location > 8) throw new CobolError(`This program keeps ${(location - 1) * 4} words for each pixel, and a GPU has room for 28.`, (kept[0]?.root ?? shared[0]).tok);
    }
    const result = this.vertex ? 'gl_Position' : 'fragment';
    const code = ['#version 300 es', `// ${sourceName ?? head.name}: compiled from COBOL by cobgl. Do not edit; edit the COBOL.`,
      'precision highp float;', 'precision highp int;', ...(this.vertex ? [] : [`${mrt.length ? 'layout(location = 0) ' : ''}out vec4 fragment;`]), ...mrt,
      ...[...this.literals.values()].filter(m => this.helpers.has(m.id + '_b')).map(m => `const int ${m.id}[${m.bytes.length >> 2}] = ${this.array(m.bytes)};`),
      ...decl, '', ...[...(this.powers ?? [])].sort((a, b) => a - b).map(n => wholePower(n, 'float ', 'float ')), ...this.helpers.values(), '',
      ...body, 'void main() {', ...begin.map(l => '  ' + l), `  ${this.fnName(head.first)}();`,
      `  ${result} = vec4(${outs.slice(0, 4).join(', ')});`, ...end.map(l => '  ' + l), '}'].join('\n');
    return { code, uniforms, samplers, dials, state, externals, ...(this.vertex ? { passes } : {}) };
  }
}

class Js extends Words {
  intDecl = 'let'; boolDecl = 'let'; voidDecl = 'function';
  dialect(t) { return t.replace(/^(?:int|void) (\w+)\(([^)]*)\)/, (_, n, a) => `function ${n}(${a.replace(/int /g, '')})`).replace(/\bint (?=\w+ =)/g, 'let '); }
  common = { ...this.common, cob_div: 'function cob_div(a, b) { return Math.trunc(a / b); }', cob_abs: 'const cob_abs = Math.abs;', cob_cut: 'function cob_cut(v, m) { return v % m; }',
    cob_sdiv: 'function cob_sdiv(a, b) { return Math.trunc(a / b); }',
    cob_mulcut: 'function cob_mulcut(x, y, m) { const ax = Math.abs(x), ay = Math.abs(y), hi = Math.trunc(ax / m), v = hi * ay + Math.trunc(((ax - hi * m) * ay) / m); return (x < 0) !== (y < 0) ? -v : v; }',
    cob_divk: 'function cob_divk(a, b, k, m) { const ab = Math.abs(b); let q = Math.trunc(Math.abs(a) / ab), r = Math.abs(a) - q * ab; q %= m; for (let i = 0; i < k; i++) { r *= 10; const d = Math.trunc(r / ab); q = (q % (m / 10)) * 10 + d; r -= d * ab; } return (a < 0) !== (b < 0) ? -q : q; }',
    cob_round: 'function cob_round(a, m) { const q = Math.trunc(a / m), r = a - q * m; return r * 2 >= m ? q + 1 : r * 2 <= -m ? q - 1 : q; }',
    // A float to a decimal: GnuCOBOL cuts the binary fraction exactly, so 2.9, which is 2.8999..., is 2.89.
    cob_fraw: 'function cob_fraw(x, m, s, r) { if (!(Math.abs(x) < 1e21)) return Math.trunc(x * m); const [a, b] = Math.abs(x).toFixed(100).split(\'.\'); let v = Number(a + b.slice(0, s)); if (r && b[s] >= \'5\') v++; return x < 0 ? -v : v; }',
    // What the page put in L, as the whole number a decimal item holds.
    cob_scaled: `const cob_scaled = ${scaled.toString().replace(/^function scaled/, 'function')};`,
    ...Object.fromEntries(Object.entries(WIDE).map(([k, v]) => [k, wideJs(v)])) };
  intFn(f) { return { ABS: 'Math.abs', MIN: 'Math.min', MAX: 'Math.max' }[f] ?? this.help(null, f); }
  toFloat(s) { return s; }
  toInt(s) { return `Math.trunc(${s})`; }
  round(s) { return `Math.floor(${s} + 0.5)`; }
  powFn(a, b) { return `Math.pow(${a}, ${b})`; }
  num(v) { return String(v); }
  call(e) {
    const a = e.args.map(x => this.ex(x, true));
    switch (e.f) {
      case 'PI': return 'Math.PI'; case 'E': return 'Math.E';
      case 'INTEGER': return `Math.floor(${a[0]})`; case 'INTEGER-PART': return `Math.trunc(${a[0]})`;
      case 'FRACTION-PART': return `(${a[0]} % 1)`;
      case 'MOD': return `$mod(${a[0]}, ${a[1]})`; case 'REM': return `(${a[0]} % ${a[1]})`;
      default: return `Math.${e.f.toLowerCase()}(${a.join(', ')})`;
    }
  }
  // The page's numbers are in L. A decimal is kept as its digits while the program runs, and goes back to L as a number.
  mine(s) { const root = rootOf(s); return (root.section === 'LINKAGE' && !root.copy) || root.external; }
  variable(s, subs) {
    const base = this.mine(s) ? (s.scale ? 'lk_' : 'L.') + this.id(s) : this.id(s);
    return subs.length ? `${base}[${this.index(s, subs)}]` : base;
  }
  reset(root) {
    if (root.redefines) return;
    if (root.mem) { this.line(`${root.mem.id}.set([${words(this.image(root))}]);`); return; }
    for (const l of leaves(root)) if (l.type) { const v = l.scale ? scaled(l.value?.v ?? 0, l.scale) : l.value?.v ?? 0; this.line(dimsOf(l).length ? `${this.id(l)}.fill(${v});` : `${this.id(l)} = ${v};`); }
  }
  emit() {
    const { ps, head } = this.units.at(-1), keep = [], link = [], dials = this.dials(), enter = [], leave = [];
    for (const { root } of this.storage()) {
      const mine = (root.section === 'LINKAGE' && !root.copy) || root.external;
      if (root.mem) {
        keep.push(`const ${root.mem.id} = new Int32Array([${words(this.image(root))}]);`);
        if (mine) link.push(`${this.id(root)}: new Uint8Array(${root.mem.id}.buffer, 0, ${root.mem.size})`);
        continue;
      }
      for (const l of leaves(root)) {
        if (!l.type) continue;
        const n = dimsOf(l).reduce((a, b) => a * b, 1), table = dimsOf(l).length > 0, v = this.num(l.scale ? scaled(l.value?.v ?? 0, l.scale) : l.value?.v ?? 0);
        const fresh = `new ${l.type === 'int' && !l.scale ? 'Int32Array' : 'Float64Array'}(${n})`;
        if (mine && l.scale) {
          const id = this.id(l), raw = `lk_${id}`, m = 10 ** l.scale, f = this.help(null, 'cob_scaled');
          link.push(`${id}: ${table ? fresh : 0}`);
          keep.push(table ? `const ${raw} = ${fresh};` : `let ${raw} = 0;`);
          enter.push(table ? `for (let k = 0; k < ${n}; k++) ${raw}[k] = ${f}(L.${id}[k], ${l.scale});` : `${raw} = ${f}(L.${id}, ${l.scale});`);
          leave.push(table ? `for (let k = 0; k < ${n}; k++) L.${id}[k] = ${raw}[k] / ${m};` : `L.${id} = ${raw} / ${m};`);
        } else if (mine) link.push(`${this.id(l)}: ${table ? fresh : 0}`);
        else keep.push(table ? `const ${this.id(l)} = ${fresh}${v !== '0' ? `.fill(${v})` : ''};` : `let ${this.id(l)} = ${v};`);
      }
    }
    for (const u of this.units) for (const p of u.ps.pins ?? []) keep.push(`let ${p} = 0;`);
    const body = this.functions();
    this.out = []; this.depth = 0;
    this.ps = ps;
    for (const r of ps.roots) if (!r.external && (r.section === 'LOCAL-STORAGE' || (r.section === 'WORKING-STORAGE' && head.initial))) this.reset(r);
    const fresh = this.out;
    const bits = 'const $b = new DataView(new ArrayBuffer(4)), floatBitsToInt = v => ($b.setFloat32(0, v), $b.getInt32(0)), intBitsToFloat = v => ($b.setInt32(0, v), $b.getFloat32(0));';
    const code = ['"use strict";', 'const $mod = (a, b) => a - b * Math.floor(a / b);', ...(body.concat(...this.helpers.values()).some(l => /BitsTo/.test(l)) ? [bits] : []),
      ...[...(this.powers ?? [])].map(n => wholePower(n, 'function ', '')),
      ...[...this.literals.values()].map(m => `const ${m.id} = new Int32Array([${words(m.bytes)}]);`),
      ...keep, ...this.helpers.values(), `const L = { ${link.join(', ')} };`, ...body,
      `function RUN() { ${[...fresh, ...enter].join(' ')} ${this.fnName(head.first)}();${leave.length ? ' ' + leave.join(' ') : ''} }`, 'return { L, RUN };'].join('\n');
    return { code, dials };
  }
}

/* --------------------------------------------------------------- the C target */

// On a CPU storage is bytes, as it is for GnuCOBOL. Every 01 is a run of bytes in
// one block, a group is the bytes of its items, REDEFINES shares them, and BY
// REFERENCE passes the address of the first one. That is what lets a program
// hand an epoll_event table to the C library and read it back.
//
// The program falls from one paragraph into the next, as COBOL does. A program
// with PROCEDURE DIVISION USING is a subprogram, with GnuCOBOL's calling
// convention (PROGRAM-ID LANGUAGE-TEST is the C function LANGUAGE__TEST), and
// any other is a main program.

const C_PRELUDE = `#ifndef _GNU_SOURCE
#define _GNU_SOURCE
#endif
#include <stdint.h>
#include <string.h>
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <setjmp.h>
#include <stdbool.h>
#ifdef __SSE2__
#include <emmintrin.h>
#endif
#ifdef __APPLE__
#define COB_SYM(n) __asm__("_" n)
#else
#define COB_SYM(n) __asm__(n)
#endif
typedef int8_t cob_i1 __attribute__((aligned(1), may_alias));
typedef uint8_t cob_u1 __attribute__((aligned(1), may_alias));
typedef int16_t cob_i2 __attribute__((aligned(1), may_alias));
typedef uint16_t cob_u2 __attribute__((aligned(1), may_alias));
typedef int32_t cob_i4 __attribute__((aligned(1), may_alias));
typedef uint32_t cob_u4 __attribute__((aligned(1), may_alias));
typedef int64_t cob_i8 __attribute__((aligned(1), may_alias));
typedef uint64_t cob_u8 __attribute__((aligned(1), may_alias));
typedef float cob_f4 __attribute__((aligned(1), may_alias));
typedef double cob_f8 __attribute__((aligned(1), may_alias));
/* Text compares as GnuCOBOL's does: the shorter side is padded with spaces. */
static inline int cob_cmp(const unsigned char *a, long long an, const unsigned char *b, long long bn) {
  long long n = an < bn ? an : bn, i;
  if (n > 0) { int r = memcmp(a, b, (size_t)n); if (r) return r; }
  for (i = n < 0 ? 0 : n; i < an; i++) if (a[i] != ' ') return a[i] < ' ' ? -1 : 1;
  for (i = n < 0 ? 0 : n; i < bn; i++) if (b[i] != ' ') return ' ' < b[i] ? -1 : 1;
  return 0;
}
static inline int cob_cmpfill(const unsigned char *a, long long an, unsigned char c) {
  for (long long i = 0; i < an; i++) if (a[i] != c) return a[i] < c ? -1 : 1;
  return 0;
}
static inline void cob_mv(unsigned char *d, long long dn, const unsigned char *s, long long sn) {
  if (dn <= 0) return;
  if (sn >= dn) memmove(d, s, (size_t)dn);
  else { if (sn > 0) memmove(d, s, (size_t)sn); memset(d + (sn > 0 ? sn : 0), ' ', (size_t)(dn - (sn > 0 ? sn : 0))); }
}
static inline void cob_fill(unsigned char *d, long long dn, unsigned char c) { if (dn > 0) memset(d, c, (size_t)dn); }
static inline long long cob_minll(long long a, long long b) { return a < b ? a : b; }
static inline long long cob_maxll(long long a, long long b) { return a > b ? a : b; }
static inline double cob_mod(double a, double b) { return a - b * floor(a / b); }
/* Decimals are whole numbers: cut toward zero, round half away from zero, and a double cut as GnuCOBOL cuts it. */
static inline long long cob_sdiv(long long a, long long b) { return a / b; }
static inline long long cob_cut(long long v, long long m) { return v % m; }
static inline long long cob_round(long long a, long long m) { long long q = a / m, r = a - q * m; return r * 2 >= m ? q + 1 : r * 2 <= -m ? q - 1 : q; }
static inline long long cob_mulcut(long long x, long long y, long long m) { long long ax = llabs(x), ay = llabs(y), hi = ax / m, v = hi * ay + ((ax - hi * m) * ay) / m; return (x < 0) != (y < 0) ? -v : v; }
static inline long long cob_divk(long long a, long long b, int k, long long m) { long long ab = llabs(b), q = llabs(a) / ab % m, r = llabs(a) - llabs(a) / ab * ab; for (int i = 0; i < k; i++) { r *= 10; long long d = r / ab; q = q % (m / 10) * 10 + d; r -= d * ab; } return (a < 0) != (b < 0) ? -q : q; }
static inline long long cob_fraw(double x, double m, int s, int r) {
  char b[400]; long long v = 0; const char *p = b;
  if (!(fabs(x) < 1e18)) return (long long)(x * m);
  snprintf(b, sizeof b, "%.80f", fabs(x));
  for (; *p && *p != '.'; p++) v = v * 10 + (*p - '0');
  if (*p == '.') p++;
  for (int k = 0; k < s; k++) v = v * 10 + (*p ? *p++ - '0' : 0);
  if (r && *p >= '5') v++;
  return x < 0 ? -v : v;
}
static void cob_stop(void) { fflush(stdout); exit(0); }
/* The first byte c at p or after it; the caller knows there is one. */
static inline const unsigned char *cob_scan(const unsigned char *p, int c) {
#ifdef __GLIBC__
  return (const unsigned char *)rawmemchr(p, c);
#else
  while (*p != (unsigned char)c) p++;
  return p;
#endif
}
/* How many of the n bytes from p come before the first one that ends a scan: one of
   c0..c3, or with neg one that is none of them; n when none does. Past the first two
   bytes it looks at 16 at a time, in whole aligned blocks, which never cross a page. */
static inline long long cob_span(const unsigned char *p, long long n, int neg, unsigned char c0, unsigned char c1, unsigned char c2, unsigned char c3) {
  long long i = 0;
  if (n <= 0) return 0;
  for (; i < n && i < 2; i++) { unsigned char b = p[i]; if ((b == c0 || b == c1 || b == c2 || b == c3) != !!neg) return i; }
  if (i >= n) return n;
#ifdef __SSE2__
  {
    const __m128i v0 = _mm_set1_epi8((char)c0), v1 = _mm_set1_epi8((char)c1), v2 = _mm_set1_epi8((char)c2), v3 = _mm_set1_epi8((char)c3);
    const unsigned char *a = (const unsigned char *)((uintptr_t)(p + i) & ~(uintptr_t)15);
    long long at = (long long)(a - p);
    unsigned skip = (unsigned)(i - at);
    for (;;) {
      __m128i x = _mm_load_si128((const __m128i *)(const void *)a);
      unsigned m = (unsigned)_mm_movemask_epi8(_mm_or_si128(_mm_or_si128(_mm_cmpeq_epi8(x, v0), _mm_cmpeq_epi8(x, v1)), _mm_or_si128(_mm_cmpeq_epi8(x, v2), _mm_cmpeq_epi8(x, v3))));
      if (neg) m ^= 0xffffu;
      m &= 0xffffu << skip; skip = 0;
      if (m) { long long r = at + __builtin_ctz(m); return r < n ? r : n; }
      a += 16; at += 16;
      if (at >= n) return n;
    }
  }
#else
  for (; i < n; i++) { unsigned char b = p[i]; if ((b == c0 || b == c1 || b == c2 || b == c3) != !!neg) return i; }
  return n;
#endif
}
typedef void (*cob_fn)(void);`;

const cstr = v => '"' + [...v].map(ch => {
  const c = ch.charCodeAt(0);
  return c >= 32 && c < 127 && !'"\\?'.includes(ch) ? ch : '\\' + c.toString(8).padStart(3, '0');
}).join('') + '"';

class C extends Backend {
  intDecl = 'long long'; boolDecl = 'int';
  limit = 9223372036854775807; wideLimit = null; room = 'a CPU\'s whole numbers hold 18';
  intFn(f) { return { ABS: 'llabs', MIN: 'cob_minll', MAX: 'cob_maxll' }[f] ?? f; }
  raw(r) { return `((long long)${this.load(r)})`; }
  toFloat(s) { return `((double)${s})`; }
  toInt(s) { return `((long long)(${s}))`; }
  round(s) { return `((long long)floor(${s} + 0.5))`; }
  powFn(a, b) { return `pow(${a}, ${b})`; }
  num(v, float) {
    if (float) return super.num(v, true);
    const t = Math.trunc(v);
    return Math.abs(t) > 2147483647 ? `${t}LL` : String(t);
  }
  call(e, want) {
    const a = e.args.map(x => this.ex(x, true));
    switch (e.f) {
      case 'PI': return '3.14159265358979323846'; case 'E': return '2.71828182845904523536';
      case 'INTEGER': return `floor(${a[0]})`; case 'INTEGER-PART': return `trunc(${a[0]})`;
      case 'FRACTION-PART': return `(${a[0]} - trunc(${a[0]}))`;
      case 'MOD': case 'REM': { const c = `${e.f === 'MOD' ? 'cob_mod' : 'fmod'}(${a[0]}, ${a[1]})`; return isFloat(e) ? c : this.toInt(c); }
      case 'MIN': case 'MAX': {
        const f = isFloat(e) || want, g = f ? 'f' + e.f.toLowerCase() : 'cob_' + e.f.toLowerCase() + 'll';
        return e.args.map(x => this.ex(x, f)).reduce((x, y) => `${g}(${x}, ${y})`);
      }
      case 'ABS': return isFloat(e) || want ? `fabs(${this.ex(e.args[0], true)})` : `llabs(${this.ex(e.args[0], false)})`;
      case 'SIGN': { const f = isFloat(e) || want, x = this.ex(e.args[0], f); return `(${x} > 0) - (${x} < 0)`; }
      default: return `${e.f.toLowerCase()}(${a.join(', ')})`;
    }
  }

  /* ---- storage */
  ctype(s) {
    if (s.type === 'float') return `cob_f${s.bytes}`;
    return `cob_${s.signed ? 'i' : 'u'}${s.bytes}`;
  }
  leafBytes(it) {
    if (it.type === 'alnum' || it.type === 'float') return it.bytes;
    if (it.type === 'int') {
      if (it.bytes) return it.bytes;
      if (it.usage === 'COMP-5') { const d = it.digits; it.bytes = d <= 2 ? 1 : d <= 4 ? 2 : d <= 9 ? 4 : d <= 18 ? 8 : 0; if (it.bytes) return it.bytes; }
      throw new CobolError(it.usage === 'COMP'
        ? `${it.name} is COMP, which GnuCOBOL keeps big-endian and cut to its digits. The C target has COMP-5 and BINARY-LONG.`
        : `${it.name} is a number in DISPLAY form, which the C target doesn't have yet. Use COMP-5 or BINARY-LONG.`, it.tok);
    }
    throw new CobolError(`${it.name} has no PIC and no USAGE, so it has no size.`, it.tok);
  }
  layout() {
    for (const it of this.ps.all) {
      if (it.external) throw new CobolError(`${it.name} is EXTERNAL, and the C target doesn't have that.`, it.tok);
      if (it.any) throw new CobolError(`${it.name} is ANY LENGTH, and the C target doesn't have that.`, it.tok);
    }
    const blocks = { 'WORKING-STORAGE': 0, 'LOCAL-STORAGE': 0 };
    this.lk = [];
    for (const r of this.ps.roots) {
      this.lay(r, 0);
      if (r.section === 'LINKAGE') { r.base = `cob_lk${this.lk.length}`; this.lk.push(r); continue; }
      const block = r.section === 'WORKING-STORAGE' ? 'cob_ws' : 'cob_ls';
      if (r.redefines) { r.base = r.redefines.base; r.off = r.redefines.off; blocks[r.section] = Math.max(blocks[r.section], r.off + r.span); continue; }
      r.off = Math.ceil(blocks[r.section] / 16) * 16;
      r.base = block;
      blocks[r.section] = r.off + r.span;
    }
    this.sizes = blocks;
  }
  // The address of the first byte a reference names, and how many bytes.
  addr(r) {
    const root = rootOf(r.sym), occ = [];
    for (let a = r.sym; a; a = a.parent) if (a.occurs) occ.unshift(a);
    let c = (root.off ?? 0) + r.sym.at; const terms = [];
    const idx = x => isFloat(x) ? `(long long)(${this.ex(x, true)})` : this.ex(x, false);
    r.subs.forEach((x, i) => { if (x.k === 'num' && x.int) c += (x.v - 1) * occ[i].size; else terms.push(`(${idx(x)} - 1) * ${occ[i].size}`); });
    if (r.rm) { const st = r.rm.start; if (st.k === 'num' && st.int) c += st.v - 1; else terms.push(`(${idx(st)} - 1)`); }
    return `(${root.base}${c ? ' + ' + c : ''}${terms.map(t => ' + ' + t).join('')})`;
  }
  // [C expression, the length if it is known now]
  size(r) {
    const n = r.sym.size;
    if (!r.rm) return [String(n), n];
    const { start, len } = r.rm;
    if (len) return len.k === 'num' && len.int ? [String(len.v), len.v] : [`(${this.ex(len, false)})`, null];
    if (start.k === 'num' && start.int) return [String(n - start.v + 1), n - start.v + 1];
    return [`(${n} - (${this.ex(start, false)} - 1))`, null];
  }
  textFn(e) {
    const x = e.args[0];
    if (e.f === 'LENGTH') return x.k === 'str' ? String(x.v.length) : `(long long)${this.size(x)[0]}`;
    const t = this.text(x, 'FUNCTION ORD');
    return `(${t.byte ?? t.fig ?? `${t.p}[0]`} + 1)`;
  }
  isText(e) { return e.k === 'str' || (e.k === 'ref' && (!!e.rm || e.sym.kids.length > 0 || e.sym.type === 'alnum')); }
  // A text operand: pointer, length, its length now if known, and its one byte if it is one.
  text(e, why) {
    if (e.k === 'str') {
      if (e.fig) return { fig: e.fig.charCodeAt(0) };
      const ch = e.v.length === 1 ? e.v.charCodeAt(0) : null;
      return { p: `(const unsigned char *)${cstr(e.v)}`, n: String(e.v.length), cn: e.v.length, byte: ch };
    }
    if (e.k === 'num' && e.fig === '0') return { fig: 48 };
    if (e.k === 'num' && e.int && e.v >= 0) return this.text({ k: 'str', v: String(e.v) });
    if (e.k !== 'ref' || !this.isText(e)) throw new CobolError(`${why}: a number and text can't be mixed here yet. Use text on both sides.`, e.tok ?? this.tok);
    const p = this.addr(e), [n, cn] = this.size(e);
    return { p, n, cn, byte: cn === 1 ? `${p}[0]` : null };
  }
  load(r) {
    const s = r.sym;
    if (r.rm || s.kids.length || s.type === 'alnum') throw new CobolError(`${r.rm ? `${s.name}(start:length)` : s.name} is text, not a number.`, r.tok);
    return `(*(${this.ctype(s)} *)${this.addr(r)})`;
  }
  // PERFORM UNTIL T(V:1) = C ADD 1 TO V END-PERFORM, a scan for a byte
  // that the program knows is there (often one it put after the data), is
  // a call of the C library, which looks at many bytes at a time. So is a
  // scan for any of up to four bytes (T(V:1) = A OR T(V:1) = B ...), or past
  // them (T(V:1) NOT = A AND T(V:1) NOT = B ...), with or without a limit
  // (V > N OR ..., V >= N OR ...), as cob_span.
  loop(s) {
    const scan = this.scan(s);
    if (!scan) return super.loop(s);
    const n = this.tmp = (this.tmp ?? 0) + 1, v = scan.v;
    this.line(`{ const unsigned char *cob_p${n} = ${scan.at};`);
    if (scan.one) {
      this.line(`  ${v} = ((long long)${v}) + (cob_scan(cob_p${n}, ${scan.set[0]}) - cob_p${n}); }`);
      return;
    }
    const lim = scan.bound ? `${scan.bound} - ((long long)${v})` : '9223372036854775807LL';
    const c = [0, 1, 2, 3].map(i => scan.set[i] ?? scan.set[0]);
    this.line(`  ${v} = ((long long)${v}) + cob_span(cob_p${n}, ${lim}, ${scan.neg ? 1 : 0}, ${c.join(', ')}); }`);
  }
  scan(s) {
    if (s.times || s.v || s.after || s.body.length !== 1) return null;
    const b = s.body[0], c = s.until, one = e => e && e.k === 'num' && e.int && e.v === 1 && !e.fig;
    if (b.k !== 'acc' || b.op !== '+' || b.to.length !== 1 || b.to[0].rounded || !one(b.e)) return null;
    const t0 = b.to[0], v = t0.sym, root = rootOf(v);
    if (t0.subs.length || t0.rm || v.kids.length || v.type !== 'int' || v.scale || ![1, 2, 4, 8].includes(v.size)) return null;
    if (root.section === 'LINKAGE' || !root.base) return null;
    for (let a = v; a; a = a.parent) if (a.occurs) return null;
    if (!c || !['rel', 'or', 'and'].includes(c.k)) return null;
    const isV = e => e && e.k === 'ref' && e.sym === v && !e.subs.length && !e.rm;
    const mentions = e => { const w = x => !!x && typeof x === 'object' && (Array.isArray(x) ? x.some(w) : x.k === 'ref' && x.sym === v ? true : Object.entries(x).some(([key, y]) => key !== 'tok' && key !== 'sym' && key !== 'c' && w(y))); return w(e); };
    // What the loop reads, besides V itself, must lie outside V's record, so that stepping V changes nothing else.
    const refs = [];
    const see = e => {
      if (!e || typeof e !== 'object') return;
      if (Array.isArray(e)) return e.forEach(see);
      if (e.k === 'ref' && e.sym) { if (!isV(e)) refs.push(e); see(e.subs); if (e.rm) { see(e.rm.start); see(e.rm.len); } return; }
      for (const [key, x] of Object.entries(e)) if (key !== 'tok' && key !== 'sym' && key !== 'c') see(x);
    };
    see(c);
    const [lo, hi] = [root.off, root.off + root.span];
    for (const r of refs) {
      const q = rootOf(r.sym);
      if (r.sym === v || q.section === 'LINKAGE' || !q.base) return null;
      if (q.base === root.base && q.off < hi && lo < q.off + q.span) return null;
    }
    // T(V:1) compared with one byte: where T(V:1) is, and the byte
    const byteOf = r => {
      for (const [t, ch] of [[r.a, r.b], [r.b, r.a]]) {
        if (!t || t.k !== 'ref' || !t.rm || !isV(t.rm.start) || !one(t.rm.len)) continue;
        if (t.sym.type !== 'alnum' && !t.sym.kids.length) continue;
        if (mentions(t.subs) || mentions(ch)) continue;
        this.tok = s.tok;
        const x = this.text(ch, 'In this comparison');
        const byte = x.fig ?? (x.cn === 1 ? (x.byte ?? `${x.p}[0]`) : null);
        if (byte === null) continue;
        return { at: this.addr(t), byte };
      }
      return null;
    };
    const flat = (e, k) => e.k === k ? [...flat(e.a, k), ...flat(e.b, k)] : [e];
    const whole = e => e && !mentions(e) && (e.k === 'num' ? e.int && !e.fig : e.k === 'ref' && e.sym.type === 'int' && !e.sym.scale && !e.rm && !e.sym.kids.length);
    let bound = null, eq = [], neg = null;
    for (const t of flat(c, 'or')) {
      if (t.k === 'rel' && (t.op === '>' || t.op === '>=') && isV(t.a) && whole(t.b)) {
        if (bound) return null;
        bound = t.op === '>' ? `(${this.ex(t.b)} + 1)` : `(${this.ex(t.b)})`;
        continue;
      }
      if (t.k === 'rel' && t.op === '==') { const x = byteOf(t); if (!x) return null; eq.push(x); continue; }
      if (t.k === 'rel' && t.op === '!=' || t.k === 'and') {
        if (neg) return null;
        neg = [];
        for (const p of flat(t, 'and')) {
          if (p.k !== 'rel' || p.op !== '!=') return null;
          const x = byteOf(p); if (!x) return null; neg.push(x);
        }
        continue;
      }
      return null;
    }
    if (neg && eq.length) return null;
    const set = neg ?? eq;
    if (!set.length || set.length > 4 || set.some(x => x.at !== set[0].at)) return null;
    return { at: set[0].at, set: set.map(x => x.byte), neg: !!neg, bound, one: !neg && !bound && set.length === 1, v: this.load(t0) };
  }
  ex(e, want) {
    if (e.k === 'ref') {
      const f = isFloat(e), v = `((${f ? 'double' : 'long long'})${this.load(e)})`;
      if (e.sym.scale) return `(${v} / ${this.num(10 ** e.sym.scale, true)})`;
      return want && !f ? `((double)${v})` : v;
    }
    return super.ex(e, want);
  }
  checkWrite() {}
  cond(c) {
    if (c.k !== 'rel' || !(this.isText(c.a) || this.isText(c.b))) return super.cond(c);
    this.tok = c.a.tok ?? c.b.tok;
    let a = this.text(c.a, 'In this comparison'), b = this.text(c.b, 'In this comparison'), op = c.op;
    if (a.fig !== undefined && b.fig !== undefined) return `(${a.fig} ${op} ${b.fig})`;
    if (a.fig !== undefined) { [a, b] = [b, a]; op = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' }[op] ?? op; }
    if (b.fig !== undefined) return a.cn === 1 ? `(${a.byte} ${op} ${b.fig})` : `(cob_cmpfill(${a.p}, ${a.n}, ${b.fig}) ${op} 0)`;
    if (a.cn === 1 && b.cn === 1) return `(${a.byte} ${op} ${b.byte})`;
    if (a.cn !== null && a.cn === b.cn) return `(memcmp(${a.p}, ${b.p}, ${a.cn}) ${op} 0)`;
    return `(cob_cmp(${a.p}, ${a.n}, ${b.p}, ${b.n}) ${op} 0)`;
  }

  /* ---- statements */
  move(e, t, tok) {
    this.tok = tok;
    if (!this.isText(t)) {
      if (this.isText(e)) throw new CobolError(`MOVE of text to the number ${t.sym.name} isn't supported by the C target yet.`, tok);
      this.scalar(t); this.assign(t, e); return;
    }
    const d = this.text(t, 'MOVE');
    if (e.k === 'num' && !e.fig) throw new CobolError(`MOVE of a number to the text ${t.sym.name} isn't supported by the C target yet.`, tok);
    const s = this.text(e, 'MOVE');
    if (s.fig !== undefined) return this.line(d.cn === 1 ? `${d.p}[0] = ${s.fig};` : `cob_fill(${d.p}, ${d.n}, ${s.fig});`);
    if (d.cn === 1 && s.cn >= 1) return this.line(`${d.p}[0] = ${s.byte ?? `${s.p}[0]`};`);
    if (d.cn !== null && s.cn !== null && s.cn >= d.cn) return this.line(`memmove(${d.p}, ${s.p}, ${d.cn});`);
    this.line(`cob_mv(${d.p}, ${d.n}, ${s.p}, ${s.n});`);
  }
  st(s) {
    switch (s.k) {
      case 'move': for (const t of s.to) this.move(s.e, t, s.tok); return;
      case 'set':
        for (const t of s.to) {
          if (this.isText(t)) { if (s.e.k !== 'str') throw new CobolError(`${t.sym.name} is text, and this puts a number there.`, s.tok); this.move(s.e, t, s.tok); }
          else { this.scalar(t); this.assign(t, s.e, t.rounded); }
        }
        return;
      case 'corr':
        if (s.op !== 'MOVE') break;
        for (const t of s.to) {
          let n = 0;
          for (const x of s.a.sym.kids) for (const y of t.sym.kids) if (x.name === y.name && x.name !== 'FILLER') {
            this.move({ k: 'ref', sym: x, subs: s.a.subs, tok: s.tok }, { k: 'ref', sym: y, subs: t.subs, tok: s.tok }, s.tok); n++;
          }
          if (!n) throw new CobolError(`${s.a.sym.name} and ${t.sym.name} have no names in common.`, s.tok);
        }
        return;
      case 'init': for (const t of s.to) this.fill(t.sym, this.addr(t), 'initialize'); return;
      case 'stop': this.line('cob_stop();'); return;
      case 'goback': this.line(this.sub ? 'longjmp(cob_back, 1);' : 'cob_stop();'); return;
      case 'display': {
        for (const x of s.items) {
          this.tok = s.tok;
          if (!this.isText(x) && !(x.k === 'num' && x.fig)) throw new CobolError('DISPLAY of a number isn\'t supported by the C target yet. DISPLAY text.', s.tok);
          const t = this.text(x, 'DISPLAY');
          this.line(t.fig !== undefined ? `putchar(${t.fig});` : `fwrite(${t.p}, 1, (size_t)${t.n}, stdout);`);
        }
        if (s.advance) this.line("putchar('\\n');");
        this.line('fflush(stdout);');
        return;
      }
      case 'inspect': {
        const map = [...Array(256).keys()], seen = new Set();
        [...s.from].forEach((ch, i) => { const c = ch.charCodeAt(0); if (!seen.has(c)) { seen.add(c); map[c] = s.into.charCodeAt(i); } });
        const id = `cob_cvt${this.statics.length}`;
        this.statics.push(`static const unsigned char ${id}[256] = { ${map.join(', ')} };`);
        this.tok = s.tok;
        const t = this.text(s.target, 'INSPECT');
        this.line(`{ unsigned char *q = ${t.p}; for (long long k = 0, n = ${t.n}; k < n; k++) q[k] = ${id}[q[k]]; }`);
        return;
      }
      case 'xcall': return this.xcall(s);
    }
    super.st(s);
  }
  xcall(s) {
    const sym = 'cob_x_' + [...s.name].map(ch => /[A-Za-z0-9]/.test(ch) ? ch : '_' + ch.charCodeAt(0).toString(16)).join('');
    if (!this.externs.has(sym)) this.externs.set(sym, `extern void ${sym}(void) COB_SYM(${cstr(s.name)});`);
    const types = [], vals = [];
    for (const a of s.args) {
      const e = a.e;
      if (a.by === 'VALUE') {
        if (this.isText(e) || isFloat(e)) throw new CobolError('BY VALUE takes a whole number here.', s.tok);
        types.push('long long'); vals.push(this.ex(e, false));
      } else if (e.k === 'ref' && a.by === 'REFERENCE') { types.push('void *'); vals.push(this.addr(e)); }
      else {
        // A literal, or BY CONTENT: a copy the callee can't change ours through.
        this.tok = s.tok;
        if (e.k === 'str' && !e.fig) {
          const id = `cob_lit${this.statics.length}`;
          this.statics.push(`static unsigned char ${id}[${e.v.length + 1}];`);
          this.line(`memcpy(${id}, ${cstr(e.v)}, ${e.v.length + 1});`); types.push('void *'); vals.push(id);
        } else if (e.k === 'ref') {
          const [n, cn] = this.size(e);
          if (cn === null) throw new CobolError('BY CONTENT needs a length known when the program is compiled.', s.tok);
          const id = `cob_tmp${this.statics.length}`;
          this.statics.push(`static unsigned char ${id}[${cn + 1}];`);
          this.line(`memcpy(${id}, ${this.addr(e)}, ${n});`); types.push('void *'); vals.push(id);
        } else throw new CobolError(`BY ${a.by} takes a data item or text here.`, s.tok);
      }
    }
    let rt = 'int', lhs = '';
    if (s.ret) {
      if (this.isText(s.ret) || s.ret.sym.type === 'float') throw new CobolError('RETURNING takes a whole-number item here.', s.tok);
      rt = s.ret.sym.size > 4 ? 'long long' : 'int'; lhs = `${this.load(s.ret)} = `;
    }
    // Through a variable, so that the compiler takes the cast as meant.
    this.line(`{ cob_fn f = ${sym}; ${lhs}((${rt} (*)(${types.join(', ') || 'void'}))f)(${vals.join(', ')}); }`);
  }

  // Set up storage: VALUE clauses (mode 'value') or INITIALIZE (mode 'initialize').
  fill(it, base, mode) {
    const lit = v => v.fig ? { k: 'str', v: v.fig, fig: v.fig } : v;
    const leaf = (x, at) => {
      const ref = `${at}`;
      if (mode === 'value' && x.value) {
        const v = x.value;
        if (x.type === 'alnum' || x.kids.length) {
          if (v.k === 'num' && !v.fig) throw new CobolError(`${x.name} is text, and its VALUE is a number.`, x.tok);
          const fig = v.k === 'num' ? 48 : v.fig ? v.fig.charCodeAt(0) : null;
          if (fig !== null) this.line(`cob_fill(${ref}, ${x.size}, ${fig});`);
          else this.line(`cob_mv(${ref}, ${x.size}, (const unsigned char *)${cstr(v.v)}, ${v.v.length});`);
        } else {
          if (v.k === 'str') throw new CobolError(`${x.name} is a number, and its VALUE is text.`, x.tok);
          if (v.v) this.line(`*(${this.ctype(x)} *)(${ref}) = ${x.scale ? this.num(scaled(v.v, x.scale), false) : this.num(v.v, x.type === 'float')};`);
          else if (mode !== 'value') this.line(`memset(${ref}, 0, ${x.size});`);
        }
        return true;
      }
      if (x.kids.length) return false;
      if (x.type === 'alnum') this.line(`memset(${ref}, ' ', ${x.size});`);
      else if (mode !== 'value') this.line(`memset(${ref}, 0, ${x.size});`);
      return true;
    };
    const walk = (x, at, top) => {
      if (!top && x.redefines) return;
      if (!top && mode === 'initialize' && x.name === 'FILLER') return;
      const one = a => { if (!leaf(x, a)) for (const k of x.kids) walk(k, `${a} + ${k.at - x.at}`, false); };
      if (x.occurs && !top) {
        const i = `i${this.tmp = (this.tmp ?? 0) + 1}`, keep = this.out;
        this.out = []; this.depth++;
        one(`(${at}) + ${i} * ${x.size}`);
        this.depth--; const inner = this.out; this.out = keep;
        if (inner.length) { this.line(`for (long long ${i} = 0; ${i} < ${x.occurs}; ${i}++) {`); this.out.push(...inner); this.line('}'); }
      } else one(at);
    };
    walk(it, base, true);
  }

  emit(sourceName) {
    this.layout();
    this.statics = []; this.externs = new Map();
    const { ps, head } = this;
    this.sub = head.using.length > 0;
    if (!this.sub && this.lk.length) throw new CobolError(`${this.lk[0].name} is in the LINKAGE SECTION, but this program has no PROCEDURE DIVISION USING.`, this.lk[0].tok);
    const using = head.using.map(n => {
      const r = this.lk.find(x => x.name === n);
      if (!r) throw new CobolError(`USING ${n}: there is no 01 called ${n} in the LINKAGE SECTION.`, ps.paras.get(head.first).tok);
      return r;
    });
    const unused = this.lk.find(r => !using.includes(r));
    if (unused) throw new CobolError(`${unused.name} is in the LINKAGE SECTION but not in PROCEDURE DIVISION USING.`, unused.tok);
    const paras = [...ps.paras.values()];
    this.out = [];
    for (const p of paras) {
      this.para = p.name;
      this.line(`static void ${this.fnName(p.name)}(void) {`); this.body(p.body); this.line('}');
    }
    const bodies = this.out;
    this.out = [];
    const init = section => {
      this.out = []; this.depth = 1;
      if (section === 'LOCAL-STORAGE' && this.sizes[section]) this.line(`memset(cob_ls, 0, sizeof cob_ls);`);
      for (const r of ps.roots) if (r.section === section && !r.redefines) this.fill(r, r.base + (r.off ? ` + ${r.off}` : ''), 'value');
      this.depth = 0; return this.out;
    };
    const ws = init('WORKING-STORAGE'), ls = init('LOCAL-STORAGE');
    const all = paras.map(p => `  ${this.fnName(p.name)}();`);
    const entry = this.sub
      ? [`int ${head.name.replace(/-/g, '__').replace(/^(\d)/, '_$1')}(${using.map((r, i) => `unsigned char *a${i}`).join(', ') || 'void'}) {`,
        ...(head.initial ? ['  cob_init_ws();'] : ['  static int ready;', '  if (!ready) { cob_init_ws(); ready = 1; }']),
        ...using.map((r, i) => `  ${r.base} = a${i};`), '  cob_init_ls();',
        '  if (!setjmp(cob_back)) {', ...all.map(l => '  ' + l), '  }', '  return 0;', '}']
      : ['int main(void) {', '  cob_init_ws();', '  cob_init_ls();', ...all, '  cob_stop();', '  return 0;', '}'];
    const code = [
      `/* ${sourceName ?? head.name}: compiled from COBOL by cobgl. Do not edit; edit the COBOL. */`,
      C_PRELUDE,
      ...[...(this.powers ?? [])].sort((a, b) => a - b).map(n => wholePower(n, 'static double ', 'double ')),
      ...this.externs.values(),
      `static unsigned char cob_ws[${this.sizes['WORKING-STORAGE'] || 1}] __attribute__((aligned(16), unused));`,
      `static unsigned char cob_ls[${this.sizes['LOCAL-STORAGE'] || 1}] __attribute__((aligned(16), unused));`,
      ...this.lk.map(r => `static unsigned char *${r.base};`),
      'static jmp_buf cob_back __attribute__((unused));',
      ...this.statics,
      ...paras.map(p => `static void ${this.fnName(p.name)}(void);`),
      'static void cob_init_ws(void) {', ...ws, '}',
      'static void cob_init_ls(void) {', ...ls, '}',
      ...bodies, ...entry, ''].join('\n');
    return { code };
  }
}

/* ------------------------------------------------------------- front door */

/**
 * COBOL in, a program for something else out.
 *
 *   books     copybooks, name to text
 *   programs  programs this one may CALL, PROGRAM-ID to text
 *   target    glsl, js or c
 *   file      the name to use in errors
 *   memory    glsl: the page keeps written WORKING-STORAGE and EXTERNAL records between frames
 *   dials     glsl: WORKING-STORAGE numbers with a VALUE become uniforms
 *   from      glsl: what compile() returned for the vertex program, whose records this one reads
 */
export function compile(source, { books = {}, programs = {}, target = 'glsl', file = 'PROGRAM', memory = false, dials = false, from = null } = {}) {
  const t0 = performance.now();
  const used = new Map();
  const toks = expand(source, file, books, used);
  const ps = new Parser(toks, source.split('\n').length, file);
  const head = ps.program();
  if (!['glsl', 'js', 'c'].includes(target)) throw new CobolError(`There is no target called ${target}. Use glsl, js or c.`, { line: 0, file });
  let be, paragraphs;
  if (target === 'c') { const order = analyse(ps, head, true); be = new C(ps, head, order); paragraphs = order.length; }
  else { be = new ({ js: Js, glsl: Glsl }[target])({ books, used, programs, memory, dials, from }); be.add(ps, head); paragraphs = be.units.reduce((n, u) => n + u.order.length, 0); }
  const r = be.emit(file);
  // The LINKAGE SECTION as the caller has to fill it: a table's last dimension is the texture's width.
  const linkage = ps.roots.filter(s => s.section === 'LINKAGE').map(s => ({ name: s.name, id: be.id(s), ...(s.mem ? { size: s.mem.size } : {}),
    fields: leaves(s).map(l => ({ name: l.name, id: be.id(l), type: l.type, dims: ps.dims(l), ...(l.scale ? { scale: l.scale } : {}), ...(s.mem ? { at: l.at, bytes: l.size, usage: l.usage, digits: l.digits, signed: l.signed, steps: steps(l) } : {}) })) }));
  return { ...r, linkage, program: head.name, copied: [...used.keys()], called: [...new Set([...(be.linked?.values() ?? [])].map(p => p.head.name))], lines: source.trimEnd().split('\n').length, paragraphs, ms: performance.now() - t0 };
}
const steps = l => { const d = []; for (let a = l; a; a = a.parent) if (a.occurs) d.unshift(a.size); return d; };

/** The source with one dial's VALUE changed. The dial comes from compile(source).dials. */
export function withDial(source, dial, value) {
  const lines = source.split('\n'), at = lines[dial.line - 1];
  const old = at.slice(dial.col - 1, dial.col - 1 + dial.length);
  if (!/^-?\s*[\d.]+$/.test(old)) throw new Error(`${dial.name} isn't on line ${dial.line} of this source. Compile it again.`);
  if (!Number.isFinite(value)) throw new Error(`${value} isn't a number.`);
  const room = 72 - (at.trimEnd().length - dial.length);
  let text = dial.scale ? decimalText(scaled(value, dial.scale), dial.scale) : dial.type === 'int' ? String(Math.round(value)) : null;
  for (let digits = 4; text === null || (text.length > room && digits >= 0); digits--) {
    if (dial.type === 'int') break;
    text = value.toFixed(digits).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '').replace(/^-0$/, '0');
  }
  if (text.length > room) throw new Error(`There is no room before column 73 on line ${dial.line}.`);
  lines[dial.line - 1] = at.slice(0, dial.col - 1) + text + at.slice(dial.col - 1 + dial.length);
  return lines.join('\n');
}
