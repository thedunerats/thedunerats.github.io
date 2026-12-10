import { useState, useEffect, useRef, useCallback, FormEvent, KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import '../css/TerminalEasterEgg.css';

interface Line {
    type: 'input' | 'output' | 'error';
    text: string;
}

const PROMPT = 'visitor@richard.dev:~$';

const BANNER: Line[] = [
    ' \u256d\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u256e',
    ' \u2502         richard bassin :: shell v1.0          \u2502',
    ' \u2502     visitor@richard.dev  \u2014  type "help"       \u2502',
    ' \u2570\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u256f',
    '',
].map(text => ({ type: 'output' as const, text }));

const FUN_FACTS = [
    'Deployed to prod on a Friday. Zero regrets.',
    'Coffee intake: classified.',
    'My spirit animal is a stack trace.',
    'Once debugged for 6 hours. It was a missing semicolon.',
    'Tabs vs spaces? Yes.',
    'Best debugging tool: a rubber duck named Gerald.',
    'sudo make me a sandwich — it worked.',
    'git commit -m "final final FINAL fix"',
];

const FORTUNES = [
    '"The best way to predict the future is to implement it." — Alan Kay',
    '"Talk is cheap. Show me the code." — Linus Torvalds',
    '"First, solve the problem. Then, write the code." — John Johnson',
    '"Any fool can write code that a computer can understand.\n  Good programmers write code that humans can understand." — Martin Fowler',
    '"Make it work, make it right, make it fast." — Kent Beck',
    '"Code is like humor. When you have to explain it, it\'s bad." — Cory House',
    '"Programs must be written for people to read, and only incidentally\n  for machines to execute." — Harold Abelson',
];

const HELP_LINES = [
    'Available commands:',
    '',
    '  \u2500\u2500 Portfolio \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500',
    '  about         who is Richard?',
    '  skills        tech stack',
    '  exp           work experience',
    '  projects      personal projects',
    '  contact       get in touch',
    '  whoami        fun facts',
    '',
    '  \u2500\u2500 Navigation \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500',
    '  goto <page>   navigate: home | graphics | links',
    '  open <target> open in new tab: github | linkedin | instagram',
    '',
    '  \u2500\u2500 Utilities \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500',
    '  date          current date & time',
    '  history       command history',
    '  man <cmd>     brief manual for a command',
    '  ping <host>   network ping',
    '  uname         system info',
    '',
    '  \u2500\u2500 Fun \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500',
    '  neofetch      system info display',
    '  fortune       random dev quote',
    '  git log       commit history',
    '  ps            running processes',
    '  coffee        \u2615',
    '  donutboi      \ud83c\udf69  don\'t ask. just try it.',
    '',
    '  \u2500\u2500 Terminal \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500',
    '  banner        show welcome banner',
    '  clear         clear terminal output',
    '  exit          close terminal',
    '',
    '  Tip: \u2191/\u2193 for history, Tab to autocomplete.',
];

const ABOUT_LINES = [
    "Full-stack software engineer passionate about clean architecture",
    "and systems that actually scale. 5+ years across fintech,",
    "cybersecurity, IoT, and data pipelines.",
    "",
    "Also does graphic design on the side — check out /graphics.",
    "Differ from the others. Drive the creativity train. Do good every day.",
];

const SKILLS_LINES = [
    'Tech Stack:',
    '',
    '  Languages   Python  Java  TypeScript  SQL  Golang',
    '  Backend     Spring Boot  Quarkus  FastAPI  Node.js',
    '  Cloud/Infra AWS  Azure  Docker  Kubernetes  Linux',
    '  Data        Apache Spark  Kafka  PostgreSQL  OracleSQL',
    '  Frontend    React  TypeScript  Vite  Tailwind CSS  Angular',
];

const EXP_LINES = [
    'Work Experience:',
    '',
    '  Jun 2026 \u2013 Present   Software Engineer @ Airlock Digital',
    '  Aug 2023 \u2013 Jan 2026  Software Engineer @ Principal Financial Group',
    '  Dec 2022 \u2013 May 2023  Software Engineer @ JLG Industries',
    '  Jul 2021 \u2013 Dec 2022  Software Engineer @ Wells Fargo',
    '  Mar 2019 \u2013 Dec 2021  Software Engineer @ Revature',
];

const PROJECTS_LINES = [
    'Personal Projects:',
    '',
    '  InsulinGo Tracker',
    '    Wearable companion app for insulin tracking.',
    '    Showcased at the UC Davis 2017 Engineering Showcase.',
    '',
    '  RABTees (this site)',
    '    Custom graphic design portfolio — see /graphics.',
];

const CONTACT_LINES = [
    'Get in touch:',
    '',
    '  GitHub     github.com/thedunerats',
    '  LinkedIn   linkedin.com/in/richard-bassin-772332113',
    '  Instagram  @thedunerats',
    '',
    "Or scroll down on the homepage and use the contact form.",
];

const NEOFETCH_LINES = [
    '        richard@richard.dev',
    '       \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500',
    '  OS:        RichOS 2.0 (Artisan Build)',
    '  Host:      The Internet',
    '  Kernel:    React 18 / Vite 6',
    '  Uptime:    5+ years of shipping',
    '  Shell:     this one',
    '  CPU:       Big Brain\u2122 (8 cores, caffeinated)',
    '  Memory:    varies  (node_modules: \u221e)',
    '  Theme:     dark (always dark)',
    '  Languages: Python  Java  TypeScript  Golang  SQL',
];

const GIT_LOG_LINES = [
    'commit f3a2b1c (HEAD \u2192 main, origin/main)',
    'Author: Richard Bassin <rb@richard.dev>',
    'Date:   Mon Dec  8 2026',
    '',
    '    final final FINAL fix for real this time',
    '',
    'commit a9e8d7b',
    'Author: Richard Bassin <rb@richard.dev>',
    'Date:   Sun Dec  7 2026',
    '',
    '    refactor everything for no reason at 2am',
    '',
    'commit 5c4b3a2',
    'Author: Richard Bassin <rb@richard.dev>',
    'Date:   Sat Dec  6 2026',
    '',
    "    it works, don't touch it",
    '',
    'commit 2b1a9f8',
    'Author: Richard Bassin <rb@richard.dev>',
    'Date:   Fri Dec  5 2026',
    '',
    '    add feature, break nothing (allegedly)',
    '',
    '(end of log)',
];

const PS_LINES = [
    '  PID    CMD                        STATUS',
    '  \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500',
    '  1      init (portfolio)            running',
    '  42     coffee-daemon               running',
    '  127    vim (3 unsaved buffers)     running',
    '  404    social-life                 not found',
    '  418    work-life-balance           running (barely)',
    '  666    node_modules                consuming memory',
    '  1337   react-dev-server            hot reloading',
    '  9999   overthinking.sh             always running',
];

const COFFEE_LINES = [
    '    ( (  ',
    '     ) ) ',
    '  ........',
    '  |      |]',
    '  \\      / ',
    "   `----'  ",
    '',
    '  \u2615  brewed fresh',
];

const MAN_PAGES: Record<string, string[]> = {
    about:    ['NAME: about', 'USAGE: about', 'DESCRIPTION: Shows a brief bio of Richard.'],
    skills:   ['NAME: skills', 'USAGE: skills', 'DESCRIPTION: Displays the full tech stack.'],
    exp:      ['NAME: exp', 'USAGE: exp | experience', 'DESCRIPTION: Lists full work history.'],
    projects: ['NAME: projects', 'USAGE: projects', 'DESCRIPTION: Shows personal projects.'],
    contact:  ['NAME: contact', 'USAGE: contact', 'DESCRIPTION: Social links and contact form info.'],
    whoami:   ['NAME: whoami', 'USAGE: whoami', 'DESCRIPTION: Who is this person, really?'],
    goto:     ['NAME: goto', 'USAGE: goto <home|graphics|links>', 'DESCRIPTION: Navigates to the given page.'],
    open:     ['NAME: open', 'USAGE: open <github|linkedin|instagram>', 'DESCRIPTION: Opens a profile in a new tab.'],
    fortune:  ['NAME: fortune', 'USAGE: fortune', 'DESCRIPTION: Outputs a random developer quote.'],
    ping:     ['NAME: ping', 'USAGE: ping <host>', 'DESCRIPTION: Sends fake ICMP packets into the void.'],
    neofetch: ['NAME: neofetch', 'USAGE: neofetch', 'DESCRIPTION: Displays system information.'],
    history:  ['NAME: history', 'USAGE: history', 'DESCRIPTION: Shows previous commands from this session.'],
    clear:    ['NAME: clear', 'USAGE: clear', 'DESCRIPTION: Clears the terminal screen.'],
    exit:     ['NAME: exit', 'USAGE: exit | quit', 'DESCRIPTION: Closes the terminal.'],
};

const ALL_COMMANDS = [
    'help', 'about', 'skills', 'exp', 'experience',
    'projects', 'contact', 'whoami', 'goto', 'open',
    'banner', 'clear', 'exit', 'quit',
    'date', 'uname', 'neofetch', 'fortune', 'git',
    'ps', 'coffee', 'brew', 'donutboi', 'history', 'ping', 'man',
    'ls', 'pwd', 'echo', 'sudo', 'rm', 'cat',
];

/** Renders one frame of the classic donut.c torus. Returns 22 strings, each 80 chars wide. */
function renderDonut(A: number, B: number): string[] {
    const W = 80, H = 22;
    const buf = new Array<string>(W * H).fill(' ');
    const zbuf = new Array<number>(W * H).fill(0);
    const chars = '.,-~:;=!*#$@';

    for (let j = 0; j < 6.28; j += 0.07) {
        for (let i = 0; i < 6.28; i += 0.02) {
            const sinI = Math.sin(i), cosI = Math.cos(i);
            const sinJ = Math.sin(j), cosJ = Math.cos(j);
            const sinA = Math.sin(A), cosA = Math.cos(A);
            const sinB = Math.sin(B), cosB = Math.cos(B);

            const h = cosJ + 2;
            const D = 1 / (sinI * h * sinA + sinJ * cosA + 5);
            const t = sinI * h * cosA - sinJ * sinA;

            const x = Math.floor(40 + 30 * D * (cosI * h * cosB - t * sinB));
            const y = Math.floor(11 + 15 * D * (cosI * h * sinB + t * cosB));
            const o = x + W * y;
            const N = Math.floor(8 * ((sinJ * sinA - sinI * cosJ * cosA) * cosB
                - sinI * cosJ * sinA - sinJ * cosA - cosI * cosJ * sinB));

            if (y >= 0 && y < H && x >= 0 && x < W && D > zbuf[o]) {
                zbuf[o] = D;
                buf[o] = chars[Math.max(N, 0)];
            }
        }
    }

    return Array.from({ length: H }, (_, r) => buf.slice(r * W, (r + 1) * W).join(''));
}

function runCommand(
    raw: string,
    navigate: ReturnType<typeof useNavigate>,
    onClose: () => void,
    onClear: () => void,
    cmdHistory: string[],
): Line[] {
    const parts = raw.trim().split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg = parts[1]?.toLowerCase();

    switch (cmd) {
        // ── Portfolio ──────────────────────────────────────────
        case 'help':    return HELP_LINES.map(t => ({ type: 'output', text: t }));
        case 'about':   return ABOUT_LINES.map(t => ({ type: 'output', text: t }));
        case 'skills':  return SKILLS_LINES.map(t => ({ type: 'output', text: t }));
        case 'exp':
        case 'experience': return EXP_LINES.map(t => ({ type: 'output', text: t }));
        case 'projects': return PROJECTS_LINES.map(t => ({ type: 'output', text: t }));
        case 'contact': return CONTACT_LINES.map(t => ({ type: 'output', text: t }));
        case 'whoami':
            return [
                { type: 'output', text: 'Fun facts:' },
                { type: 'output', text: '' },
                ...FUN_FACTS.map(f => ({ type: 'output' as const, text: `  \u2022 ${f}` })),
            ];

        // ── Navigation ─────────────────────────────────────────
        case 'goto': {
            if (!arg) return [{ type: 'error', text: 'Usage: goto <home | graphics | links | lab>' }];
            const routes: Record<string, string> = { home: '/', graphics: '/graphics', links: '/links', fea: '/fea' };
            if (routes[arg]) {
                setTimeout(() => { onClose(); navigate(routes[arg]); }, 350);
                return [{ type: 'output', text: `Navigating to /${arg === 'home' ? '' : arg}...` }];
            }
            return [{ type: 'error', text: `Unknown page: "${arg}". Options: home, graphics, links, fea` }];
        }
        case 'open': {
            if (!arg) return [{ type: 'error', text: 'Usage: open <github | linkedin | instagram>' }];
            const targets: Record<string, { url: string; label: string }> = {
                github:    { url: 'https://github.com/thedunerats', label: 'GitHub' },
                linkedin:  { url: 'https://www.linkedin.com/in/richard-bassin-772332113/', label: 'LinkedIn' },
                instagram: { url: 'https://instagram.com/thedunerats', label: 'Instagram' },
            };
            const target = targets[arg];
            if (!target) return [{ type: 'error', text: `open: unknown target "${arg}". Try: github, linkedin, instagram` }];
            window.open(target.url, '_blank', 'noopener,noreferrer');
            return [{ type: 'output', text: `Opening ${target.label}...` }];
        }

        // ── Utilities ──────────────────────────────────────────
        case 'date':
            return [{ type: 'output', text: new Date().toLocaleString() }];
        case 'uname':
            return [{ type: 'output', text: 'RichOS 2.0 richard.dev 5.4.20-artisan #1 SMP x86_64 GNU/TypeScript' }];
        case 'history':
            if (cmdHistory.length === 0) return [{ type: 'output', text: 'No commands in history yet.' }];
            return cmdHistory.map((c, i) => ({ type: 'output' as const, text: `  ${cmdHistory.length - i}  ${c}` }));
        case 'man': {
            if (!arg) return [{ type: 'error', text: 'What manual page do you want? Try: man help' }];
            const page = MAN_PAGES[arg];
            if (page) return page.map(t => ({ type: 'output', text: t }));
            return [{ type: 'error', text: `No manual entry for "${arg}"` }];
        }
        case 'ping': {
            if (!arg) return [{ type: 'error', text: 'Usage: ping <host>' }];
            if (arg === 'localhost' || arg === '127.0.0.1') return [
                { type: 'output', text: `PING ${arg}: 56 data bytes` },
                { type: 'output', text: `64 bytes from ${arg}: icmp_seq=0 ttl=64 time=0.042 ms` },
                { type: 'output', text: `64 bytes from ${arg}: icmp_seq=1 ttl=64 time=0.038 ms` },
                { type: 'output', text: `Pong. (you pinged yourself — big brain move)` },
            ];
            return [
                { type: 'output', text: `PING ${arg}: 56 data bytes` },
                { type: 'output', text: `64 bytes from ${arg}: icmp_seq=0 ttl=64 time=12.4 ms` },
                { type: 'output', text: `64 bytes from ${arg}: icmp_seq=1 ttl=64 time=11.8 ms` },
                { type: 'output', text: `64 bytes from ${arg}: icmp_seq=2 ttl=64 time=13.1 ms` },
                { type: 'output', text: `--- ${arg} ping statistics ---` },
                { type: 'output', text: `3 packets transmitted, 3 received, 0% packet loss` },
            ];
        }

        // ── Fun ────────────────────────────────────────────────
        case 'neofetch': return NEOFETCH_LINES.map(t => ({ type: 'output', text: t }));
        case 'fortune':
            return [{ type: 'output', text: FORTUNES[Math.floor(Math.random() * FORTUNES.length)] }];
        case 'git':
            if (arg === 'log') return GIT_LOG_LINES.map(t => ({ type: 'output', text: t }));
            return [{ type: 'error', text: `git: "${arg ?? ''}" is not a git command here. Try: git log` }];
        case 'ps':      return PS_LINES.map(t => ({ type: 'output', text: t }));
        case 'coffee':
        case 'brew':    return COFFEE_LINES.map(t => ({ type: 'output', text: t }));
        case 'donutboi':
            return [
                { type: 'output', text: '' },
                { type: 'output', text: '  \u2728  D O N U T  B O I  \u2728' },
                { type: 'output', text: '' },
                { type: 'output', text: '  "JIMMY!! This torus has a creamy filling!!' },
                { type: 'output', text: '   The secret is in the rotation \u2014 it CANNOT stop!!"' },
                { type: 'output', text: '                        \u2014 Hugh Neutron, definitely' },
                { type: 'output', text: '' },
                { type: 'output', text: '  Type any command to interrupt the spin.' },
                { type: 'output', text: '' },
            ];

        // ── Terminal ───────────────────────────────────────────
        case 'banner':  return [...BANNER];
        case 'clear':   onClear(); return [];
        case 'exit':
        case 'quit':    setTimeout(onClose, 100); return [];

        // ── Classic shell commands ─────────────────────────────
        case 'ls':      return [{ type: 'output', text: 'about/  skills/  experience/  projects/  contact.txt  .secrets' }];
        case 'pwd':     return [{ type: 'output', text: '/home/visitor/richard.dev' }];
        case 'cat':
            if (arg === '.secrets') return [{ type: 'error', text: 'Permission denied. Nice try.' }];
            return [{ type: 'error', text: `cat: ${arg ?? ''}: No such file or directory` }];
        case 'echo':    return [{ type: 'output', text: parts.slice(1).join(' ') }];
        case 'sudo':    return [{ type: 'error', text: 'You are not root here.' }];
        case 'rm':      return [{ type: 'error', text: "I'd rather you didn't." }];
        case 'vi':
        case 'vim':     return [{ type: 'error', text: 'You are now trapped. Type :q to exit. (just kidding — type exit)' }];
        case 'curl':    return [{ type: 'output', text: 'curl: try the contact form instead, it\'s friendlier.' }];
        case '':        return [];
        default:        return [{ type: 'error', text: `Command not found: "${cmd}". Type "help" for available commands.` }];
    }
}

export default function TerminalEasterEgg() {
    const [isOpen, setIsOpen] = useState(false);
    const [lines, setLines] = useState<Line[]>([]);
    const [initialized, setInitialized] = useState(false);
    const [input, setInput] = useState('');
    const [cmdHistory, setCmdHistory] = useState<string[]>([]);
    const [, setHistIdx] = useState(-1);
    const [donutActive, setDonutActive] = useState(false);
    const [donutFrame, setDonutFrame] = useState<string[]>([]);
    const donutA = useRef(1);
    const donutB = useRef(1);
    const donutRaf = useRef<number>(0);
    const lastFrameMs = useRef(0);

    const inputRef = useRef<HTMLInputElement>(null);
    const bodyRef = useRef<HTMLDivElement>(null);
    const navigate = useNavigate();

    const close = useCallback(() => setIsOpen(false), []);
    const clearLines = useCallback(() => setLines([]), []);

    // Ctrl+` toggles the terminal; Escape closes it
    useEffect(() => {
        const onKeyDown = (e: globalThis.KeyboardEvent) => {
            if (e.ctrlKey && e.key === '`') {
                e.preventDefault();
                setIsOpen(prev => !prev);
            }
            if (e.key === 'Escape') setIsOpen(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    useEffect(() => {
        if (isOpen) {
            if (!initialized) {
                setLines([...BANNER]);
                setInitialized(true);
            }
            setTimeout(() => inputRef.current?.focus(), 50);
        } else {
            setDonutActive(false);
        }
    }, [isOpen, initialized]);

    useEffect(() => {
        bodyRef.current?.scrollTo(0, bodyRef.current.scrollHeight);
    }, [lines]);

    // Scroll to bottom and render first frame when donut starts
    useEffect(() => {
        if (donutActive) {
            setDonutFrame(renderDonut(donutA.current, donutB.current));
            setTimeout(() => bodyRef.current?.scrollTo(0, bodyRef.current.scrollHeight), 0);
        }
    }, [donutActive]);

    // rAF animation loop — ~20fps cap so it doesn't thrash the CPU
    useEffect(() => {
        if (!donutActive) return;
        donutA.current = 1;
        donutB.current = 1;
        lastFrameMs.current = 0;

        const tick = (ms: number) => {
            if (ms - lastFrameMs.current > 50) {
                donutA.current += 0.07;
                donutB.current += 0.03;
                setDonutFrame(renderDonut(donutA.current, donutB.current));
                lastFrameMs.current = ms;
            }
            donutRaf.current = requestAnimationFrame(tick);
        };

        donutRaf.current = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(donutRaf.current);
    }, [donutActive]);

    const submit = useCallback((e: FormEvent) => {
        e.preventDefault();
        const cmd = input.trim();
        const inputLine: Line = { type: 'input', text: cmd };

        // Any new command stops the donut
        setDonutActive(false);

        const output = runCommand(cmd, navigate, close, clearLines, cmdHistory);

        if (cmd.toLowerCase() === 'clear') {
            if (cmd) setCmdHistory(prev => [cmd, ...prev]);
            setInput('');
            setHistIdx(-1);
            return;
        }

        setLines(prev => [...prev, inputLine, ...output]);

        if (cmd.toLowerCase() === 'donutboi') {
            setDonutActive(true);
        }

        if (cmd) setCmdHistory(prev => [cmd, ...prev]);
        setInput('');
        setHistIdx(-1);
    }, [input, navigate, close, clearLines, cmdHistory]);

    const onKeyDown = useCallback((e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHistIdx(prev => {
                const next = Math.min(prev + 1, cmdHistory.length - 1);
                setInput(cmdHistory[next] ?? '');
                return next;
            });
        }
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHistIdx(prev => {
                const next = Math.max(prev - 1, -1);
                setInput(next === -1 ? '' : (cmdHistory[next] ?? ''));
                return next;
            });
        }
        if (e.key === 'Tab') {
            e.preventDefault();
            const match = ALL_COMMANDS.find(c => c.startsWith(input) && c !== input);
            if (match) setInput(match);
        }
    }, [cmdHistory, input]);

    if (!isOpen) return null;

    return (
        <div
            className="terminal-overlay"
            onClick={e => { if (e.target === e.currentTarget) close(); }}
            role="presentation"
        >
            <div className="terminal-window" role="dialog" aria-label="Terminal" aria-modal="true">
                <div className="terminal-titlebar">
                    <div className="terminal-dots">
                        <button className="terminal-dot terminal-dot-red" onClick={close} aria-label="Close terminal" />
                        <span className="terminal-dot terminal-dot-yellow" aria-hidden="true" />
                        <span className="terminal-dot terminal-dot-green" aria-hidden="true" />
                    </div>
                    <span className="terminal-title">visitor@richard.dev — bash</span>
                    <div className="terminal-titlebar-spacer" />
                </div>

                <div className="terminal-body" ref={bodyRef}>
                    {lines.map((line, i) => (
                        <div key={i} className={`terminal-line terminal-line-${line.type}`}>
                            {line.type === 'input' && (
                                <span className="terminal-prompt">{PROMPT}&nbsp;</span>
                            )}
                            <span>{line.text}</span>
                        </div>
                    ))}
                    {donutActive && donutFrame.length > 0 && (
                        <pre className="terminal-donut-frame" aria-label="Rotating ASCII donut">
                            {donutFrame.join('\n')}
                        </pre>
                    )}
                </div>

                <form className="terminal-input-row" onSubmit={submit}>
                    <label htmlFor="terminal-input" className="terminal-prompt">
                        {PROMPT}&nbsp;
                    </label>
                    <input
                        id="terminal-input"
                        ref={inputRef}
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        onKeyDown={onKeyDown}
                        autoComplete="off"
                        spellCheck={false}
                        autoCapitalize="off"
                        className="terminal-input"
                    />
                </form>
            </div>
        </div>
    );
}
