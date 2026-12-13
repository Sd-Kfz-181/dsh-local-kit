/**
 * Offline assertions for the newest-Turn fold behind the pill.
 *
 * The browser half is loaded here through a `window.__ModuleLoader__` shim with
 * a minimal React stub: every assertion targets the pure window fold, so the
 * figures can be checked without a running Harness or a browser.
 *
 * Run with `npm test` (or `node test/fold.mjs`).
 */
import assert from 'node:assert/strict';

const registrations = [];
globalThis.window = {
	__ModuleLoader__: {
		load(registration) {
			registrations.push(registration);
		},
	},
};

// The bundle is plain CJS-shaped browser code: importing it executes
// `window.__ModuleLoader__.load`, which the shim above captured.
await import(new URL('../client.js', import.meta.url).href);

assert.equal(registrations.length, 1, 'client.js must register exactly one module');
assert.equal(registrations[0].id, 'dsh-local-kit', 'module id must equal the package name');

const reactStub = {
	Fragment: 'fragment',
	createElement: () => null,
	useCallback: (fn) => fn,
	useEffect: () => undefined,
	useLayoutEffect: () => undefined,
	useMemo: (fn) => fn(),
	useRef: (value) => ({ current: value ?? null }),
	useState: (value) => [typeof value === 'function' ? value() : value, () => {}],
	useSyncExternalStore: () => null,
};
const reactDomStub = { createPortal: () => null };
const module_ = registrations[0].factory((spec) => {
	if (spec === 'react') return reactStub;
	if (spec === 'react-dom') return reactDomStub;
	throw new Error(`unexpected require(${JSON.stringify(spec)})`);
});
const {
	foldEntries, summarise, readSummary, firstTokenTimeInStream, isTokenDelta,
	formatSeconds, formatSpeed, formatCount, displayFigures,
} = module_.internals;

/** One durable Session event as the window carries it. */
const durable = (event) => ({ type: 'event', event });
/** One client-only live chunk row. */
const transient = (event) => ({ type: 'transient', event });
/** Event envelope: the fold reads only `type`, `time`, and `data`. */
const ev = (type, time, data) => ({ type, time, data });
/** Live text delta as an in-flight Step emits it. */
const delta = (time, turn, step, text) => transient(ev('assistant/live-chunk', time, {
	attemptId: 'attempt-1', turn, step, chunk: { type: 'text-delta', index: 0, text },
}));
/** Live usage chunk: the last thing a stream reports before `finish`. */
const usageChunk = (time, turn, step, outputTokens) => transient(ev('assistant/live-chunk', time, {
	attemptId: 'attempt-1', turn, step, chunk: { type: 'usage', usage: { inputTokens: 10, outputTokens } },
}));
/** Durable settlement of one Step. */
const settlement = (time, turn, step, stream, usage) => durable(ev('assistant/message', time, {
	turn, step, message: { id: `m-${turn}-${step}`, content: [] }, stream, usage,
}));
/** The pill's own locale interpolation, without the locale service. */
const fakeT = (key, params) => (params === undefined ? key : key.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match)));

const checks = [];
/** Register one assertion with a readable name; failures abort the run. */
function check(name, run) {
	try {
		run();
		checks.push(name);
	} catch (error) {
		console.error(`FAIL ${name}\n     ${error.message}`);
		process.exitCode = 1;
	}
}

check('live stream: TTFT lands with the first token, speed waits for usage', () => {
	const entries = [
		durable(ev('turn/start', 1000, { turn: 7 })),
		durable(ev('step/start', 1100, { turn: 7, step: 1 })),
		delta(1150, 7, 1, ''),
		delta(1600, 7, 1, 'He'),
	];
	const summary = summarise(foldEntries(entries));
	assert.equal(summary.turn, 7);
	assert.equal(summary.steps, 1);
	assert.equal(summary.ttftMs, 500);
	assert.equal(summary.firstTokenAt, 1600);
	assert.equal(summary.pending, 'generating');
	assert.equal(summary.tps, null);
	assert.equal(summary.closed, false);
});

