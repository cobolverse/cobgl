// cobgl: a COBOL compiler whose object computer is your GPU.
//
//   fixed-format COBOL --read--> lines --COPY--> tokens --parse--> tree --+--> GLSL ES 3.00
//                                                                         +--> JavaScript
//
// The contract, which is also what GnuCOBOL sees if you CALL the same program
// once per pixel:
//
//   LOCAL-STORAGE    is born fresh on every CALL, so it is per-pixel state.
//   WORKING-STORAGE  outlives a CALL. A pixel has no previous CALL, so for a
//                    GPU it is read-only, and writing to it is an error.
//   LINKAGE          an 01 with OCCURS is a texture (one texel per innermost
//                    element, up to four fields each). 01 PIXEL is the
//                    fragment coordinate. An 01 the program writes to is its
//                    output colour. Every other item is a uniform.
//
// Anything outside the subset is a loud error with a line number, never
// silently wrong code.

import { RESERVED } from './reserved.js';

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
export function readFixed(source, file) {
  const out = [];
  source.split(/\r?\n/).forEach((raw, i) => {
    const ind = raw[6] ?? ' ';
    if (ind === '*' || ind === '/' || raw.trim() === '') return;
    if (ind !== ' ') throw new CobolError(`Column 7 holds "${ind}". Only a blank, * or / is supported there.`, { line: i + 1, file });
    let text = raw.slice(7, 72);
    const c = text.indexOf('*>');
    if (c >= 0) text = text.slice(0, c);
    out.push({ line: i + 1, file, text });
  });
  return out;
}

const TOKEN = /\s+|==|"[^"]*"|\*\*|<=|>=|<>|\d+\.\d+(?![\w-])|\d+(?![\w-])|[A-Za-z0-9]+(?:-+[A-Za-z0-9]+)*|[-+*/=<>():.,;]/y;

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
      const kind = /^\d+(\.\d+)?$/.test(t) ? 'num' : t[0] === '"' ? 'str' : /^[A-Za-z0-9]/.test(t) ? 'word' : 'punct';
      // Commas and semicolons are noise in COBOL, except between arguments,
      // where the parser asks whether one was there.
      if (t === ',' || t === ';') { if (toks.length) toks.at(-1).comma = true; }
      else toks.push({ kind, t: kind === 'word' ? t.toUpperCase() : t, line, file, col: pos + 8, space });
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
  'SET', 'INITIALIZE', 'CONTINUE', 'EXIT', 'GOBACK']);
const FUNCS = { SIN: 1, COS: 1, TAN: 1, ASIN: 1, ACOS: 1, ATAN: 1, SQRT: 1, ABS: 1, EXP: 1, LOG: 1, INTEGER: 1,
  'INTEGER-PART': 1, 'FRACTION-PART': 1, SIGN: 1, MOD: 2, REM: 2, MIN: 0, MAX: 0, PI: -1, E: -1 };
const FIGURATIVE = { ZERO: 0, ZEROS: 0, ZEROES: 0 };

class Parser {
  constructor(toks, eofLine, file) {
    this.toks = toks; this.i = 0;
    this.eof = { kind: 'eof', t: '', line: eofLine, file };
    this.items = new Map();      // name -> [symbol]
    this.conds = new Map();      // level 88
    this.consts = new Map();     // level 78
    this.roots = [];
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
    const name = this.next().t; this.need('.');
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
    return { name, using, first };
  }
  isPara() { return this.p.kind === 'word' && !VERBS.has(this.p.t) && (this.peek().t === '.' || this.peek().t === 'SECTION'); }

