// The atlas: every stop of the tour, in the order you fly it.
//
// The words come from the projects themselves: each repository's README and the catalog
// that cobolverse.github.io is built from. Only public projects are here. A project with
// `soon` has a site that is still on its way; on cobolverse.github.io the page asks for it
// as you arrive and turns the badge into a link once it answers.
//
// Where each star sits is not here: GALAXY.cob works that out from its group and its place.

export const ORG = 'https://github.com/cobolverse';
export const HOME = 'https://cobolverse.github.io/';
const site = (r) => `https://cobolverse.github.io/${r}/`;

export const GROUPS = [
  {
    key: 'forge', name: 'The Forge', kind: 'Compilers', hue: [1.0, 0.56, 0.24],
    hub: false,
    intro: 'Eight ways to turn COBOL into something a machine runs. One is written in COBOL and compiles itself. One emits COBOL from C, and DOOM runs on it. One targets the graphics card you are looking at.',
  },
  {
    key: 'lens', name: 'The Lens', kind: 'Reading COBOL', hue: [0.45, 0.76, 1.0],
    hub: true,
    intro: 'One parser in the middle, cobfront, and the tools that read COBOL through it: they hover, check, prune and compare a program by what its bytes mean, not by its lines.',
  },
  {
    key: 'proving', name: 'The Proving Ground', kind: 'Testing and trust', hue: [0.45, 1.0, 0.6],
    hub: true,
    intro: 'How anyone knows any of this works. Unit tests, coverage down to every branch, a debugger that runs backwards, and scoreboards that hold every compiler to the standard and to each other.',
  },
  {
    key: 'hunt', name: 'The Bug Hunt', kind: 'Finding compiler bugs', hue: [1.0, 0.38, 0.36],
    hub: true,
    intro: 'Random programs by the thousand, run through every compiler until two of them disagree. Then the program is shrunk to its smallest form and pinned in a museum.',
  },
  {
    key: 'harbor', name: 'The Harbor', kind: 'COBOL meets everything else', hue: [0.72, 0.56, 1.0],
    hub: true,
    intro: 'Where COBOL docks with the rest of the world: packages and a standard library, Kafka, SQL, mainframe data files, job streams, GitHub Actions, and AI assistants.',
  },
  {
    key: 'light', name: 'The Light Show', kind: 'COBOL on the web', hue: [1.0, 0.46, 0.84],
    hub: false,
    intro: 'Pages where every pixel is computed by COBOL, compiled by cobgl as the page loads: a music video, a path tracer, a bank at night, a fish tank of random programs.',
  },
  {
    key: 'arcade', name: 'The Arcade', kind: 'Games written in COBOL', hue: [1.0, 0.82, 0.36],
    hub: false,
    intro: 'Games where COBOL keeps the rules and COBOL draws the screen, and you can edit either while you play. Three of them are still being built.',
  },
];