check('live stream: a usage chunk yields the Turn speed before settlement', () => {
	const entries = [
		durable(ev('turn/start', 1000, { turn: 7 })),
		durable(ev('step/start', 1100, { turn: 7, step: 1 })),
		delta(1600, 7, 1, 'He'),
		usageChunk(2600, 7, 1, 50),
	];
	const summary = summarise(foldEntries(entries));
	assert.equal(summary.ttftMs, 500);
	assert.equal(summary.decodeTokens, 50);
	assert.equal(summary.decodeMs, 1000);
	assert.equal(summary.tps, 50);
	assert.equal(summary.pending, null);
});

check('incremental appends equal a full refold', () => {
	const entries = [
		durable(ev('turn/start', 1000, { turn: 7 })),
		durable(ev('step/start', 1100, { turn: 7, step: 1 })),
		delta(1600, 7, 1, 'He'),
	];
	const incremental = module_.internals.foldInto(module_.internals.createFold(), entries, 0);
	const appended = entries.concat([usageChunk(2600, 7, 1, 50)]);
	module_.internals.foldInto(incremental, appended, entries.length);
	assert.deepEqual(summarise(incremental), summarise(foldEntries(appended)));
});

check('reload: a durable settlement reproduces TTFT from its packed stream', () => {
	const stream = [{ type: 'text-chunks', time0: 2500, index: 0, dt: [0, 120], texts: ['', 'Hello'] }];
	const entries = [
		durable(ev('turn/start', 2000, { turn: 3 })),
		durable(ev('step/start', 2100, { turn: 3, step: 1 })),
		settlement(3200, 3, 1, stream, { inputTokens: 5, outputTokens: 80 }),
		durable(ev('turn/end', 3300, { turn: 3, reason: 'success' })),
	];
	const summary = summarise(foldEntries(entries));
	assert.equal(summary.ttftMs, 400, 'first token is reconstructed from time0 + dt offsets');
	assert.equal(summary.decodeMs, 700);
	assert.equal(summary.decodeTokens, 80);
	assert.ok(Math.abs(summary.tps - 80 / 0.7) < 1e-9);
	assert.equal(summary.closed, true);
	assert.equal(summary.pending, null);
});

check('a name-bearing Tool-call run starts at its first member', () => {
	const stream = [{ type: 'tool-call-chunks', time0: 2500, index: 0, dt: [50], id: 'c1', name: 'read', args: ['', '{}'] }];
	assert.equal(firstTokenTimeInStream(stream), 2500);
});

check('a Tool-call run without a name starts at its first non-empty fragment', () => {
	const stream = [{ type: 'tool-call-chunks', time0: 2500, index: 0, dt: [40, 60], id: 'c1', args: ['', '', '{}'] }];
	assert.equal(firstTokenTimeInStream(stream), 2600);
});

check('an attempt that committed no message still times its Step', () => {
	const stream = [{ type: 'reasoning-chunks', time0: 1200, index: 0, dt: [30], texts: ['', 'think'] }];
	const entries = [
		durable(ev('turn/start', 1000, { turn: 2 })),
		durable(ev('step/start', 1100, { turn: 2, step: 1 })),
		durable(ev('assistant/attempt', 1500, { turn: 2, step: 1, stream })),
	];
	const summary = summarise(foldEntries(entries));
	assert.equal(summary.ttftMs, 130, 'the token time is time0 plus the offsets before its member');
	assert.equal(summary.pending, 'generating');
});

