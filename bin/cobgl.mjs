#!/usr/bin/env node
// cobgl [-I copybooks] [-t glsl|js|c] [-o file] [--memory] [--check] program.cob ...
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { compile, CobolError } from '../src/cobgl.js';

const USAGE = `Usage: cobgl [options] program.cob ...

  -I, --copy dir      where to look for copybooks and CALLed programs (.cpy, .cbl, .cob); repeatable
  -t, --target name   glsl (the default), js or c
  -o, --output file   write here instead of to the terminal; one program only
      --memory        glsl: let pixels keep WORKING-STORAGE; the page has to store it (see src/stage.js)
      --check         compile and report, but write nothing
  -h, --help          this
`;
const quit = text => { process.stderr.write(text); process.exit(2); };

let args;
try {
  args = parseArgs({ allowPositionals: true, options: {
    copy: { type: 'string', short: 'I', multiple: true, default: [] }, target: { type: 'string', short: 't', default: 'glsl' },
    output: { type: 'string', short: 'o' }, check: { type: 'boolean' }, memory: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' } } });
} catch (e) { quit(`cobgl: ${e.message}\n\n${USAGE}`); }
const { values: opt, positionals: files } = args;
if (opt.help) { process.stdout.write(USAGE); process.exit(0); }
if (!files.length) quit(USAGE);
if (!['glsl', 'js', 'c'].includes(opt.target)) quit(`cobgl: there is no target called ${opt.target}. Use glsl, js or c.\n`);
if (opt.output && files.length > 1) quit('cobgl: -o takes one program at a time.\n');

const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { quit(`cobgl: can't read ${f} (${e.code}).\n`); } };
const books = {}, where = {};
for (const dir of opt.copy) {
  let names; try { names = fs.readdirSync(dir); } catch (e) { quit(`cobgl: can't read ${dir} (${e.code}).\n`); }
  for (const n of names) if (/\.(cpy|cbl|cob)$/i.test(n)) {
    const name = n.replace(/\.\w+$/, '').toUpperCase();
    if (!(name in books)) { where[name] = path.join(dir, n); books[name] = read(where[name]); }      // the first -I wins
  }
}
for (const f of files) {
  try {
    const r = compile(read(f), { books, programs: books, memory: opt.memory, target: opt.target, file: f });
    if (opt.check) console.error(`${f}: ${r.program}, ${r.lines} lines, ${r.paragraphs} paragraphs, ${r.ms.toFixed(1)} ms`);
    else if (opt.output) fs.writeFileSync(opt.output, r.code + '\n');
    else console.log(r.code);
  } catch (e) {
    if (!(e instanceof CobolError)) throw e;
    console.error(`${where[e.file] ?? e.file}:${e.line}: ${e.message}`);
    process.exitCode = 1;
  }
}