// group: index into GROUPS. The first project of a group with a hub sits in its middle.
export const PROJECTS = [
  // The Forge
  { repo: 'cobolc', name: 'COBOLC', group: 0, tag: 'A C compiler written in COBOL', site: site('cobolc'),
    text: 'Its back end emits COBOL, and it is written in COBOL. DOOM, Lua 5.4 and SQLite run on it, byte for byte against native gcc, and it compiles itself.' },
  { repo: 'ourobol', name: 'ourobol', group: 0, tag: 'A COBOL compiler that builds itself', site: site('ourobol'),
    text: 'A self-hosting COBOL compiler, written in COBOL, that emits C. Built by gcobol and by GnuCOBOL, it writes the same C byte for byte, which is diverse double-compiling.' },
  { repo: 'ferrobol', name: 'ferrobol', group: 0, tag: 'A COBOL compiler in Rust', site: site('ferrobol'),
    text: 'A bytecode VM for quick runs, and Cranelift for a standalone executable in about 100 milliseconds.' },
  { repo: 'cobol2rust', name: 'cobol2rust', group: 0, tag: 'COBOL in, Rust out, one Python file', site: site('cobol2rust'),
    text: 'A dependency-free transpiler whose programs beat GnuCOBOL\'s by 8 to 25 times on integer work. An audit tracks every COBOL feature against cobc.' },
  { repo: 'cobgl', name: 'cobgl', group: 0, tag: 'A COBOL compiler for your graphics card', site: site('cobgl'),
    text: 'Fixed-format COBOL in, GLSL ES 3.00 out, with JavaScript and C back ends too. You are inside it: every pixel of this tour, and the flight itself, is COBOL that cobgl compiled when the page loaded.' },
  { repo: 'cobolpp', name: 'COBOL++', group: 0, tag: 'Goroutines for COBOL', site: site('cobolpp'),
    text: 'Goroutines, channels and select, tagged unions with an exhaustive MATCH, f-strings, modules and interfaces, translated to plain COBOL that GnuCOBOL compiles. No runtime library, no threads.' },
  { repo: 'rustproof', name: 'rustproof', group: 0, tag: 'COBOL to readable Rust, proven by fuzzing', site: site('rustproof'),
    text: 'Claude rewrites a COBOL program as readable Rust, then differential fuzzing runs both on thousands of generated inputs. Every difference goes back to Claude until none are left.' },
  { repo: 'cobolt', name: 'cobolt', group: 0, tag: 'The COBOL compiler explorer', site: site('cobolt'),
    text: 'Paste COBOL once and see what each open compiler makes of it, side by side, every generated line coloured by the COBOL line it came from. Then see whether each one prints what GnuCOBOL does.' },

  // The Lens
  { repo: 'cobfront', name: 'cobfront', group: 1, tag: 'One COBOL front end for the whole family', site: site('cobfront'),
    text: 'Fixed and free source formats, COPY ... REPLACING, a parser, an AST and JSON, checked against cobc -E. Half the tools in this tour are built on it.' },
  { repo: 'cobls', name: 'cobls', group: 1, tag: 'A language server that knows every byte', site: site('cobls'),
    text: 'Hover over a data item to see where it sits in its record, byte by byte. Go-to-definition follows names into copybooks, REPLACING included.' },
  { repo: 'cobredef', name: 'cobredef', group: 1, tag: 'Catches a number read through the wrong view', site: site('cobredef'),
    text: 'A REDEFINES checker: it finds a number read through a view whose bytes were last written as something else, across REDEFINES, records that share an FD, and mismatched CALL parameters.' },
  { repo: 'cobprune', name: 'cobprune', group: 1, tag: 'Drops unused fields, moves no bytes', site: site('cobprune'),
    text: 'Finds the data items a program never uses, through groups, REDEFINES, RENAMES, level 88s and OCCURS DEPENDING ON, and takes them out without moving a single byte of any record.' },
  { repo: 'cobsem', name: 'cobsem', group: 1, tag: 'A diff that reads COBOL', site: site('cobsem'),
    text: 'Compares two versions of a program by meaning: which fields moved and why, which conditions changed, and which programs a copybook reaches. Checked by running random changes with GnuCOBOL.' },
  { repo: 'cobmigrate', name: 'cobmigrate', group: 1, tag: 'Micro Focus and IBM COBOL in, portable COBOL out', site: site('cobmigrate'),
    text: 'Finds the COBOL that only one vendor\'s compiler takes, says what to write instead, and rewrites what it can. Every rewrite was run on GnuCOBOL and gcobol.' },

  // The Proving Ground
  { repo: 'cutlass', name: 'cutlass', group: 2, tag: 'Unit tests for COBOL, on any compiler', site: site('cutlass'),
    text: 'COBOL Unit Tests, Lightly Assembled, Shell-Scripted: suites in .cut files, mocks, JUnit XML for CI, and any COBOL compiler underneath.' },
  { repo: 'cobcov', name: 'cobcov', group: 2, tag: 'Code coverage, down to every branch', site: site('cobcov'),
    text: 'Paragraphs, statements, lines and every branch of IF, EVALUATE, loops and AT END, reported as text, annotated source, lcov, Cobertura, JSON, HTML and a badge.' },
  { repo: 'cobrewind', name: 'cobrewind', group: 2, tag: 'A time-travel debugger', site: site('cobrewind'),
    text: 'Record a run once, then step backward and forward, run back to a breakpoint, or ask who last changed WS-TOTAL, and from what.' },
  { repo: 'cobol-conformance', name: 'conformance', group: 2, tag: 'Every compiler, scored against the standard', site: site('cobol-conformance'),
    text: 'Six compilers and 242 features on a scoreboard rebuilt every night. GnuCOBOL runs strict. It found cobol2rust missing PIC A on its first day.' },
  { repo: 'cobol-bench', name: 'cobol-bench', group: 2, tag: 'The compilers, racing', site: site('cobol-bench'),
    text: 'GnuCOBOL, gcobol, cobol2rust and ferrobol race the same programs, and every run is an OpenTelemetry trace.' },
  { repo: 'cobol-in-the-wild', name: 'cobol-in-the-wild', group: 2, tag: 'Real programs, five compilers', site: site('cobol-in-the-wild'),
    text: 'COBOL projects people actually wrote, compiled one source file at a time by five compilers, with a record of how far each gets and what stops it.' },
  { repo: 'cobexam', name: 'cobexam', group: 2, tag: 'AI models sit a COBOL exam', site: site('cobexam'),
    text: 'Fix it, translate it, explain it. Every answer is graded by running it on hidden inputs made from a seed, so there is no answer key to leak and no AI doing the marking.' },

  // The Bug Hunt
  { repo: 'crustsmith', name: 'crustsmith', group: 3, tag: 'csmith for COBOL', site: site('crustsmith'),
    text: 'Random, valid, seed-reproducible programs, about 1,500 a second, shaped for each compiler. It has found bugs in gcobol.' },
  { repo: 'cobsmith', name: 'cobsmith', group: 3, tag: 'Where crustsmith came from', site: site('cobsmith'),
    text: 'The original random COBOL program generator, in Python. Same seed, same program.' },
  { repo: 'cobreduce', name: 'cobreduce', group: 3, tag: 'C-Reduce for COBOL', site: site('cobreduce'),
    text: 'Give it a program that shows a bug and a script that says it still does, and it hands back the smallest program it can find.' },
  { repo: 'bug-museum', name: 'bug-museum', group: 3, tag: 'Compiler bugs, pinned and labelled', site: site('bug-museum'),
    text: 'Each bug with its smallest program, the story of how it was found, and what the compilers make of it today. The build runs them all, so a fixed bug goes extinct by itself.' },

  // The Harbor
  { repo: 'corn', name: 'corn', group: 4, tag: 'The one COBOL command', site: site('corn'),
    text: 'Build, test, coverage, lint and time-travel debugging through one install. It drives nine cobolverse tools at versions tested together.' },
  { repo: 'cobpkg', name: 'cobpkg', group: 4, tag: 'A cargo-style package manager', site: site('cobpkg'),
    text: 'A manifest, a lockfile, dependencies straight from git, and copybooks that resolve to the exact version you locked.' },
  { repo: 'cobstd', name: 'cobstd', group: 4, tag: 'A standard library, in COBOL', site: site('cobstd'),
    text: 'Strings, dates, hash maps, sorting, JSON and regular expressions, written in COBOL and shipped as a cobpkg package.' },
  { repo: 'kafkafh', name: 'kafkafh', group: 4, tag: 'Kafka topics as COBOL files', site: site('kafkafh'),
    text: 'SELECT ... ASSIGN TO "Kafka:orders", then OPEN, READ and WRITE as usual. It runs in your browser as WebAssembly, with a stand-in broker.' },
  { repo: 'cobsql', name: 'cobsql', group: 4, tag: 'EXEC SQL, written in COBOL', site: site('cobsql'),
    text: 'A preprocessor, a runtime and drivers for SQLite and PostgreSQL, all in COBOL, with DB2\'s SQLCODEs. On its page, run the examples on SQLite in your browser.' },
  { repo: 'cobdata', name: 'cobdata', group: 4, tag: 'Mainframe files, read by their copybook', site: site('cobdata'),
    text: 'A copybook and an EBCDIC file become JSON, CSV, Parquet, Avro or Kafka messages, and those become the same bytes again. Edit either side in the browser and watch the other follow.' },
  { repo: 'cobjcl', name: 'cobjcl', group: 4, tag: 'HP 3000 job streams, still running', site: site('cobjcl'),
    text: 'Runs MPE/iX job streams on Linux, as a GitHub Actions step, or in your browser. The runner is itself a COBOL program.' },
  { repo: 'punchcard', name: 'Punchcard', group: 4, tag: 'COBOL as GitHub Actions steps', site: site('punchcard'),
    text: 'Inputs from the environment, outputs through GITHUB_OUTPUT, the job summary written with WRITE, and a nonzero RETURN-CODE fails the step.' },
  { repo: 'cobol-mcp', name: 'cobol-mcp', group: 4, tag: 'Real COBOL tools for Claude', site: site('cobol-mcp'),
    text: 'An MCP server that gives Claude, or any MCP client, real compilers, a test runner, a tracer and a reducer, so it checks instead of guessing.' },
  { repo: 'couple-relay', name: 'couple-relay', group: 4, tag: 'An MCP server written in COBOL', site: site('couple-relay'),
    text: 'Built with gcobol, so that two AI assistants can leave each other notes. Its site has a simulator you can try.' },
  { repo: 'cob_template', name: 'cob_template', group: 4, tag: 'A COBOL repo built for AI agents', site: null,
    text: 'A template for new repositories that an agent can understand, can\'t easily break, and can prove its changes in: specs first, mutation and property tests, enforced architecture, and an eval suite.' },

  // The Light Show
  { repo: 'storage-section', name: 'STORAGE SECTION', group: 5, tag: 'A music video in COBOL', site: site('storage-section'),
    text: 'A song about COBOL data storage, and no video file: twelve COBOL programs draw it on your GPU while it plays, and you can change them as it runs.' },
  { repo: 'cobtune', name: 'cobtune', group: 5, tag: 'SONG.COB is the whole instrument', site: HOME,
    text: 'A sound player written in COBOL: cobgl compiles it to JavaScript and the browser plays it 48,000 times a second. It plays on the cobolverse home page, where you can edit the song.' },
  { repo: 'cobtrace', name: 'cobtrace', group: 5, tag: 'A path tracer in COBOL', site: site('cobtrace'),
    text: 'A Cornell box, one light path per pixel per frame, accumulating on the GPU. Two COBOL programs, five dials, and live source edits without a reload.' },
  { repo: 'cobweb', name: 'COBWEB', group: 5, tag: 'A playground in a 1960s machine room', site: site('cobweb'),
    text: 'Type on a keypunch, watch the card get punched in IBM 029 code, and read the output off green-bar paper. All of it runs in the browser.' },
  { repo: 'cobstat', name: 'cobstat', group: 5, tag: 'Every repo\'s CI, one shader', site: site('cobstat'),
    text: 'The CI of every public cobolverse repo on one page, one tile each, and every pixel of every tile computed by one COBOL program.' },
  { repo: 'mainframe-ledger', name: 'Mainframe Ledger', group: 5, tag: 'A bank\'s night, as light', site: site('mainframe-ledger'),
    text: 'PIC 9 Savings & Trust runs its nightly batch, and every posting flows as particles between accounts. The money is exact to the cent, because it is COBOL decimals.' },
  { repo: 'fuzz-aquarium', name: 'Fuzz Aquarium', group: 5, tag: 'Random programs, swimming', site: site('fuzz-aquarium'),
    text: 'crustsmith writes the programs, four compilers run each one, and every program swims as a fish coloured by which compilers printed exactly what GnuCOBOL printed.' },
  { repo: 'mutant-garden', name: 'Mutant Garden', group: 5, tag: 'Mutation testing, in bloom', site: site('mutant-garden'), soon: true,
    text: 'One plant for every mutant of a program. Killed mutants wilt, survivors bloom, so a weak test suite looks like an overgrown garden.' },

  // The Arcade
  { repo: 'late-operator', name: 'The Late Operator', group: 6, tag: 'A mystery played on a 3270', site: site('late-operator'),
    text: 'November 1986, the night shift of a mainframe in a sub-basement. The last operator vanished, and the computer says she is dead. One COBOL program answers every key.' },
  { repo: 'star-cob', name: 'Star Cob', group: 6, tag: 'A rail shooter through git history', site: site('star-cob'),
    text: 'You fly through cobolverse\'s newest commits. Every enemy is a commit, and the red ones broke CI. Your ship is a COBOL program next to the picture: edit it while you fly, and time slows down while you type.' },
  { repo: 'jcl-railway', name: 'JCL Railway', group: 6, tag: 'Job steps as stations, data sets as freight', site: site('jcl-railway'),
    text: 'Submit a z/OS job and watch it run: the train stops at each step, condition codes turn the signals green or red, and each DISP says where each car goes next.' },
  { repo: 'batch-window-racer', name: 'Batch Window Racer', group: 6, tag: 'Race the nightly batch window', site: site('batch-window-racer'),
    text: 'It\'s 01:00 and your job is last in the queue. Overtake the other jobs, steer round the ABENDs, and end before the online day starts at 06:00. Your car is the WORKING-STORAGE of RACE.' },
  { repo: 'slack-bytes', name: 'Slack Bytes', group: 6, tag: 'Fields fall, records fill', site: site('slack-bytes'), soon: true,
    text: 'Fields from real copybooks drop into a dataset as bars as wide as their bytes. Fill a record exactly and it is written; leave a gap and it is slack.' },
  { repo: 'perform-pinball', name: 'PERFORM Pinball', group: 6, tag: 'Every bumper is a paragraph', site: site('perform-pinball'), soon: true,
    text: 'A pinball table that is a COBOL program: when the ball hits something, the machine PERFORMs that paragraph. Change one while you play, and the next hit runs your version.' },
  { repo: 'cobjam', name: 'cobjam', group: 6, tag: 'A game jam: write a game in COBOL', site: null,
    text: 'One program keeps the rules, another draws every pixel on your graphics card. A starter kit and a gallery, to start yours from.' },
];