check('a multi-Step Turn reports its first latency and its total speed', () => {
	const entries = [
		durable(ev('turn/start', 1000, { turn: 1 })),
		durable(ev('step/start', 1100, { turn: 1, step: 1 })),
		delta(1400, 1, 1, 'a'),
		settlement(2000, 1, 1, [], { outputTokens: 30 }),
		durable(ev('step/start', 2100, { turn: 1, step: 2 })),
		delta(2600, 1, 2, 'b'),
		settlement(3600, 1, 2, [], { outputTokens: 60 }),
	];
	const summary = summarise(foldEntries(entries));
	assert.equal(summary.steps, 2);
	assert.equal(summary.ttftMs, 300, 'the Turn answers when its first Step does');
	assert.equal(summary.decodeTokens, 90);
	assert.equal(summary.decodeMs, 1600);
	assert.equal(summary.tps, 90 / 1.6);
});

check('a retry keeps the Step earlier attempt first token', () => {
	const laterStream = [{ type: 'text-chunks', time0: 2000, index: 0, dt: [0], texts: ['second'] }];
	const entries = [
		durable(ev('turn/start', 1000, { turn: 4 })),
		durable(ev('step/start', 1100, { turn: 4, step: 1 })),
		delta(1500, 4, 1, 'first'),
		durable(ev('llm/retry', 1700, { turn: 4, step: 1, attempt: 1, delayMs: 200 })),
		settlement(3000, 4, 1, laterStream, { outputTokens: 10 }),
	];
	const summary = summarise(foldEntries(entries));
	assert.equal(summary.firstTokenAt, 1500);
	assert.equal(summary.ttftMs, 400);
});

check('a closed Turn without a token reports nothing at all', () => {
	const earlier = [
		durable(ev('turn/start', 500, { turn: 1 })),
		durable(ev('step/start', 600, { turn: 1, step: 1 })),
		delta(900, 1, 1, 'x'),
		durable(ev('turn/end', 1000, { turn: 1, reason: 'success' })),
	];
	assert.notEqual(summarise(foldEntries(earlier)), null);
	const withEmptyLatest = earlier.concat([
		durable(ev('turn/start', 2000, { turn: 2 })),
		durable(ev('step/start', 2100, { turn: 2, step: 1 })),
		durable(ev('turn/end', 2200, { turn: 2, reason: 'error' })),
	]);
	assert.equal(summarise(foldEntries(withEmptyLatest)), null, 'a stale earlier Turn must not be relabelled 本轮');
});

check('a running Turn with no Step yet counts from the Turn start', () => {
	const entries = [
		durable(ev('turn/start', 5000, { turn: 9 })),
		transient(ev('assistant/live-chunk', 5200, { attemptId: 'a', turn: 9, step: 1, chunk: { type: 'block-start', index: 0, blockType: 'text' } })),
	];
	const summary = summarise(foldEntries(entries));
	assert.equal(summary.ttftMs, null);
	assert.equal(summary.pending, 'awaiting');
	assert.equal(summary.awaitingSince, 5000);
});

check('a window that starts mid-Step still times from its step/start', () => {
	const entries = [
		durable(ev('step/start', 1100, { turn: 9, step: 2 })),
		delta(1500, 9, 2, 'mid'),
	];
	const summary = summarise(foldEntries(entries));
	assert.equal(summary.turn, 9);
	assert.equal(summary.ttftMs, 400);
	assert.equal(summary.pending, 'generating');
});

check('malformed usage is ignored, not trusted', () => {
	const entries = [
		durable(ev('turn/start', 1000, { turn: 6 })),
		durable(ev('step/start', 1100, { turn: 6, step: 1 })),
		delta(1400, 6, 1, 'x'),
		usageChunk(2400, 6, 1, -1),
	];
	const summary = summarise(foldEntries(entries));
	assert.equal(summary.decodeTokens, 0);
	assert.equal(summary.tps, null);
	assert.equal(summary.pending, 'generating');
});

