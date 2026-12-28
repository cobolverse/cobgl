// Temporary: GnuCOBOL's edited pictures next to cobgl's.
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compile } from '../src/cobgl.js';
const pics = ['ZZ,ZZ9.99-', '$$$,$$9.99', '9(3)CR', '-(5)9', '+9(3)', 'ZZZ.ZZ', '***,**9.99', '99/99/99', '----9.9', '+++9', 'ZZ9DB', '9B9B9', '$ZZ9V99', 'Z(4)9'];
const vals = ['0', '5', '-5', '12.34', '-1234.5', '99999.99', '0.05', '-0.05', '1234567.89', '-7.5', '1000', '-12.5'];
test('probe', () => {
  const card = s => s.split('\n').map(l => l && '       ' + l).join('\n');
  const cob = card(`IDENTIFICATION DIVISION.
PROGRAM-ID. P.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 V PIC S9(7)V99.
${pics.map((p, i) => `01 E${i} PIC ${p}.`).join('\n')}
PROCEDURE DIVISION.
MAIN-LINE.
${vals.map(v => `    MOVE ${v} TO V\n${pics.map((_, i) => `    MOVE V TO E${i}`).join('\n')}\n    DISPLAY "${v}" "|"\n${pics.map((_, i) => `        E${i} "|"`).join('\n')}`).join('\n')}
    STOP RUN.`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p-')); fs.writeFileSync(path.join(dir, 'p.cob'), cob);
  execFileSync('cobc', ['-x', '-o', path.join(dir, 'p'), path.join(dir, 'p.cob')]);
  const g = execFileSync(path.join(dir, 'p'), { encoding: 'utf8' }).trim().split('\n');
  if (0) new Function(compile(card(`IDENTIFICATION DIVISION.
PROGRAM-ID. T.
DATA DIVISION.
WORKING-STORAGE SECTION.
${pics.map((p, i) => `01 E${i} PIC ${p}.`).join('\n')}
LINKAGE SECTION.
01 V PIC S9(7)V99 COMP-5.
01 OUT PIC X(200).
PROCEDURE DIVISION USING V OUT.
MAIN-LINE.
${pics.map((_, i) => `    MOVE V TO E${i}`).join('\n')}
    STRING-IT.
    GOBACK.`).replace('    STRING-IT.\n', ''), { target: 'js' }).code);
  const jsrc = card(`IDENTIFICATION DIVISION.
PROGRAM-ID. T.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 SHOWN.
${pics.map((p, i) => `   05 E${i} PIC ${p}.\n   05 FILLER PIC X VALUE "|".`).join('\n')}
LINKAGE SECTION.
01 V PIC S9(7)V99 COMP-5.
01 OUT PIC X(200).
PROCEDURE DIVISION USING V OUT.
MAIN-LINE.
${pics.map((_, i) => `    MOVE V TO E${i}`).join('\n')}
    MOVE SHOWN TO OUT
    GOBACK.`);
  const p = new Function(compile(jsrc, { target: 'js' }).code)();
  for (const [k, line] of g.entries()) { p.L.V = Number(vals[k]); p.RUN(); const j = vals[k] + '|' + new TextDecoder().decode(p.L.OUT).trimEnd(); console.log((j === line.trimEnd() ? 'SAME ' : 'DIFF ') + line); if (j !== line.trimEnd()) console.log('JS   ' + j); }
});