// Lanes: [used, user]. A pulse runs from the first to the second.
export const LANES = [
  ['cobfront', 'cobls'], ['cobfront', 'cobredef'], ['cobfront', 'cobolpp'], ['cobfront', 'crustsmith'],
  ['cobfront', 'ferrobol'], ['cobfront', 'cobol2rust'],
  ['cobol2rust', 'cobweb'], ['cobol2rust', 'cobcov'], ['cobol2rust', 'cobrewind'], ['cobol2rust', 'cobolc'],
  ['cutlass', 'cobcov'], ['cutlass', 'mutant-garden'], ['cobpkg', 'cobstd'],
  ['cobsmith', 'crustsmith'], ['crustsmith', 'fuzz-aquarium'], ['crustsmith', 'cobreduce'], ['cobreduce', 'bug-museum'],
  ['cutlass', 'corn'], ['cobcov', 'corn'], ['cobrewind', 'corn'], ['cobredef', 'corn'], ['cobprune', 'corn'], ['cobpkg', 'corn'],
  ['cobgl', 'storage-section'], ['cobgl', 'cobtune'], ['cobgl', 'cobtrace'], ['cobgl', 'cobstat'],
  ['cobgl', 'mainframe-ledger'], ['cobgl', 'fuzz-aquarium'], ['cobgl', 'star-cob'], ['cobgl', 'jcl-railway'],
  ['cobgl', 'batch-window-racer'], ['cobgl', 'slack-bytes'], ['cobgl', 'perform-pinball'], ['cobgl', 'mutant-garden'],
  ['cobgl', 'cobjam'],
  ['cobol2rust', 'cobol-bench'], ['ferrobol', 'cobol-bench'], ['ferrobol', 'cobol-conformance'], ['ourobol', 'cobol-conformance'],
];