check('stale events of an older Turn never reopen it', () => {
	const entries = [
		durable(ev('step/start', 1000, { turn: 3, step: 1 })),
		delta(1300, 3, 1, 'x'),
		durable(ev('step/start', 2000, { turn: 4, step: 1 })),
		delta(2300, 4, 1, 'y'),
		durable(ev('assistant/message', 2400, { turn: 3, step: 1, message: { id: 'q', content: [] }, stream: [], usage: { outputTokens: 99 } })),
	];
	const summary = summarise(foldEntries(entries));
	assert.equal(summary.turn, 4);
	assert.equal(summary.ttftMs, 300);
	assert.equal(summary.decodeTokens, 0, 'the late Turn-3 settlement is not folded into Turn 4');
});

check('chunk classification matches the Host reader', () => {
	assert.equal(isTokenDelta({ type: 'text-delta', index: 0, text: '' }), false);
	assert.equal(isTokenDelta({ type: 'text-delta', index: 0, text: 'x' }), true);
	assert.equal(isTokenDelta({ type: 'reasoning-delta', index: 0, text: ' ' }), true);
	assert.equal(isTokenDelta({ type: 'tool-call-delta', index: 0, id: 'c', argumentsDelta: '' }), false);
	assert.equal(isTokenDelta({ type: 'tool-call-delta', index: 0, id: 'c', name: 'read', argumentsDelta: '' }), true);
	assert.equal(isTokenDelta({ type: 'usage', usage: { inputTokens: 1, outputTokens: 2 } }), false);
	assert.equal(isTokenDelta(null), false);
});

check('formatted figures match the shipped dialog shape', () => {
	assert.equal(formatSeconds(3600, fakeT), '3.6s');
	assert.equal(formatSeconds(162000, fakeT), '2m42s');
	assert.equal(formatSeconds(-5, fakeT), '0s');
	assert.equal(formatSpeed(142.4, fakeT), '142 tok/s');
	assert.equal(formatSpeed(3.55, fakeT), '3.6 tok/s');
	assert.equal(formatCount(0), '0');
	assert.equal(formatCount(1234), '1,234');
	assert.equal(formatCount(1234567), '1,234,567');
});

check('the panel counts this Step wait up while the first token is pending', () => {
	const summary = summarise(foldEntries([
		durable(ev('turn/start', 1000, { turn: 12 })),
		durable(ev('step/start', 1100, { turn: 12, step: 1 })),
	]));
	const figures = displayFigures(summary, 3300, fakeT);
	assert.equal(figures.label, 'Step 1 waiting for first token 2.2s', 'the trigger and the panel share one string');
	assert.equal(figures.step.pending, 'awaiting');
	assert.equal(figures.rows.length, 4, 'the Step contributes four figures; the Turn is the line beneath them');
	assert.equal(figures.rows[0].value, 'waiting for first token 2.2s');
	assert.equal(figures.rows[1].value, 'not recorded');
	assert.equal(figures.rows[2].value, 'not recorded');
	assert.equal(figures.rows[3].value, 'not recorded');
	assert.equal(figures.turnLine, 'Turn 12 · 1 step · first-token wait 2.2s', 'the Turn bill carries the same live wait');
});

check('the panel reports the settled Step with grouped tokens', () => {
	const summary = summarise(foldEntries([
		durable(ev('turn/start', 1000, { turn: 12 })),
		durable(ev('step/start', 1100, { turn: 12, step: 1 })),
		delta(1600, 12, 1, 'He'),
		settlement(2600, 12, 1, [], { outputTokens: 1234 }),
		durable(ev('turn/end', 2700, { turn: 12, reason: 'success' })),
	]));
	const figures = displayFigures(summary, 9000, fakeT);
	assert.equal(figures.label, 'Step 1 0.5s · 1234 tok/s');
	assert.equal(figures.live, null);
	assert.deepEqual(figures.rows.map((row) => row.value), ['0.5s', '1234 tok/s', '1,234', '1s']);
	assert.equal(figures.turnLine, 'Turn 12 · 1 step · first-token wait 0.5s');
});