  /* ---- DATA DIVISION */
  data(section) {
    let stack = [];
    while (this.p.kind === 'num' || /^\d\d$/.test(this.p.t)) {
      const lt = this.next(), level = +lt.t;
      const nt = this.p;
      let name = 'FILLER';
      if (this.p.kind === 'word' && !this.at('PIC', 'PICTURE', 'COMP-1', 'COMP-2', 'COMP-5', 'VALUE', 'OCCURS', 'USAGE', 'VALUES')) name = this.next().t;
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
        continue;
      }
      if (level === 78) {
        this.need('VALUE'); this.eat('IS');
        this.consts.set(name, { ...this.literal(), name });
        this.need('.');
        continue;
      }
      const it = { name, level, section, kids: [], parent: null, occurs: 0, type: null, value: null, tok: nt, written: false, read: false };
      while (!this.at('.')) {
        const c = this.next();
        if (c.t === 'USAGE' || c.t === 'IS') continue;
        if (c.t === 'PIC' || c.t === 'PICTURE') {
          this.eat('IS');
          let pic = this.next().t;
          while (!this.p.space && !this.at('.') && this.p.kind !== 'eof') pic += this.next().t;
          if (!/^S?9+(\(\d+\))?$/.test(pic)) this.fail(`PIC ${pic} isn't supported. A GPU has integers (PIC S9(n)) and floats (COMP-1, COMP-2).`, c);
          it.type = 'int'; it.pic = pic;
        } else if (c.t === 'COMP-1' || c.t === 'COMP-2') it.type = 'float';
        else if (c.t === 'COMP-5' || c.t === 'COMP' || c.t === 'BINARY') it.type ??= 'int';
        else if (c.t === 'VALUE') { this.eat('IS'); it.value = this.literal(); }
        else if (c.t === 'OCCURS') { it.occurs = +this.constInt(); this.eat('TIMES'); }
        else this.fail(`${c.t} isn't supported in the DATA DIVISION.`, c);
      }
      this.need('.');
      while (stack.length && stack.at(-1).level >= level) stack.pop();
      if (level !== 1 && level !== 77 && !stack.length) this.fail(`Level ${lt.t} has no group above it.`, lt);
      it.parent = stack.at(-1) ?? null;
      if (it.parent) it.parent.kids.push(it); else this.roots.push(it);
      stack.push(it);
      if (name !== 'FILLER') { if (!this.items.has(name)) this.items.set(name, []); this.items.get(name).push(it); }
    }
  }
  literal() {
    let sign = 1;
    if (this.eat('-')) sign = -1; else this.eat('+');
    const t = this.next();
    if (t.kind === 'word' && t.t in FIGURATIVE) return { k: 'num', v: 0, int: true };
    if (t.kind === 'word' && this.consts.has(t.t)) { const c = this.consts.get(t.t); return { ...c, v: sign * c.v }; }
    if (t.kind !== 'num') this.fail(`Expected a number but found ${t.t}.`, t);
    return { k: 'num', v: sign * +t.t, int: !t.t.includes('.') };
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
    const subs = [];
    if (this.at('(')) {
      // A comma is only a space in COBOL, so NAME, (X) is a subscript here too.
      this.next();
      while (!this.at(')')) subs.push(this.expr());
      this.need(')');
    }
    const dims = this.dims(sym);
    if (subs.length !== dims.length) this.fail(dims.length ? `${tok.t} needs ${dims.length} subscript${dims.length === 1 ? '' : 's'}, not ${subs.length}.` : `${tok.t} is not a table, so it can't be followed by a parenthesis.`, tok);
    return { k: 'ref', sym, subs, tok };
  }
  dims(s) { const d = []; for (let a = s; a; a = a.parent) if (a.occurs) d.unshift(a.occurs); return d; }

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
    if (t.kind === 'num') { this.next(); return { k: 'num', v: +t.t, int: !t.t.includes('.'), tok: t }; }
    if (this.eat('(')) { const e = this.expr(); this.need(')'); return { k: 'paren', a: e }; }
    if (t.kind === 'word' && t.t in FIGURATIVE) { this.next(); return { k: 'num', v: 0, int: true }; }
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
    const stop = ['END-COMPUTE', 'END-ADD', 'END-SUBTRACT', 'END-MULTIPLY', 'END-DIVIDE', 'END-IF', 'END-PERFORM', 'END-EVALUATE', 'ELSE', 'WHEN', 'GIVING', 'TO', 'FROM', 'BY', 'UNTIL'];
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
      case 'GOBACK': return { ...s, k: 'goback' };
      case 'EXIT':
        if (this.eat('PERFORM')) return { ...s, k: this.eat('CYCLE') ? 'cycle' : 'break' };
        if (this.eat('PARAGRAPH')) return { ...s, k: 'return' };
        this.fail('Use EXIT PERFORM, EXIT PERFORM CYCLE or EXIT PARAGRAPH.');
    }
  }
  literalOrRef() {
    if (this.at('-', '+') || this.p.kind === 'num' || this.p.t in FIGURATIVE) return this.literal();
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

const leaves = s => s.kids.length ? s.kids.flatMap(leaves) : [s];

function analyse(ps, head) {
  const reach = new Set(), order = [];
  const recur = [];
  const mark = r => { for (const l of leaves(r.sym)) l.written = true; };
  const seeE = e => {
    if (!e) return;
    if (e.k === 'ref') { for (const l of leaves(e.sym)) l.read = true; e.subs.forEach(seeE); }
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
  visit(head.first, ps.paras.get(head.first).tok);
  return order;                      // callees before callers
}

/* -------------------------------------------------------------- back ends */

const isFloat = e => {
  switch (e.k) {
    case 'num': case 'const': return !e.int;
    case 'ref': return e.sym.type === 'float';
    case 'neg': case 'paren': return isFloat(e.a);
    case 'bin': return e.op === '/' || e.op === '**' || isFloat(e.a) || isFloat(e.b);
    case 'fn': return !(['ABS', 'MIN', 'MAX', 'SIGN'].includes(e.f) && e.args.every(a => !isFloat(a)));
  }
  return true;
};

class Backend {
  constructor(ps, head, order) { this.ps = ps; this.head = head; this.order = order; this.out = []; this.depth = 0; }
  line(s) { this.out.push('  '.repeat(this.depth) + s); }
  id(s) {
    if (s.id) return s.id;
    const dup = (this.ps.items.get(s.name) ?? []).length > 1;
    const path = []; for (let a = s; a; a = a.parent) if (a.name !== 'FILLER') path.unshift(a.name);
    return s.id = this.mangle(dup ? path.join('_') : s.name);
  }
  mangle(n) { n = n.replace(/-+/g, '_'); return /^\d/.test(n) ? 'N' + n : n; }

  num(v, float) {
    if (!float) return String(Math.trunc(v));
    let s = String(v); if (s.includes('e')) s = v.toFixed(20).replace(/0+$/, ''); return /\./.test(s) ? s : s + '.0';
  }
  // Emit expression e as a float (want = true) or leave integers alone.
  ex(e, want) {
    const f = isFloat(e);
    if (want && !f && e.k !== 'num' && e.k !== 'const') return this.toFloat(this.ex(e, false));
    switch (e.k) {
      case 'num': case 'const': return this.num(e.v, want || f);
      case 'ref': return this.load(e);
      case 'paren': return `(${this.ex(e.a, want)})`;
      case 'neg': return `(-${this.ex(e.a, want)})`;
      case 'bin': {
        if (e.op === '**') return this.pow(e);
        const w = f || want;
        return `(${this.ex(e.a, w)} ${e.op} ${this.ex(e.b, w)})`;
      }
      case 'fn': return this.call(e, want);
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
      case 'rel': { const w = isFloat(c.a) || isFloat(c.b); return `${this.ex(c.a, w)} ${c.op} ${this.ex(c.b, w)}`; }
      case 'cond88': return '(' + c.c.ranges.map(([lo, hi]) => hi
        ? this.cond({ k: 'and', a: { k: 'rel', op: '>=', a: c.ref, b: lo }, b: { k: 'rel', op: '<=', a: c.ref, b: hi } })
        : this.cond({ k: 'rel', op: '==', a: c.ref, b: lo })).join(' || ') + ')';
    }
  }
  assign(to, e, rounded) {
    this.checkWrite(to);
    const t = this.load(to), f = to.sym.type === 'float';
    if (f) this.line(`${t} = ${this.ex(e, true)};`);
    else if (!isFloat(e)) this.line(`${t} = ${this.ex(e, false)};`);
    else this.line(`${t} = ${rounded ? this.round(this.ex(e, true)) : this.toInt(this.ex(e, true))};`);
  }
  leafRefs(r) { return leaves(r.sym).map(s => ({ k: 'ref', sym: s, subs: r.subs, tok: r.tok })); }
  st(s) {
    switch (s.k) {
      case 'set': for (const t of s.to) { this.scalar(t); this.assign(t, s.e, t.rounded); } break;
      case 'acc': for (const t of s.to) { this.scalar(t); this.assign(t, { k: 'bin', op: s.op, a: t, b: s.e }, t.rounded); } break;
      case 'move': for (const t of s.to) {
        if (!t.sym.kids.length) { if (s.e.k === 'ref') this.scalar(s.e); this.assign(t, s.e); continue; }
        if (s.e.k !== 'ref' || !s.e.sym.kids.length) throw new CobolError('Only a group can be moved to a group here.', s.tok);
        const a = this.leafRefs(s.e), b = this.leafRefs(t);
        if (a.length !== b.length || a.some((x, i) => x.sym.type !== b[i].sym.type)) throw new CobolError(`${s.e.sym.name} and ${t.sym.name} are laid out differently.`, s.tok);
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
    }
  }
  scalar(r) { if (r.sym.kids.length) throw new CobolError(`${r.sym.name} is a group, not a number.`, r.tok); }
  body(b) { this.depth++; b.forEach(x => this.st(x)); this.depth--; }
  loop(s) {
    if (s.times) {
      const n = `t${this.tmp = (this.tmp ?? 0) + 1}`;
      this.line(`for (${this.intDecl} ${n} = 0; ${n} < ${this.ex(s.times, false)}; ${n}++) {`);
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
  fnName(n) { return 'do_' + this.mangle(n); }      // lower case, so it can't meet a data name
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

class Glsl extends Backend {
  intDecl = 'int'; boolDecl = 'bool';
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
      case 'MOD': return n('mod'); case 'REM': return `(${a[0]} - ${a[1]} * trunc(${a[0]} / ${a[1]}))`;
      case 'MIN': case 'MAX': {
        const f = isFloat(e) || want, g = e.f.toLowerCase();
        return e.args.map(x => this.ex(x, f)).reduce((x, y) => `${g}(${x}, ${y})`);
      }
      case 'ABS': case 'SIGN': return `${e.f.toLowerCase()}(${this.ex(e.args[0], isFloat(e) || want)})`;
      default: return n(e.f.toLowerCase());
    }
  }
  load(r) {
    const s = r.sym;
    if (s.kids.length) throw new CobolError(`${s.name} is a group, not a number.`, r.tok);
    if (s.tex) {
      const d = this.ps.dims(s), ix = r.subs.map(x => this.ex(x, false)).map((x, i) => isFloat(r.subs[i]) ? `int(${x})` : x);
      const x = ix.at(-1); let y = '0';
      for (let i = 0; i < d.length - 1; i++) y = i ? `(${y}) * ${d[i]} + ${ix[i]} - 1` : `${ix[i]} - 1`;
      return `texelFetch(${s.tex.id}, ivec2(${x} - 1, ${y}), 0)${s.chan}`;
    }
    if (!r.subs.length) return this.id(s);
    const d = this.ps.dims(s), ix = r.subs.map((x) => isFloat(x) ? `int(${this.ex(x, true)})` : this.ex(x, false));
    let y = `${ix[0]} - 1`;
    for (let i = 1; i < d.length; i++) y = `(${y}) * ${d[i]} + ${ix[i]} - 1`;
    return `${this.id(s)}[${y}]`;
  }
  checkWrite(r) {
    const s = r.sym;
    if (s.section === 'WORKING-STORAGE') throw new CobolError(`${s.name} is in WORKING-STORAGE, which outlives a CALL. A pixel can't write there. Move it to LOCAL-STORAGE.`, r.tok);
    if (s.tex) throw new CobolError(`${s.name} is a texture. It can be read, not written.`, r.tok);
  }
  emit(sourceName) {
    const uniforms = [], samplers = [], decl = [], outs = [];
    const top = r => { while (r.parent) r = r.parent; return r; };
    for (const root of this.ps.roots) {
      const ls = leaves(root);
      if (root.section === 'LINKAGE') {
        const hasTable = ls.some(l => this.ps.dims(l).length);
        if (hasTable) {
          root.id = 'tex_' + this.mangle(root.name);
          const isInt = ls[0].type === 'int';
          ls.forEach((l, i) => { l.tex = root; l.chan = '.' + 'rgba'[i]; });
          if (ls.length > 4) throw new CobolError(`${root.name} has more than four fields, and a texel has four.`, root.tok);
          if (ls.some(l => l.read)) { decl.push(`uniform highp ${isInt ? 'i' : ''}sampler2D ${root.id};`); samplers.push({ name: root.name, id: root.id, int: isInt }); }
        } else if (root.name === 'PIXEL') {
          ls.forEach((l, i) => { l.id = i ? 'PIXEL_Y' : 'PIXEL_X'; decl.push(`float ${l.id};`); });
        } else if (root.name === 'VERTEX') {
          this.vertex = true; ls[0].id = 'gl_VertexID';
        } else if (ls.some(l => l.written)) {
          ls.forEach(l => { outs.push(this.id(l)); decl.push(`float ${this.id(l)} = 0.0;`); });
        } else for (const l of ls) if (l.read) { decl.push(`uniform ${l.type} ${this.id(l)};`); uniforms.push({ name: l.name, id: this.id(l), type: l.type }); }
        continue;
      }
      for (const l of ls) {
        if ((!l.read && !l.written) || !l.type) continue;
        const n = this.ps.dims(l).reduce((a, b) => a * b, 1), v = this.num(l.value?.v ?? 0, l.type === 'float');
        const c = root.section === 'WORKING-STORAGE' ? 'const ' : '';
        decl.push(n > 1 ? `${c}${l.type} ${this.id(l)}[${n}] = ${l.type}[${n}](${Array(n).fill(v).join(', ')});` : `${c}${l.type} ${this.id(l)} = ${v};`);
      }
    }
    if (!outs.length) throw new CobolError('This program never writes to a LINKAGE item, so it has no colour.', this.ps.paras.get(this.head.first).tok);
    while (outs.length < 4) outs.push(outs.length === 3 ? '1.0' : '0.0');
    const result = this.vertex ? 'gl_Position' : 'fragment';
    this.out = ['#version 300 es', `// ${sourceName ?? this.head.name}: compiled from COBOL by cobgl. Do not edit; edit the COBOL.`,
      'precision highp float;', 'precision highp int;', ...(this.vertex ? [] : ['out vec4 fragment;']), ...decl, '', null, ''];
    for (const p of this.order) {
      this.para = p.name;
      this.line(`void ${this.fnName(p.name)}() {`); this.body(p.body); this.line('}'); this.line('');
    }
    this.out[this.out.indexOf(null)] = [...(this.powers ?? [])].sort((a, b) => a - b).map(n => wholePower(n, 'float ', 'float ')).join('\n');
    this.line('void main() {');
    if (this.out.some(l => l === 'float PIXEL_X;')) this.line('  PIXEL_X = gl_FragCoord.x; PIXEL_Y = gl_FragCoord.y;');
    this.line(`  ${this.fnName(this.head.first)}();`);
    this.line(`  ${result} = vec4(${outs.slice(0, 4).join(', ')});`);
    this.line('}');
    return { code: this.out.join('\n'), uniforms, samplers };
  }
}

class Js extends Backend {
  intDecl = 'let'; boolDecl = 'let';
  toFloat(s) { return s; }
  toInt(s) { return `Math.trunc(${s})`; }
  round(s) { return `Math.floor(${s} + 0.5)`; }
  powFn(a, b) { return `Math.pow(${a}, ${b})`; }
  num(v) { return String(v); }
  call(e, want) {
    const a = e.args.map(x => this.ex(x, true));
    switch (e.f) {
      case 'PI': return 'Math.PI'; case 'E': return 'Math.E';
      case 'INTEGER': return `Math.floor(${a[0]})`; case 'INTEGER-PART': return `Math.trunc(${a[0]})`;
      case 'FRACTION-PART': return `(${a[0]} % 1)`;
      case 'MOD': return `$mod(${a[0]}, ${a[1]})`; case 'REM': return `(${a[0]} % ${a[1]})`;
      default: return `Math.${e.f.toLowerCase()}(${a.join(', ')})`;
    }
  }
  load(r) {
    const s = r.sym;
    if (s.kids.length) throw new CobolError(`${s.name} is a group, not a number.`, r.tok);
    const base = s.section === 'LINKAGE' ? 'L.' + this.id(s) : this.id(s);
    if (!r.subs.length) return base;
    const d = this.ps.dims(s), ix = r.subs.map(x => isFloat(x) ? `Math.trunc(${this.ex(x, true)})` : this.ex(x, false));
    let y = `${ix[0]} - 1`;
    for (let i = 1; i < d.length; i++) y = `(${y}) * ${d[i]} + ${ix[i]} - 1`;
    return `${base}[${y}]`;
  }
  checkWrite() {}
  emit() {
    const keep = [], fresh = [], link = [];
    for (const root of this.ps.roots) for (const l of leaves(root)) {
      if (!l.type) continue;
      const n = this.ps.dims(l).reduce((a, b) => a * b, 1), v = this.num(l.value?.v ?? 0);
      const arr = l.type === 'int' ? 'Int32Array' : 'Float64Array';
      if (root.section === 'LINKAGE') link.push(`${this.id(l)}: ${n > 1 ? `new ${arr}(${n})` : 0}`);
      else if (n > 1) { keep.push(`const ${this.id(l)} = new ${arr}(${n})${v !== '0' ? `.fill(${v})` : ''};`); if (root.section === 'LOCAL-STORAGE') fresh.push(`${this.id(l)}.fill(${v});`); }
      else { keep.push(`let ${this.id(l)} = ${v};`); if (root.section === 'LOCAL-STORAGE') fresh.push(`${this.id(l)} = ${v};`); }
    }
    this.out = ['"use strict";', 'const $mod = (a, b) => a - b * Math.floor(a / b);', null, `const L = { ${link.join(', ')} };`, ...keep];
    for (const p of this.order) { this.para = p.name; this.line(`function ${this.fnName(p.name)}() {`); this.body(p.body); this.line('}'); }
    this.out[this.out.indexOf(null)] = [...(this.powers ?? [])].map(n => wholePower(n, 'function ', '')).join('\n');
    this.line(`function RUN() { ${fresh.join(' ')} ${this.fnName(this.head.first)}(); }`);
    this.line('return { L, RUN };');
    return { code: this.out.join('\n') };
  }
}

/* ------------------------------------------------------------- front door */

export function compile(source, { books = {}, target = 'glsl', file = 'PROGRAM' } = {}) {
  const t0 = performance.now();
  const used = new Map();
  const toks = expand(source, file, books, used);
  const ps = new Parser(toks, source.split('\n').length, file);
  const head = ps.program();
  const order = analyse(ps, head);
  const be = new (target === 'js' ? Js : Glsl)(ps, head, order);
  const r = be.emit(file);
  // The LINKAGE SECTION as the caller has to fill it: a table's last dimension is the texture's width.
  const linkage = ps.roots.filter(s => s.section === 'LINKAGE').map(s => ({ name: s.name,
    fields: leaves(s).map(l => ({ name: l.name, id: be.id(l), type: l.type, dims: ps.dims(l) })) }));
  return { ...r, linkage, program: head.name, copied: [...used.keys()], lines: source.trimEnd().split('\n').length, paragraphs: order.length, ms: performance.now() - t0 };
}