check('the panel names the generating wait before usage arrives', () => {
	const summary = summarise(foldEntries([
		durable(ev('turn/start', 1000, { turn: 3 })),
		durable(ev('step/start', 1100, { turn: 3, step: 1 })),
		delta(1600, 3, 1, 'He'),
	]));
	const figures = displayFigures(summary, 4000, fakeT);
	assert.equal(figures.label, 'Step 1 0.5s · generating 2.4s');
	assert.equal(figures.rows[0].value, '0.5s');
	assert.equal(figures.rows[1].value, 'generating 2.4s');
	assert.equal(figures.rows[2].value, 'not recorded', 'tokens arrive with usage, not with the first delta');
});

check('the Turn bill is its own line, not a fifth figure', () => {
	const summary = summarise(foldEntries([
		durable(ev('turn/start', 1000, { turn: 3 })),
		durable(ev('step/start', 1100, { turn: 3, step: 1 })),
		delta(1600, 3, 1, 'He'),
		settlement(2600, 3, 1, [], { outputTokens: 40 }),
		durable(ev('turn/end', 2700, { turn: 3, reason: 'success' })),
	]));
	const figures = displayFigures(summary, 4000, fakeT);
	assert.equal(summary.waitSteps, 1);
	assert.equal(figures.rows.length, 4, 'the Step figures stay four; the Turn bill moved to its own line');
	assert.equal(figures.turnLine, 'Turn 3 · 1 step · first-token wait 0.5s');
});

check('a multi-Step Turn reports the newest Step, not the first', () => {
	const summary = summarise(foldEntries([
		durable(ev('turn/start', 1000, { turn: 4 })),
		// Step 1 asks for a Tool call: its first token lands after 0.6s.
		durable(ev('step/start', 1100, { turn: 4, step: 1 })),
		delta(1700, 4, 1, 'read_file('),
		settlement(1800, 4, 1, [], { outputTokens: 12 }),
		// Step 2 answers only after the Tool ran: it waits another 2.1s.
		durable(ev('step/start', 5000, { turn: 4, step: 2 })),
		delta(7100, 4, 2, 'Here'),
		settlement(7600, 4, 2, [], { outputTokens: 40 }),
		durable(ev('turn/end', 7700, { turn: 4, reason: 'success' })),
	]));
	assert.equal(summary.ttftMs, 600, "TTFT stays the first Step's own wait");
	assert.equal(summary.waitedMs, 2700, "every Step's wait is summed");
	assert.equal(summary.waitSteps, 2);
	const figures = displayFigures(summary, 9000, fakeT);
	assert.equal(figures.step.step, 2, 'the pill describes the newest Step, not the first');
	assert.equal(figures.step.ttftMs, 2100, "the newest Step's own latency");
	assert.equal(figures.rows[0].value, '2.1s', 'not the first Step 0.6s');
	assert.equal(figures.rows[3].value, '0.5s', "the newest Step's own decode window");
	assert.equal(figures.turnLine, 'Turn 4 · 2 steps · first-token wait 2.7s', 'the Turn line keeps the sum');
});

check('the panel keeps the last settled Step while the next one waits', () => {
	const summary = summarise(foldEntries([
		durable(ev('turn/start', 1000, { turn: 6 })),
		durable(ev('step/start', 1100, { turn: 6, step: 1 })),
		delta(1600, 6, 1, 'search('),
		// This attempt reported no usage, so this Step has no token figure.
		settlement(1700, 6, 1, [], undefined),
		// Step 2 has not produced a token yet.
		durable(ev('step/start', 4000, { turn: 6, step: 2 })),
	]));
	assert.equal(summary.pending, 'generating');
	assert.equal(summary.step.step, 1, 'the Step in flight has no figures yet, so the settled one is shown');
	assert.equal(summary.step.pending, null, 'a settled Step is not live');
	assert.equal(summary.waitingStepStart, 4000);
	assert.equal(summary.waitedMs, 500);
	// 5500ms: this Step has been waiting 1.5s; the Turn bill carries the 0.5s the
	// earlier Step already paid.
	const figures = displayFigures(summary, 5500, fakeT);
	assert.equal(figures.label, 'Step 1 0.5s');
	assert.equal(figures.rows[2].value, 'not recorded', 'this attempt reported no usage');
	assert.equal(figures.turnLine, 'Turn 6 · 2 steps · first-token wait 2s');
	assert.equal(figures.ticking, true, 'the Turn bill is still counting the Step that waits');
	// One second later both live figures keep counting, the way the shipped rows do.
	const later = displayFigures(summary, 6500, fakeT);
	assert.equal(later.label, 'Step 1 0.5s', 'the described Step does not change while Step 2 waits');
	assert.equal(later.turnLine, 'Turn 6 · 2 steps · first-token wait 3s');
});

check('a Step still in flight never displaces the last settled one', () => {
	const summary = summarise(foldEntries([
		durable(ev('turn/start', 1000, { turn: 9 })),
		durable(ev('step/start', 1100, { turn: 9, step: 1 })),
		delta(1600, 9, 1, 'a'),
		settlement(2600, 9, 1, [], { outputTokens: 100 }),
		durable(ev('step/start', 3000, { turn: 9, step: 2 })),
		delta(3500, 9, 2, 'b'),
		settlement(4500, 9, 2, [], { outputTokens: 400 }),
		// Step 3 has just started: no first token, no usage, nothing to report.
		durable(ev('step/start', 5000, { turn: 9, step: 3 })),
	]));
	assert.equal(summary.steps, 3);
	const figures = displayFigures(summary, 5500, fakeT);
	assert.equal(figures.step.step, 2, 'the pill reports the last settled Step');
	assert.equal(figures.label, 'Step 2 0.5s · 400 tok/s');
	assert.deepEqual(figures.rows.map((row) => row.value), ['0.5s', '400 tok/s', '400', '1s']);
	assert.equal(figures.ticking, true, 'the Turn bill still counts the Step that waits');
	assert.equal(figures.turnLine, 'Turn 9 · 3 steps · first-token wait 1.5s');
});

check('the read cache reuses one summary per window and follows appends', () => {
	const base = [
		durable(ev('turn/start', 1000, { turn: 7 })),
		durable(ev('step/start', 1100, { turn: 7, step: 1 })),
	];
	const appended = [delta(1600, 7, 1, 'He')];
	let window = { entries: base, hasMore: false, revision: 1, change: { kind: 'replace', entries: base } };
	const liveSource = { getSnapshot: () => window, subscribe: () => () => {} };
	const first = readSummary(liveSource);
	assert.equal(readSummary(liveSource), first, 'the same window object must return the same summary identity');
	assert.equal(first.pending, 'awaiting');
	window = { entries: base.concat(appended), hasMore: false, revision: 2, change: { kind: 'append', entries: appended } };
	const second = readSummary(liveSource);
	assert.notEqual(second, first);
	assert.equal(second.ttftMs, 500);
	assert.deepEqual(second, summarise(foldEntries(window.entries)));

	// A settle frame replaces the attempt's transient rows with its durable
	// settlement, so the fold must restart rather than continue at the tail.
	const stream = [{ type: 'text-chunks', time0: 1600, index: 0, dt: [0], texts: ['He'] }];
	const settled = base.concat([settlement(3000, 7, 1, stream, { outputTokens: 40 })]);
	window = { entries: settled, hasMore: false, revision: 3, change: { kind: 'settle-assistant', attemptId: 'attempt-1' } };
	const third = readSummary(liveSource);
	assert.equal(third.ttftMs, 500, 'the settled stream reproduces the live first token');
	assert.equal(third.decodeTokens, 40);
	assert.deepEqual(third, summarise(foldEntries(settled)));
});

check('a settle and an append in one batch refold instead of skipping the settlement', () => {
	const base = [
		durable(ev('turn/start', 1000, { turn: 7 })),
		durable(ev('step/start', 1100, { turn: 7, step: 1 })),
		delta(1400, 7, 1, 'He'),
	];
	let window = { entries: base, hasMore: false, revision: 1, change: { kind: 'replace', entries: base } };
	const source = { getSnapshot: () => window, subscribe: () => () => {} };
	assert.equal(readSummary(source).pending, 'generating');

	// One publish batch: the attempt settles (its transient row is retired and its
	// durable row inserted, a net-zero length change) and the Turn then ends. The
	// snapshot's `change` names only the append, so a length comparison alone would
	// resume the fold past the settlement and lose its tokens and decode window.
	const stream = [{ type: 'text-chunks', time0: 1600, index: 0, dt: [0], texts: ['He'] }];
	const settled = [
		base[0],
		base[1],
		settlement(2700, 7, 1, stream, { outputTokens: 40 }),
		durable(ev('turn/end', 2800, { turn: 7, reason: 'success' })),
	];
	window = { entries: settled, hasMore: false, revision: 3, change: { kind: 'append', entries: [settled[3]] } };
	const summary = readSummary(source);
	assert.deepEqual(summary, summarise(foldEntries(settled)), 'the whole window must be folded');
	assert.equal(summary.ttftMs, 500, 'the durable stream carries the Step latency');
	assert.equal(summary.decodeTokens, 40, 'the settled usage is not skipped');
	assert.equal(summary.tokenSteps, 1);
	assert.equal(summary.tps, 40 / 1.1);
});

check('the tail fast path reads only the published delta', () => {
	const base = [
		durable(ev('turn/start', 1000, { turn: 7 })),
		durable(ev('step/start', 1100, { turn: 7, step: 1 })),
	];
	const appended = [delta(1600, 7, 1, 'He')];
	let materialized = 0;
	let window = {
		get entries() { materialized += 1; return base; },
		hasMore: false,
		revision: 1,
		change: { kind: 'replace', entries: base },
	};
	const source = { getSnapshot: () => window, subscribe: () => () => {} };
	readSummary(source);
	assert.equal(materialized, 1, 'the first read materializes the window once');
	window = {
		get entries() { materialized += 1; return base.concat(appended); },
		hasMore: false,
		revision: 2,
		change: { kind: 'append', entries: appended },
	};
	const summary = readSummary(source);
	assert.equal(materialized, 1, 'an append must not re-materialize the whole window');
	assert.equal(summary.ttftMs, 500);
	assert.equal(summary.pending, 'generating');
});

check('a Step without its step/start boundary counts as output, never as waiting', () => {
	// Only reachable when the loaded window begins between `step/start` and the
	// first token: the Step has no start, so no latency can be claimed — but its
	// tokens are real and the pill must not say "waiting for first token".
	const generating = summarise(foldEntries([delta(1000, 5, 2, 'streaming')]));
	assert.equal(generating.ttftMs, null);
	assert.equal(generating.pending, 'generating');
	assert.equal(generating.step.pending, 'generating', 'the Step is streaming, not waiting');
	const live = displayFigures(generating, 3000, fakeT);
	assert.equal(live.label, 'Step 2 generating 2s');
	assert.equal(live.rows[0].value, 'not recorded');
	assert.equal(live.rows[1].value, 'generating 2s');

	const settled = summarise(foldEntries([
		delta(1000, 5, 2, 'streaming'),
		usageChunk(2000, 5, 2, 50),
	]));
	assert.equal(settled.pending, null);
	assert.equal(settled.decodeTokens, 50);
	assert.equal(settled.tps, 50);
	assert.equal(settled.step.pending, null, 'the usage chunk closed this Step decode window');
	const figures = displayFigures(settled, 3000, fakeT);
	assert.equal(figures.label, 'Step 2 50 tok/s');
	assert.equal(figures.rows[0].value, 'not recorded');
	assert.equal(figures.rows[1].value, '50 tok/s');
});

check('a finished Turn with output but no Step boundary is reported, not hidden', () => {
	const settled = [
		durable(ev('assistant/message', 2000, {
			turn: 5,
			step: 2,
			message: { id: 'm', content: [] },
			usage: { outputTokens: 50 },
			stream: [{ type: 'chunk', time: 1500, chunk: { type: 'text-delta', index: 0, text: 'x' } }],
		})),
		durable(ev('turn/end', 2100, { turn: 5, reason: 'success' })),
	];
	const summary = summarise(foldEntries(settled));
	assert.notEqual(summary, null, 'the Turn produced output, so it is not nothing');
	assert.equal(summary.closed, true);
	assert.equal(summary.ttftMs, null);
	assert.equal(summary.decodeTokens, 50);
});

check('a re-delivered settlement cannot overwrite the Step figure', () => {
	// The shipped projection closes its open Step on the first `assistant/message`
	// ("a defensive duplicate cannot accrue twice"). The fold has to agree: were the
	// duplicate applied, its later count would stretch decodeMs and understate the
	// speed while the first token stayed put.
	const stream = (time) => [{ type: 'chunk', time, chunk: { type: 'text-delta', index: 0, text: 'x' } }];
	const summary = summarise(foldEntries([
		durable(ev('step/start', 1000, { turn: 6, step: 1 })),
		settlement(2000, 6, 1, stream(1500), { outputTokens: 50 }),
		settlement(4000, 6, 1, stream(3500), { outputTokens: 900 }),
	]));
	assert.equal(summary.ttftMs, 500, 'the first settlement owns the latency');
	assert.equal(summary.decodeTokens, 50, 'the duplicate must not accrue twice');
	assert.equal(summary.decodeMs, 500, 'and must not stretch the decode window');
	assert.equal(summary.tps, 100, 'so the speed keeps the first settlement figure');
});

check('a settlement still replaces the figure a usage chunk streamed earlier', () => {
	// The guard above is a boundary flag, not `outputTokens === null`: the durable
	// message is authoritative and must overwrite the in-flight chunk.
	const summary = summarise(foldEntries([
		durable(ev('step/start', 1000, { turn: 8, step: 1 })),
		delta(1200, 8, 1, 'streaming'),
		usageChunk(1500, 8, 1, 10),
		settlement(2000, 8, 1, [{ type: 'chunk', time: 1200, chunk: { type: 'text-delta', index: 0, text: 'x' } }], { outputTokens: 50 }),
	]));
	assert.equal(summary.decodeTokens, 50, 'the durable settlement wins over the streamed chunk');
	assert.equal(summary.decodeMs, 800, 'and re-times the decode window from its own settlement');
});

check('a Turn with output but no figure labels itself without a stray separator', () => {
	const summary = summarise(foldEntries([
		delta(1000, 7, 1, 'streaming'),
		durable(ev('turn/end', 2000, { turn: 7, reason: 'success' })),
	]));
	assert.notEqual(summary, null, 'the Turn produced output, so it is not nothing');
	assert.equal(summary.pending, null);
	assert.equal(summary.ttftMs, null, 'no step/start, so no latency can be claimed');
	assert.equal(summary.tps, null);
	const figures = displayFigures(summary, 3000, fakeT);
	assert.equal(figures.step.pending, null, 'an ended Turn is not waiting for anything');
	assert.equal(figures.label, 'Step 1', 'the trigger must not read as a truncated "Step "');
});

if (process.exitCode === 1) {
	console.error(`\n${checks.length} check(s) passed before the failures above.`);
} else {
	console.log(`${checks.length} checks passed`);
}
