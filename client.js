/**
 * Local kit: two independent browser features in one client artifact.
 *
 * The bundle merges the two hand-written local plugins that used to ship
 * separately, keeping each feature's code, tests, and behaviour unchanged:
 *
 * 1. **Per-Step live statistics** (formerly `dsh-live-turn-stats`) — one
 *    `conversation.composer.dock` pill (id `live-turn-stats`, order 1.5, after
 *    the shipped `activity` and `usage` entries) with one Step's
 *    time-to-first-token, output speed, tokens, and decode time, plus the shipped
 *    stat dialog's own panel on click. A Step rather than the whole Turn answers
 *    "how fast is this answer coming": one Turn can run a hundred Steps, and
 *    their sum is an average of history. Which Step: the last one that already
 *    settled, because a Step in flight has no token count or decode window yet.
 * 2. **Per-workspace default models** (formerly
 *    `dsh-workspace-default-model`) — one `settings.section` page (id
 *    `local-kit`, the Host row name) that edits this bundle's own Config
 *    namespace (`local-kit`) and the deployment's `agent-default-model` row.
 *
 * Both halves only `require('react')` (`react-dom` for the panel portal);
 * every other value comes from a Cordis service (`slots`, `sessions`,
 * `locale`, `configForms`, `remote`) resolved at runtime, so a renamed or
 * absent Harness package degrades one feature instead of breaking the client
 * module table.
 *
 * Each feature keeps its own scope, so the two sets of constants, locale
 * dictionaries, helpers, and element factories cannot collide. The merged
 * `apply` mounts them in order — the composer pill first and the Settings
 * section last, the order the offline probes observe — and reports a failing
 * half without taking the other down.
 */

window.__ModuleLoader__.load({
	id: 'dsh-local-kit',
	factory(require) {

		// -------------------------------------------------------------------------
		// Feature one: newest-Turn live statistics (was dsh-live-turn-stats)
		// -------------------------------------------------------------------------
		/**
		 * Latest-Step live statistics pill.
		 *
		 * The shipped composer statistics report whole-session averages: their TTFT is
		 * `ttftMs / ttftSteps` over every Step in the log, and their TPS divides every
		 * token ever reported by every decode window ever recorded. That answers "how
		 * is this session doing", not "how fast is this answer coming".
		 *
		 * Since dsh 0.2.1 those shipped figures are two `conversation.composer.dock`
		 * entries rather than one: `activity` (order 0 — Turn and Step counts with the
		 * session's output speed, TTFT, LLM time, and Tool time) and `usage` (order 1 —
		 * whole-log token total and cache hit). Earlier releases registered a single
		 * `stats` entry that rendered both readings inside itself.
		 *
		 * This pill answers the second question from data the browser already has. It
		 * subscribes to the current Session's contiguous event window
		 * (`ctx.sessions.binding(sessionId).eventSource`) and folds the **newest Turn**
		 * only, describing **the last Step of it that already settled**:
		 *
		 * - TTFT is that Step's own latency — from its `step/start` to the first
		 *   non-empty text, reasoning, or Tool-call delta.
		 * - Output speed divides the Step's reported output tokens by its recorded
		 *   decode wall time (`firstTokenTime` → settlement), exactly as the shipped
		 *   dialog defines TPS, but scoped to the Step.
		 * - A Step in flight is deliberately skipped: a Turn runs one Step per Tool
		 *   call, so the newest Step is usually one that just started, and describing
		 *   it printed "waiting for the first token 0s" beside three empty rows. The
		 *   live figures live on the Turn's own last line instead — its first-token
		 *   bill keeps counting while a Step waits — and the first Step of a Turn is
		 *   described live because nothing has settled yet.
		 *
		 * These figures come from recorded event times, never from an invented span. The
		 * live chunks of an in-flight requirement live in the window as
		 * `assistant/live-chunk` transient rows, and the durable settlement embeds the
		 * attempt's compact timed stream (`assistant/message.stream`), which is what
		 * keeps TTFT correct after a reload — when the transient rows are gone.
		 *
		 * The pill is a button: clicking it opens the shipped stat dialog's own
		 * presentation — a fixed, viewport-clamped panel anchored above the trigger,
		 * dismissed by an outside press or Escape — carrying the same `dl` rows the
		 * session-average dialog uses, with this Step's four figures on top and the
		 * Turn's context line beneath them.
		 *
		 * The bundle imports nothing but `react` and `react-dom` (both platform seed
		 * words): every other value comes from a Cordis service (`slots`, `sessions`,
		 * `locale`) resolved at runtime, so a renamed or absent Harness package degrades
		 * this pill instead of breaking the client module table.
		 */
		const turnStats = (() => {
			const React = require('react');
			const ReactDOM = require('react-dom');
			const h = React.createElement;

			/** Client locale namespace owned by this bundle. */
			const NS = 'live-turn-stats';

			/** Readable keys double as the English fallback text. */
			const EN = {
				'Step': 'Step',
				'Step {step}': 'Step {step}',
				'Step stats': 'Step stats',
				'waiting for first token': 'waiting for first token',
				'generating': 'generating',
				'{seconds}s': '{seconds}s',
				'{minutes}m{seconds}s': '{minutes}m{seconds}s',
				'{tps} tok/s': '{tps} tok/s',
				'{count} step': '{count} step',
				'{count} steps': '{count} steps',
				'First token (TTFT)': 'First token (TTFT)',
				'Output speed (TPS)': 'Output speed (TPS)',
				'Output tokens': 'Output tokens',
				'Decode time': 'Decode time',
				'not recorded': 'not recorded',
				'Turn {turn} · {steps} · first-token wait {wait}': 'Turn {turn} · {steps} · first-token wait {wait}',
				'One step at a time — the neighbouring pill averages the whole session.': 'One step at a time — the neighbouring pill averages the whole session.',
				'This pill needs the Session event window (ctx.sessions), which this client does not provide.': 'This pill needs the Session event window (ctx.sessions), which this client does not provide.',
			};

			const ZH = {
				'Step': '当前步',
				'Step {step}': '第 {step} 步',
				'Step stats': '步骤统计',
				'waiting for first token': '等待首字',
				'generating': '生成中',
				'{seconds}s': '{seconds}秒',
				'{minutes}m{seconds}s': '{minutes}分{seconds}秒',
				'{tps} tok/s': '{tps} tok/s',
				'{count} step': '{count} 步',
				'{count} steps': '{count} 步',
				'First token (TTFT)': '首 token 延迟（TTFT）',
				'Output speed (TPS)': '输出速度（TPS）',
				'Output tokens': '输出 token',
				'Decode time': '解码用时',
				'not recorded': '未记录',
				'Turn {turn} · {steps} · first-token wait {wait}': '第 {turn} 轮 · {steps} · 首字累计等待 {wait}',
				'One step at a time — the neighbouring pill averages the whole session.': '一次只看一步，旁边的「会话统计」是整个会话的平均值。',
				'This pill needs the Session event window (ctx.sessions), which this client does not provide.': '这个胶囊需要会话事件窗口（ctx.sessions），当前客户端没有提供。',
			};

			/** Distance between the trigger and its panel. */
			const PANEL_GAP = 8;
			/** Smallest distance the panel keeps from the viewport edges. */
			const PANEL_MARGIN = 12;

			/**
			 * Unplaced panel: laid out but invisible, so the first pass can measure its
			 * real size before it is placed (the shipped dialog's measure pass).
			 */
			const MEASURE_STYLE = { visibility: 'hidden', left: 0, top: 0 };

			/**
			 * Trigger geometry: the shipped stats pill's row metrics, so the two sit on
			 * one line, plus the shipped trigger's hover/expanded treatment.
			 * @param active - hovered, focused, or expanded.
			 * @param live - whether a figure is still being counted up.
			 * @returns the trigger's inline style.
			 */
			function triggerStyle(active, live) {
				return {
					boxSizing: 'border-box',
					minWidth: 0,
					maxWidth: '100%',
					color: active || live ? 'var(--dsw-alias-label-secondary)' : 'var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary))',
					background: active ? 'var(--dsw-alias-interactive-bg-hover, transparent)' : 'transparent',
					font: 'inherit',
					fontSize: 'calc(var(--dsh-content-font-size-secondary, 13px) - 1px)',
					lineHeight: 'calc(20px + var(--dsh-content-font-delta-secondary, 0px))',
					fontVariantNumeric: 'tabular-nums',
					whiteSpace: 'nowrap',
					border: 'none',
					borderRadius: 'var(--dsw-radius-sm, 8px)',
					cursor: 'pointer',
					display: 'inline-flex',
					alignItems: 'center',
					gap: 6,
					padding: '1px 8px',
				};
			}

			/** Panel chrome: the shipped stat dialog's surface, spacing, and type scale. */
			const PANEL_STYLE = {
				position: 'fixed',
				zIndex: 1100,
				boxSizing: 'border-box',
				width: 'max-content',
				minWidth: 'min(300px, 100vw - 24px)',
				maxWidth: 'min(440px, 100vw - 24px)',
				borderRadius: 'var(--dsw-radius-lg, 12px)',
				background: 'var(--dsw-specific-menu, var(--dsw-alias-bg-overlay))',
				backdropFilter: 'var(--dsw-menu-backdrop-filter, none)',
				boxShadow: 'var(--dsw-elevation-prominent, 0 8px 28px rgba(0, 0, 0, .18))',
				color: 'var(--dsw-alias-label-secondary)',
				cursor: 'default',
				border: 'none',
				padding: 16,
				fontSize: 12,
				lineHeight: '18px',
			};
			/** Title row: primary text on the left, the Turn number on the right. */
			const PANEL_TITLE_STYLE = {
				color: 'var(--dsw-alias-label-primary)',
				display: 'flex',
				justifyContent: 'space-between',
				gap: 16,
				marginBottom: 8,
				fontWeight: 500,
			};
			const PANEL_TITLE_LABEL_STYLE = { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 };
			const PANEL_TITLE_VALUE_STYLE = { fontVariantNumeric: 'tabular-nums' };
			/** Hairline between the title and the figures, as shipped. */
			const PANEL_RULE_STYLE = { borderTop: '0.5px solid var(--dsw-alias-border-l2)', marginBottom: 10 };
			const PANEL_DETAILS_STYLE = {
				display: 'grid',
				gridTemplateColumns: 'minmax(76px, auto) minmax(0, 1fr)',
				gap: '6px 16px',
				margin: 0,
				color: 'var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary))',
			};
			const PANEL_TERM_STYLE = { minWidth: 0, margin: 0 };
			const PANEL_VALUE_STYLE = {
				minWidth: 0,
				margin: 0,
				color: 'var(--dsw-alias-label-secondary)',
				fontVariantNumeric: 'tabular-nums',
				textAlign: 'right',
			};
			/** The Turn context line directly under the Step's figures. */
			const PANEL_TURN_STYLE = {
				marginTop: 10,
				color: 'var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary))',
				fontVariantNumeric: 'tabular-nums',
			};
			const PANEL_NOTE_STYLE = { marginTop: 4, color: 'var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary))' };

			/** Label geometry: the trigger clips a long figure instead of widening the row. */
			const LABEL_STYLE = { textOverflow: 'ellipsis', minWidth: 0, overflow: 'hidden' };

			/** The trigger's and the panel title's glyph, inheriting the text color. */
			function ClockIcon() {
				return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true, style: { flex: 'none' } },
					h('circle', { cx: 8, cy: 8, r: 5.75, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 }),
					h('path', { d: 'M8 4.75V8.4l2.5 1.6', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }));
			}

			//#region The newest Turn's live figures
			/**
			 * Whether one stream chunk carries the model's first output token —
			 * the port of `isTokenDelta` from `@deepseek-ai/dsh-llm`, so the fold
			 * agrees with the Host projection and the Trajectory view about where
			 * latency ends and decoding starts.
			 * @param chunk - any stream chunk.
			 * @returns whether the chunk carries output.
			 */
			function isTokenDelta(chunk) {
				if (chunk === null || typeof chunk !== 'object') return false;
				if (chunk.type === 'text-delta' || chunk.type === 'reasoning-delta') return chunk.text !== '';
				if (chunk.type === 'tool-call-delta') return chunk.argumentsDelta !== '' || chunk.name !== undefined;
				return false;
			}

			/**
			 * First member time one packed delta run accepts: members of a packed run
			 * carry only their offset from `time0`, so the exact instant of a delta is
			 * reconstructed by summing the deltas before it.
			 * @param run - one packed `*-chunks` record.
			 * @param predicate - member acceptance test.
			 * @returns the accepted member's time, or undefined when none qualifies.
			 */
			function firstRunMemberTime(run, predicate) {
				const fragments = run.type === 'tool-call-chunks' ? run.args : run.texts;
				if (!Array.isArray(fragments) || !Array.isArray(run.dt)) return undefined;
				let time = run.time0;
				for (let index = 0; index < fragments.length; index += 1) {
					if (index > 0) time += run.dt[index - 1];
					if (predicate(fragments[index])) return time;
				}
				return undefined;
			}

			/**
			 * First token time of one compact durable stream — the port of
			 * `assistantStreamFirstTokenTime`, reached here so a reloaded Session
			 * keeps exact TTFT without its transient live chunks.
			 * @param stream - `assistant/message` / `assistant/attempt` stream records.
			 * @returns the first token's time, or undefined when the stream carries none.
			 */
			function firstTokenTimeInStream(stream) {
				if (!Array.isArray(stream)) return undefined;
				for (const record of stream) {
					if (record === null || typeof record !== 'object') continue;
					if (record.type === 'chunk') {
						if (isTokenDelta(record.chunk)) return record.time;
						continue;
					}
					if (record.type !== 'text-chunks' && record.type !== 'reasoning-chunks' && record.type !== 'tool-call-chunks') continue;
					if (record.type === 'tool-call-chunks' && record.name !== undefined) return record.time0;
					const time = firstRunMemberTime(record, (fragment) => fragment !== '');
					if (time !== undefined) return time;
				}
				return undefined;
			}

			/**
			 * Provider-reported output tokens, ignored when malformed — the same guard
			 * the shipped dialog applies to a settled node's usage.
			 * @param usage - provider usage value from a message or a usage chunk.
			 * @returns the token count, or null when it is not a usable number.
			 */
			function outputTokensOf(usage) {
				if (usage === null || typeof usage !== 'object') return null;
				const value = usage.outputTokens;
				return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
			}

			/** One Step's timing facts inside the folded Turn. */
			function createStep(step) {
				return {
					step,
					startTime: null,
					firstTokenTime: null,
					decodeEndTime: null,
					outputTokens: null,
					settled: false,
				};
			}

			/** Empty accumulator: only the newest Turn is ever described. */
			function createFold() {
				return { turn: null };
			}

			/**
			 * Open, adopt, or reject the Turn an event belongs to. The window is a
			 * contiguous slice of one log, so a Turn number only ever moves forward;
			 * an event for an older Turn is stale window content and is dropped.
			 * @param fold - running accumulator.
			 * @param turn - Turn number from the event payload.
			 * @param time - event time used as the Turn's fallback start.
			 * @returns the Turn when the event belongs to the newest one, else null.
			 */
			function openTurn(fold, turn, time) {
				if (typeof turn !== 'number') return null;
				if (fold.turn !== null && turn === fold.turn.turn) {
					if (fold.turn.startedAt === null) fold.turn.startedAt = time;
					return fold.turn;
				}
				if (fold.turn !== null && turn < fold.turn.turn) return null;
				fold.turn = { turn, closed: false, startedAt: time, steps: [] };
				return fold.turn;
			}

			/**
			 * Resolve one Step of the Turn, creating it when the window reached it
			 * without its `step/start` boundary.
			 * @param turn - owning Turn.
			 * @param step - Step number from the event payload.
			 * @returns the Step, or null when the payload carries no Step number.
			 */
			function stepOf(turn, step) {
				if (typeof step !== 'number') return null;
				const last = turn.steps[turn.steps.length - 1];
				if (last !== undefined && last.step === step) return last;
				for (const candidate of turn.steps) if (candidate.step === step) return candidate;
				const created = createStep(step);
				turn.steps.push(created);
				return created;
			}

			/**
			 * Apply one window entry to the accumulator. Unrelated event types return
			 * without touching the Turn, so the fold stays cheap on a busy stream.
			 * @param fold - running accumulator.
			 * @param event - durable Session event or transient live chunk.
			 */
			function applyEvent(fold, event) {
				const type = event.type;
				if (type !== 'turn/start' && type !== 'turn/end' && type !== 'step/start' && type !== 'assistant/live-chunk' && type !== 'assistant/message' && type !== 'assistant/attempt') return;
				const data = event.data;
				if (data === null || typeof data !== 'object') return;
				const time = typeof event.time === 'number' ? event.time : null;
				if (type === 'turn/start') {
					openTurn(fold, data.turn, time);
					return;
				}
				if (type === 'turn/end') {
					const turn = fold.turn !== null && fold.turn.turn === data.turn ? fold.turn : null;
					if (turn !== null) turn.closed = true;
					return;
				}
				const turn = openTurn(fold, data.turn, time);
				if (turn === null) return;
				const step = stepOf(turn, data.step);
				if (step === null) return;
				if (type === 'step/start') {
					if (step.startTime === null) step.startTime = time;
					return;
				}
				if (type === 'assistant/live-chunk') {
					const chunk = data.chunk;
					if (isTokenDelta(chunk) && step.firstTokenTime === null) step.firstTokenTime = time;
					if (chunk !== null && typeof chunk === 'object' && chunk.type === 'usage') {
						const tokens = outputTokensOf(chunk.usage);
						if (tokens !== null) {
							step.outputTokens = tokens;
							step.decodeEndTime = time;
						}
					}
					return;
				}
				// assistant/message and assistant/attempt both embed the attempt's timed
				// stream; the message additionally settles the Step and carries usage.
				if (step.firstTokenTime === null) {
					const first = firstTokenTimeInStream(data.stream);
					if (first !== undefined) step.firstTokenTime = first;
				}
				if (type !== 'assistant/message') return;
				// One assembled message per Step: the first one closes the boundary, so a
				// defensively re-delivered settlement is ignored rather than accrued twice
				// (the shipped projection closes its own open Step the same way). The guard
				// is a flag and not `outputTokens === null`, because a `usage` chunk that
				// streamed in earlier must still be replaced by this authoritative figure.
				if (step.settled) return;
				step.settled = true;
				const tokens = outputTokensOf(data.usage);
				if (tokens !== null) {
					step.outputTokens = tokens;
					step.decodeEndTime = time;
				}
			}

			/**
			 * Fold window entries into the accumulator, continuing from the entry the
			 * previous pass stopped at.
			 * @param fold - accumulator to extend.
			 * @param entries - the window's complete ordered entry list.
			 * @param from - first entry index to read.
			 * @returns the same accumulator.
			 */
			function foldInto(fold, entries, from) {
				for (let index = from; index < entries.length; index += 1) {
					const entry = entries[index];
					if (entry === null || typeof entry !== 'object') continue;
					const event = entry.event;
					if (event === null || typeof event !== 'object') continue;
					applyEvent(fold, event);
				}
				return fold;
			}

			/**
			 * Fold a complete entry list from scratch.
			 * @param entries - the window's complete ordered entry list.
			 * @returns a fresh accumulator.
			 */
			function foldEntries(entries) {
				return foldInto(createFold(), Array.isArray(entries) ? entries : [], 0);
			}

			/**
			 * Fold one append batch into the accumulator. A consecutive-revision append
			 * carries exactly the entries that arrived, so the window's own entry array
			 * never has to be materialized — the whole point of the tail fast path.
			 * @param fold - accumulator to extend.
			 * @param entries - the published append delta.
			 * @returns the same accumulator.
			 */
			function foldAppended(fold, entries) {
				for (const entry of entries) {
					if (entry === null || typeof entry !== 'object') continue;
					const event = entry.event;
					if (event === null || typeof event !== 'object') continue;
					applyEvent(fold, event);
				}
				return fold;
			}

			/**
			 * Describe one Step on its own — the figures the pill reports.
			 *
			 * A long Turn is a sequence of Steps (a Tool call and the answer that
			 * follows it are two of them), so the Turn's sums describe history rather
			 * than the request streaming right now. Everything here is per Step: its
			 * own latency, its own decode window, its own token count.
			 * @param step - the newest Step of the Turn.
			 * @param closed - whether the owning Turn already ended.
			 * @returns the Step's figures, or nulls where the window cannot prove one.
			 */
			function describeStep(step, closed) {
				const firstTokenAt = step.firstTokenTime;
				const ttftMs = step.startTime !== null && firstTokenAt !== null
					? Math.max(0, firstTokenAt - step.startTime)
					: null;
				const decodeMs = firstTokenAt !== null && step.decodeEndTime !== null
					? Math.max(0, step.decodeEndTime - firstTokenAt)
					: null;
				const tokens = step.outputTokens;
				return {
					step: step.step,
					startTime: step.startTime,
					firstTokenAt,
					ttftMs,
					decodeMs,
					tokens,
					tps: decodeMs !== null && decodeMs > 0 && tokens !== null ? tokens / (decodeMs / 1000) : null,
					// `awaiting` until this Step's first token lands, `generating` while
					// it streams, null once its decode window closed or the Turn ended. A
					// finished Turn is never live, even when its last Step never reported
					// a settlement: the pill must not count up a wait nobody is paying.
					pending: closed
						? null
						: firstTokenAt === null
							? (step.startTime === null ? null : 'awaiting')
							: (step.settled || step.decodeEndTime !== null ? null : 'generating'),
					awaitingSince: firstTokenAt === null ? step.startTime : null,
				};
			}

			/**
			 * The newest Step whose settlement already arrived.
			 *
			 * A Step's token count and decode window only exist once the provider's
			 * usage report landed — until then every figure the panel would show is
			 * empty. A Turn runs one Step per Tool call, so the newest Step is usually
			 * one that just started; describing that one is what printed "waiting for
			 * the first token 0s" beside three "not recorded" rows.
			 *
			 * A complete settlement is preferred over a newer partial one: an attempt
			 * that settled without usage still has its latency, but a Step that
			 * reported tokens is the better thing to show.
			 * @param steps - every Step the window has seen in this Turn.
			 * @returns the Step to describe, or null before any Step settled.
			 */
			function settledStep(steps) {
				let partial = null;
				for (let index = steps.length - 1; index >= 0; index -= 1) {
					const candidate = steps[index];
					if (!candidate.settled) continue;
					if (candidate.outputTokens !== null && candidate.decodeEndTime !== null) return candidate;
					if (partial === null) partial = candidate;
				}
				return partial;
			}

			/**
			 * Describe the newest Turn, or nothing when it produced no output at all
			 * and can no longer gain any.
			 *
			 * `pending` names the live state the pill counts up: `awaiting` until the
			 * Turn's first token lands, `generating` while the answer streams before
			 * any attempt reported usage, and null once a real figure can be shown.
			 * A Step whose `step/start` is outside the window never yields a latency,
			 * but its tokens still count — the pill must not call that "waiting for the
			 * first token" while it is visibly streaming.
			 *
			 * `step` carries the settled Step's own figures — what the pill reports —
			 * while the Turn-level fields below it describe the whole Turn, which is
			 * the one context line the panel keeps.
			 *
			 * `waitedMs` answers a different question from a single Step's TTFT: it
			 * sums every Step's own first-token wait, so a retry or a Step that
			 * follows a Tool call adds to it instead of being hidden behind the first
			 * Step's figure. `waitSteps` says how many Steps contributed, which is
			 * what the renderer uses to decide whether the cumulative row is worth a
			 * line at all.
			 * @param fold - folded accumulator.
			 * @returns display-ready newest-Turn figures, or null.
			 */
			function summarise(fold) {
				const turn = fold.turn;
				if (turn === null) return null;
				let ttftMs = null;
				let firstTokenAt = null;
				let decodeMs = 0;
				let decodeTokens = 0;
				let tokenSteps = 0;
				// Waiting for the first token is paid once per Step, not once per
				// Turn: a retried attempt and a Tool-call Step each cost their own
				// wait before any text appears. `waitedMs` sums those waits, which is
				// the time this Turn actually kept the reader waiting — equal to
				// `ttftMs` only when one Step produced the whole answer.
				let waitedMs = 0;
				let waitSteps = 0;
				for (const step of turn.steps) {
					// The first token's instant is tracked on its own: a Step whose
					// `step/start` fell outside the window still proves output started,
					// even though it can never yield a latency.
					if (step.firstTokenTime !== null && (firstTokenAt === null || step.firstTokenTime < firstTokenAt)) {
						firstTokenAt = step.firstTokenTime;
					}
					if (ttftMs === null && step.startTime !== null && step.firstTokenTime !== null) {
						ttftMs = Math.max(0, step.firstTokenTime - step.startTime);
					}
					if (step.startTime !== null && step.firstTokenTime !== null) {
						waitedMs += Math.max(0, step.firstTokenTime - step.startTime);
						waitSteps += 1;
					}
					if (step.firstTokenTime !== null && step.decodeEndTime !== null && step.outputTokens !== null) {
						decodeMs += Math.max(0, step.decodeEndTime - step.firstTokenTime);
						decodeTokens += step.outputTokens;
						tokenSteps += 1;
					}
				}
				// Only a Turn that produced no output at all has nothing to report; a
				// stale figure from an earlier Turn would be a lie about "本轮".
				if (firstTokenAt === null && turn.closed) return null;
				const newest = turn.steps.length === 0 ? null : turn.steps[turn.steps.length - 1];
				// The last Step that already answered, not the one running now: a Step
				// in flight reports neither its tokens nor its decode window. Before the
				// Turn's first Step settles that is the live Step itself (the Turn's own
				// wait, counted from the Turn start, when no Step started yet).
				const described = settledStep(turn.steps) ?? newest;
				const step = described === null
					? {
						step: null,
						startTime: null,
						firstTokenAt: null,
						ttftMs: null,
						decodeMs: null,
						tokens: null,
						tps: null,
						pending: turn.closed ? null : 'awaiting',
						awaitingSince: turn.startedAt,
					}
					: describeStep(described, turn.closed);
				// The Step waiting for its first token right now, when that Step has a
				// recorded start: its live wait adds to the completed ones instead of
				// re-counting a wait an earlier Step already paid. A Step with no start
				// in the window cannot be counted from, so it contributes nothing, and
				// a Turn that already ended is not waiting for anything either.
				const waitingStepStart = newest !== null && newest.startTime !== null
					&& newest.firstTokenTime === null && !turn.closed
					? newest.startTime
					: null;
				return {
					turn: turn.turn,
					closed: turn.closed,
					steps: turn.steps.length,
					step,
					ttftMs,
					// Every Step's own first-token wait, summed. The wait of a Step still
					// waiting is added by the renderer, because only it knows the current
					// instant.
					waitedMs,
					waitSteps,
					waitingStepStart,
					firstTokenAt,
					decodeMs,
					decodeTokens,
					tokenSteps,
					tps: decodeMs > 0 ? decodeTokens / (decodeMs / 1000) : null,
					awaitingSince: firstTokenAt !== null ? null : (newest !== null && newest.startTime !== null ? newest.startTime : turn.startedAt),
					pending: firstTokenAt === null ? 'awaiting' : tokenSteps === 0 && !turn.closed ? 'generating' : null,
				};
			}

			/** Per-source read cache; a window object is immutable per publication. */
			const summaries = new WeakMap();

			/**
			 * Read one Session's newest-Turn figures, reusing the folded accumulator
			 * when the window only grew at its tail (the streaming case) and refolding
			 * when history was prepended, an attempt settled, or the window was rebased.
			 *
			 * The tail fast path requires the window's revision to be exactly one ahead
			 * of the window last read. `change` describes only the newest mutation of a
			 * batch, so a length comparison cannot tell a pure append from a batch that
			 * also retired an attempt's live rows (`settleAssistant`, a net-zero length
			 * change) or re-installed a window of the same length; resuming the fold
			 * across such a batch would silently skip the rows it inserted.
			 * @param source - the Session's event source.
			 * @returns display-ready figures, or null.
			 */
			function readSummary(source) {
				const window = source.getSnapshot();
				const cached = summaries.get(source);
				if (cached !== undefined && cached.window === window) return cached.summary;
				const change = window !== null && typeof window === 'object' ? window.change : null;
				const appended = cached !== undefined
					&& change !== null && typeof change === 'object' && change.kind === 'append' && Array.isArray(change.entries)
					&& typeof window.revision === 'number' && cached.window.revision === window.revision - 1;
				let fold;
				if (appended) {
					fold = foldAppended(cached.fold, change.entries);
				} else {
					// Read the window's entries exactly once: the getter materializes the
					// whole window, so probing it twice would double that cost.
					const entries = window !== null && typeof window === 'object' ? window.entries : undefined;
					fold = foldEntries(Array.isArray(entries) ? entries : []);
				}
				const summary = summarise(fold);
				summaries.set(source, { window, fold, summary });
				return summary;
			}

			/**
			 * Compact duration: `45.2s` under a minute, `2m42s` from there on — the
			 * shipped dialog's own shape, in this namespace's own words.
			 * @param ms - duration in milliseconds.
			 * @param t - translate seat.
			 * @returns display string.
			 */
			function formatSeconds(ms, t) {
				const seconds = Math.max(0, ms) / 1000;
				if (seconds < 60) return t('{seconds}s', { seconds: Math.round(seconds * 10) / 10 });
				const whole = Math.round(seconds);
				return t('{minutes}m{seconds}s', { minutes: Math.floor(whole / 60), seconds: whole % 60 });
			}

			/**
			 * Decode-throughput figure: whole tokens from ten up, one decimal below.
			 * @param tps - tokens per second.
			 * @param t - translate seat.
			 * @returns display string.
			 */
			function formatSpeed(tps, t) {
				const clamped = Math.max(0, tps);
				const value = clamped >= 10 ? String(Math.round(clamped)) : String(Math.round(clamped * 10) / 10);
				return t('{tps} tok/s', { tps: value });
			}

			/**
			 * Exact token count with thousands separators: the panel shows exact
			 * figures, so grouping never hides a digit that changed.
			 * @param value - token count.
			 * @returns grouped digits.
			 */
			function formatCount(value) {
				return String(Math.max(0, Math.round(value))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
			}

			/**
			 * Step count in the locale's own plural, so the Turn's context line reads
			 * as prose instead of "1 steps".
			 * @param count - Steps the window has seen in this Turn.
			 * @param t - translate seat.
			 * @returns the counted phrase.
			 */
			function formatSteps(count, t) {
				const value = Math.max(0, Math.round(count));
				return value === 1 ? t('{count} step', { count: value }) : t('{count} steps', { count: value });
			}

			/**
			 * Every string one summary contributes, resolved at one instant, so the
			 * trigger and the panel cannot disagree and their live rows tick together.
			 *
			 * Both surfaces describe the **newest Step**: a Turn can run a hundred of
			 * them, and their sum answers "how has this Turn gone", not "how is the
			 * request streaming right now". The Turn survives as one line of context
			 * carrying what the Step cannot — which Turn it belongs to, how many Steps
			 * have run, and the first-token time the Turn has spent in total.
			 * @param summary - folded newest-Turn figures, its newest Step among them.
			 * @param now - wall clock, used only for the live elapsed figures.
			 * @param t - translate seat.
			 * @returns display-ready figures, the trigger label among them.
			 */
			function displayFigures(summary, now, t) {
				const elapsed = (from) => formatSeconds(Math.max(0, now - (typeof from === 'number' ? from : now)), t);
				const step = summary.step;
				const stepLabel = step.step === null ? t('Step') : t('Step {step}', { step: step.step });
				const ttftText = step.ttftMs === null ? null : formatSeconds(step.ttftMs, t);
				const speedText = step.tps === null ? null : formatSpeed(step.tps, t);
				// The wait still running belongs to this Step alone and counts from its
				// own start; the Turn's bill is the context line's business.
				const live = step.pending === 'awaiting'
					? `${t('waiting for first token')} ${elapsed(step.awaitingSince)}`
					: step.pending === 'generating'
						? `${t('generating')} ${elapsed(step.firstTokenAt)}`
						: null;
				const detail = live ?? speedText;
				const parts = [ttftText, detail].filter((part) => part !== null);
				// The Turn's first-token bill, still counting while a Step waits. It is
				// the same figure the earlier pill called "cumulative wait"; the panel
				// keeps it as context rather than as a row among the Step's figures.
				const liveWaitMs = typeof summary.waitingStepStart === 'number'
					? Math.max(0, now - summary.waitingStepStart)
					: 0;
				const turnWaitText = formatSeconds(summary.waitedMs + liveWaitMs, t);
				return {
					step,
					stepLabel,
					ttftText,
					speedText,
					live,
					turnWaitText,
					// Whether any figure on this surface still changes on its own: the
					// described Step waiting or generating, or the Turn bill counting a
					// Step that is waiting right now. The panel ticks once per second
					// only while this holds.
					ticking: step.pending !== null || typeof summary.waitingStepStart === 'number',
					// A Step that produced output but recorded no figure is still worth
					// opening; dropping the stray separator keeps the trigger from reading
					// as a truncated "Step ".
					label: parts.length === 0 ? stepLabel : `${stepLabel} ${parts.join(' · ')}`,
					rows: [
						{ label: t('First token (TTFT)'), value: step.pending === 'awaiting' ? live : ttftText ?? t('not recorded') },
						{ label: t('Output speed (TPS)'), value: step.pending === 'generating' ? live : speedText ?? t('not recorded') },
						{ label: t('Output tokens'), value: step.tokens === null ? t('not recorded') : formatCount(step.tokens) },
						{ label: t('Decode time'), value: step.decodeMs === null ? t('not recorded') : formatSeconds(step.decodeMs, t) },
					],
					turnLine: t('Turn {turn} · {steps} · first-token wait {wait}', {
						turn: String(summary.turn),
						steps: formatSteps(summary.steps, t),
						wait: turnWaitText,
					}),
				};
			}

			/**
			 * The margin the panel's top edge is clamped to. The desktop frame reserves
			 * a strip above the page, and the shipped dialog's own overlay helper widens
			 * the margin to clear it; a fullscreen frame keeps the plain margin.
			 * @param min - the plain margin.
			 * @returns the top margin to clamp to.
			 */
			function overlayTopMargin(min) {
				try {
					const root = document.documentElement;
					const clearance = Number.parseFloat(
						window.getComputedStyle(root).getPropertyValue('--dsh-frame-top-clearance'),
					);
					if (Number.isNaN(clearance)) return min;
					return Math.max(min, (root.hasAttribute('data-fullscreen') ? 0 : clearance) + 20);
				} catch {
					return min;
				}
			}

			/**
			 * Place a fixed panel above its trigger, clamped into the viewport and clear
			 * of the frame's reserved strip, and keep it there while the page scrolls,
			 * the window resizes, or the panel's own content changes size — the shipped
			 * stat dialog's own anchoring, without its primitives package.
			 * @param open - whether the panel is mounted.
			 * @param anchorRef - ref of the trigger.
			 * @param panelRef - ref of the panel.
			 * @returns the placement, or null while the measuring pass runs.
			 */
			function useAnchoredPanel(open, anchorRef, panelRef) {
				const [pos, setPos] = React.useState(null);
				React.useLayoutEffect(() => {
					if (!open) {
						setPos(null);
						return undefined;
					}
					let frame = 0;
					const place = () => {
						const anchor = anchorRef.current;
						const panel = panelRef.current;
						if (anchor === null || panel === null) return;
						const trigger = anchor.getBoundingClientRect();
						const rect = panel.getBoundingClientRect();
						const width = Math.min(rect.width, window.innerWidth - PANEL_MARGIN * 2);
						const left = Math.min(
							Math.max(trigger.left + trigger.width / 2 - width / 2, PANEL_MARGIN),
							Math.max(PANEL_MARGIN, window.innerWidth - width - PANEL_MARGIN),
						);
						const above = trigger.top - rect.height - PANEL_GAP;
						const below = trigger.bottom + PANEL_GAP;
						// Prefer sitting above the trigger; drop below it when that would
						// cross the frame's reserved top strip; then clamp into the viewport
						// with the shipped overlay helper's own formula.
						const topMargin = overlayTopMargin(PANEL_MARGIN);
						const floor = window.innerHeight - rect.height - PANEL_MARGIN;
						const top = Math.min(Math.max(above >= topMargin ? above : below, topMargin), floor);
						setPos({ left: Math.round(left), top: Math.round(top) });
					};
					place();
					const onViewportChange = () => {
						window.cancelAnimationFrame(frame);
						frame = window.requestAnimationFrame(place);
					};
					// The panel is `max-content` wide and its live rows tick every second,
					// so a content-driven size change has to re-place it too — not only a
					// viewport change. Measuring keeps the final width, so placing does not
					// resize it and the observer cannot loop.
					let observer;
					if (typeof ResizeObserver !== 'undefined') {
						observer = new ResizeObserver(onViewportChange);
						if (panelRef.current !== null) observer.observe(panelRef.current);
					}
					window.addEventListener('resize', onViewportChange);
					window.addEventListener('scroll', onViewportChange, true);
					return () => {
						window.cancelAnimationFrame(frame);
						if (observer !== undefined) observer.disconnect();
						window.removeEventListener('resize', onViewportChange);
						window.removeEventListener('scroll', onViewportChange, true);
					};
				}, [open, anchorRef, panelRef]);
				return pos;
			}

			/**
			 * Close the panel on an outside pointer press or Escape. The trigger is
			 * exempt, so its own click stays a toggle rather than a close-then-open.
			 * @param open - whether the panel is mounted.
			 * @param rootRef - ref of the trigger.
			 * @param panelRef - ref of the panel.
			 * @param setOpen - open-state writer.
			 */
			function useDismiss(open, rootRef, panelRef, setOpen) {
				React.useEffect(() => {
					if (!open) return undefined;
					const onPointerDown = (event) => {
						const target = event.target;
						const insidePanel = target instanceof Node && panelRef.current !== null && panelRef.current.contains(target);
						const insideTrigger = target instanceof Node && rootRef.current !== null && rootRef.current.contains(target);
						if (insidePanel || insideTrigger) return;
						setOpen(false);
					};
					const onKeyDown = (event) => {
						if (event.key === 'Escape') setOpen(false);
					};
					document.addEventListener('pointerdown', onPointerDown, true);
					document.addEventListener('keydown', onKeyDown);
					return () => {
						document.removeEventListener('pointerdown', onPointerDown, true);
						document.removeEventListener('keydown', onKeyDown);
					};
				}, [open, rootRef, panelRef, setOpen]);
			}
			//#endregion

			return {
				// Only slots, the Session event window, and locale are needed, so the pill
				// appears in any composition that has a conversation.
				inject: ['slots', 'sessions', 'locale'],
				apply(ctx) {
					// The namespace dictionaries are owned by this feature; the bound
					// translator is only a convenience, so a registration failure leaves a
					// readable English fallback instead of an empty pill.
					try {
						ctx.effect(() => ctx.locale.register(NS, 'en', EN));
						ctx.effect(() => ctx.locale.register(NS, 'zh', ZH));
					} catch (error) {
						console.warn('local-kit: turn stats: locale dictionaries not registered', error);
					}
					let bound = null;
					try {
						bound = ctx.locale.bind(NS);
					} catch (error) {
						console.warn('local-kit: turn stats: locale namespace not bound', error);
					}
					/** Local copy of the active locale, used when the framework seat misses. */
					const fallback = (key, params) => {
						let dict = EN;
						try {
							const snapshot = ctx.locale.getLocale();
							if (snapshot !== null && typeof snapshot === 'object' && typeof snapshot.active === 'string' && snapshot.active.startsWith('zh')) dict = ZH;
						} catch {
							// keep the English copy
						}
						const template = typeof dict[key] === 'string' ? dict[key] : key;
						if (params === undefined) return template;
						return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
					};
					const translate = (key, params) => {
						if (bound !== null) {
							try {
								const text = bound(key, params);
								if (typeof text === 'string' && text !== key) return text;
							} catch {
								// fall through to the local copy
							}
						}
						return fallback(key, params);
					};

					/** The live event window of one Session, when its binding is retained. */
					const sourceOf = (sessionId) => {
						try {
							const binding = ctx.sessions.binding(sessionId);
							if (binding === undefined || binding === null) return undefined;
							return binding.eventSource;
						} catch (error) {
							console.warn('local-kit: turn stats: session event window unavailable', error);
							return undefined;
						}
					};

					/**
					 * The pill. It renders nothing until the newest Turn has something to
					 * say, counts a live wait or generation up once per second, and opens
					 * its detail panel on click.
					 */
					function LiveTurnPill({ sessionId, t }) {
						const tr = typeof t === 'function' ? t : translate;
						const source = sourceOf(sessionId);
						const subscribe = React.useCallback(
							(listener) => (source === undefined ? () => {} : source.subscribe(listener)),
							[source],
						);
						const read = React.useCallback(
							() => (source === undefined ? null : readSummary(source)),
							[source],
						);
						const summary = React.useSyncExternalStore(subscribe, read, read);
						// Any figure that still moves on its own: the described Step waiting
						// or generating, or the Turn bill counting the Step waiting right now.
						const ticking = summary !== null
							&& (summary.step.pending !== null || typeof summary.waitingStepStart === 'number');
						const [now, setNow] = React.useState(() => Date.now());
						React.useEffect(() => {
							if (!ticking) return undefined;
							setNow(Date.now());
							const timer = setInterval(() => setNow(Date.now()), 1000);
							return () => clearInterval(timer);
						}, [ticking, summary === null ? null : summary.step.step]);
						const [open, setOpen] = React.useState(false);
						const [hovered, setHovered] = React.useState(false);
						const [focused, setFocused] = React.useState(false);
						const rootRef = React.useRef(null);
						const panelRef = React.useRef(null);
						const pos = useAnchoredPanel(open, rootRef, panelRef);
						useDismiss(open, rootRef, panelRef, setOpen);
						const hasSummary = summary !== null;
						React.useEffect(() => {
							if (!hasSummary && open) setOpen(false);
						}, [hasSummary, open]);
						if (summary === null) return null;

						const figures = displayFigures(summary, now, tr);
						const trigger = h('button', {
							ref: rootRef,
							type: 'button',
							// The live treatment follows whatever still moves: a Step waiting or
							// generating, or a Turn bill counting a Step that waits right now.
							style: triggerStyle(open || hovered || focused, ticking),
							'aria-haspopup': 'dialog',
							'aria-expanded': open,
							'aria-label': figures.label,
							'data-live-turn-stats': true,
							'data-pending': ticking ? 'true' : 'false',
							'data-turn': summary.turn,
							'data-step': figures.step.step === null ? 'none' : figures.step.step,
							onClick: () => setOpen(!open),
							onPointerEnter: () => setHovered(true),
							onPointerLeave: () => setHovered(false),
							onFocus: () => setFocused(true),
							onBlur: () => setFocused(false),
						},
							h(ClockIcon, null),
							h('span', { style: LABEL_STYLE }, figures.label));

						if (!open) return trigger;
						const panel = h('div', {
							ref: panelRef,
							role: 'dialog',
							'aria-label': tr('Step stats'),
							'data-live-turn-stats-panel': true,
							style: pos === null ? { ...PANEL_STYLE, ...MEASURE_STYLE } : { ...PANEL_STYLE, left: pos.left, top: pos.top },
						},
							h('div', { style: PANEL_TITLE_STYLE },
								h('span', { style: PANEL_TITLE_LABEL_STYLE },
									h(ClockIcon, null),
									tr('Step stats')),
								h('span', { style: PANEL_TITLE_VALUE_STYLE }, figures.stepLabel)),
							h('div', { style: PANEL_RULE_STYLE, 'aria-hidden': true }),
							h('dl', { style: PANEL_DETAILS_STYLE },
								figures.rows.flatMap((row) => [
									h('dt', { key: `${row.label}:term`, style: PANEL_TERM_STYLE }, row.label),
									h('dd', { key: `${row.label}:value`, style: PANEL_VALUE_STYLE }, row.value),
								])),
							h('div', { style: PANEL_TURN_STYLE }, figures.turnLine),
							h('div', { style: PANEL_NOTE_STYLE }, tr('One step at a time — the neighbouring pill averages the whole session.')));
						return h(React.Fragment, null, trigger, ReactDOM.createPortal(panel, document.body));
					}

					try {
						ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
							name: 'conversation.composer.dock',
							id: 'live-turn-stats',
							// The shipped readings are `activity` (order 0) and `usage`
							// (order 1) since dsh 0.2.1, so 1.5 lands after both of them —
							// and still before the cost meters, which order higher. On older
							// releases the single `stats` entry occupied order 0, so 1.5 sat
							// after it as well.
							order: 1.5,
							locale: NS,
						}, LiveTurnPill));
					} catch (error) {
						console.warn('local-kit: turn stats: pill not registered', error);
					}
				},
				/**
				 * Test seam: the pure window fold and its formatters, so
				 * `test/fold.mjs` exercises the figures without a browser.
				 */
				internals: {
					foldEntries,
					foldInto,
					createFold,
					summarise,
					readSummary,
					firstTokenTimeInStream,
					isTokenDelta,
					formatSeconds,
					formatSpeed,
					formatCount,
					displayFigures,
				},
			};
		})();

		// -------------------------------------------------------------------------
		// Feature two: per-workspace default models (was dsh-workspace-default-model)
		// -------------------------------------------------------------------------
		/**
		 * Workspace models settings page.
		 *
		 * One Settings section (`settings.section` id `local-kit`) listing
		 * the deployment's Workspaces, each with the provider/model/reasoning-effort a
		 * new Session in that directory should start on. The page edits the Host
		 * plugin's own Config through the shared settings transport
		 * (`ctx.configForms.get('local-kit')`), so a save persists into
		 * the profile's `cordis.patch.yml` and the running Loader applies it without a
		 * restart.
		 *
		 * The bundle imports nothing but `react`: every other value comes from a Cordis
		 * service (`slots`, `locale`, `configForms`, `remote`) resolved at runtime, so a
		 * renamed or absent Harness package degrades this page instead of breaking the
		 * client module table. The `slots` service and its `settings.section` slot are
		 * owned by `@deepseek-ai/dsh-client-ui-renderer` since dsh 0.2.1; before that
		 * release they lived in `@deepseek-ai/dsh-client-ui-slots`, which 0.2.1 no
		 * longer ships.
		 */
		const workspaceModels = (() => {
			const React = require('react');
			const h = React.createElement;

			/** Host settings namespace: the profile row id of this plugin. */
			const NS = 'local-kit';

			/**
			 * Host settings namespace owning the process-wide default model
			 * (`@deepseek-ai/dsh-agent-default-model`). This page edits it through the
			 * shared settings transport, exactly as the deployment's model picker does,
			 * so changing the default here and changing it anywhere else stay one fact.
			 */
			const GLOBAL_NS = 'agent-default-model';

			/** Readable keys double as the English fallback text. */
			const EN = {
				'Workspace models': 'Workspace models',
				'New Sessions in a listed directory start on that model instead of the global default. The longest matching directory wins, so a parent directory covers everything beneath it.': 'New Sessions in a listed directory start on that model instead of the global default. The longest matching directory wins, so a parent directory covers everything beneath it.',
				'Global default': 'Global default',
				'New Sessions in a directory without its own mapping start on this model.': 'New Sessions in a directory without its own mapping start on this model.',
				'Rows below still override this for their own directories.': 'Rows below still override this for their own directories.',
				'Save global default': 'Save global default',
				'The Host does not expose the settings namespace "agent-default-model", so the global default is only shown here.': 'The Host does not expose the settings namespace "agent-default-model", so the global default is only shown here.',
				'Follow the global default': 'Follow the global default',
				'Select a model': 'Select a model',
				'Reasoning effort': 'Reasoning effort',
				'Model default': 'Model default',
				'Save': 'Save',
				'Saved': 'Saved',
				'Unsaved changes': 'Unsaved changes',
				'Loading…': 'Loading…',
				'No workspaces yet. Open a workspace from the sidebar first.': 'No workspaces yet. Open a workspace from the sidebar first.',
				'This page needs the Harness settings service (ctx.configForms), which this client does not provide.': 'This page needs the Harness settings service (ctx.configForms), which this client does not provide.',
				'The Host does not expose the settings namespace "local-kit". Its plugin row is loaded but declared no Config schema — usually @deepseek-ai/schemastery (or its version) could not be resolved inside the running dsh; editing cordis.patch.yml still works.': 'The Host does not expose the settings namespace "local-kit". Its plugin row is loaded but declared no Config schema — usually @deepseek-ai/schemastery (or its version) could not be resolved inside the running dsh; editing cordis.patch.yml still works.',
				'The Host document is read-only for this page (remotes cannot write a non-loopback page).': 'The Host document is read-only for this page (remotes cannot write a non-loopback page).',
				'The model list could not be read; stored mappings stay editable.': 'The model list could not be read; stored mappings stay editable.',
				'These providers did not answer their model list:': 'These providers did not answer their model list:',
				'Reload model list': 'Reload model list',
				'not in the current model list': 'not in the current model list',
				'The Host refused this configuration.': 'The Host refused this configuration.',
				'Failed': 'Failed',
			};

			const ZH = {
				'Workspace models': '按工作区默认模型',
				'New Sessions in a listed directory start on that model instead of the global default. The longest matching directory wins, so a parent directory covers everything beneath it.': '在这些目录里新建的会话使用该工作区指定的模型，而不是全局默认模型。目录按最长匹配生效，所以父目录可以覆盖它下面的一组工作区。',
				'Global default': '全局默认',
				'New Sessions in a directory without its own mapping start on this model.': '没有单独映射的目录里，新会话使用这个模型。',
				'Rows below still override this for their own directories.': '下面列出的工作区仍然按各自的模型优先。',
				'Save global default': '保存全局默认模型',
				'The Host does not expose the settings namespace "agent-default-model", so the global default is only shown here.': 'Host 没有暴露配置命名空间 agent-default-model，这里只能查看全局默认模型，不能修改。',
				'Follow the global default': '跟随全局默认模型',
				'Select a model': '选择模型',
				'Reasoning effort': '思考强度',
				'Model default': '模型默认',
				'Save': '保存',
				'Saved': '已保存',
				'Unsaved changes': '有未保存的修改',
				'Loading…': '加载中…',
				'No workspaces yet. Open a workspace from the sidebar first.': '还没有工作区。请先在侧边栏打开一个工作区。',
				'This page needs the Harness settings service (ctx.configForms), which this client does not provide.': '这个页面需要 Harness 的 settings 服务（ctx.configForms），当前客户端没有提供。',
				'The Host does not expose the settings namespace "local-kit". Its plugin row is loaded but declared no Config schema — usually @deepseek-ai/schemastery (or its version) could not be resolved inside the running dsh; editing cordis.patch.yml still works.': 'Host 没有暴露配置命名空间 local-kit：这个 row 已经加载，但没有声明 Config schema——通常是运行中的 dsh 解析不到 @deepseek-ai/schemastery（或版本不匹配）。这时直接改 cordis.patch.yml 仍然有效。',
				'The Host document is read-only for this page (remotes cannot write a non-loopback page).': '这个页面对 Host 文档是只读的（非 loopback 页面不能写）。',
				'The model list could not be read; stored mappings stay editable.': '读不到模型列表；已保存的映射仍然可以编辑。',
				'These providers did not answer their model list:': '这些 provider 没有返回模型列表：',
				'Reload model list': '重新加载模型列表',
				'not in the current model list': '不在当前模型列表中',
				'The Host refused this configuration.': 'Host 拒绝了这次配置。',
				'Failed': '失败',
			};

			const CSS = [
				'.wdm-root{display:flex;flex-direction:column;gap:14px;padding:2px 0;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}',
				'.wdm-head{display:flex;flex-direction:column;gap:4px}',
				'.wdm-head h3{margin:0;font-size:15px;font-weight:600}',
				'.wdm-desc{max-width:68ch;color:var(--dsw-alias-label-secondary);font-size:12px}',
				'.wdm-meta{color:var(--dsw-alias-label-secondary);font-size:12px}',
				'.wdm-rows{display:flex;flex-direction:column;gap:8px}',
				'.wdm-row{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}',
				'.wdm-row-head{display:flex;flex-direction:column;gap:2px;min-width:0}',
				'.wdm-name{font-weight:600;overflow-wrap:anywhere}',
				'.wdm-path{color:var(--dsw-alias-label-secondary);font-size:12px;overflow-wrap:anywhere}',
				'.wdm-controls{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
				'.wdm-select{max-width:100%;min-width:220px;height:30px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:12px}',
				'.wdm-foot{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
				'.wdm-btn{height:30px;padding:0 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:12px;cursor:pointer}',
				'.wdm-btn:disabled{opacity:.5;cursor:default}',
				'.wdm-btn-primary{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}',
				'.wdm-note{font-size:12px;color:var(--dsw-alias-label-secondary)}',
				'.wdm-ok{font-size:12px;color:var(--dsw-alias-state-success-primary)}',
				'.wdm-warn{font-size:12px;color:var(--dsw-alias-state-warn-primary)}',
				'.wdm-error{font-size:12px;color:var(--dsw-alias-state-error-primary)}',
			].join('\n');

			/**
			 * Whether the Host folds path case. The Host (`match.js`) folds on Windows
			 * only, and this page has to agree: folding everywhere merges two distinct
			 * case-sensitive workspaces into one row, and the next save then drops one of
			 * their mappings.
			 *
			 * The paths themselves are the Host's own evidence — a drive letter or a UNC
			 * prefix cannot come from a POSIX Host, and a `/`-rooted path cannot come from
			 * a Windows one — so this stays right even when the page is served to another
			 * machine. Only with no paths at all does it fall back to the frame's platform
			 * stamp and then to the browser's own platform, and the default is the safe
			 * case-sensitive rule: showing two rows is recoverable, merging them is not.
			 * @param paths - every directory path the page is looking at.
			 * @returns whether to fold case.
			 */
			function hostFoldsCase(paths) {
				let windows = false;
				let posix = false;
				for (const path of paths) {
					if (typeof path !== 'string') continue;
					const trimmed = path.trim();
					if (trimmed === '') continue;
					if (/^[a-z]:[\\/]/i.test(trimmed) || trimmed.startsWith('\\\\')) windows = true;
					else if (trimmed.startsWith('/')) posix = true;
				}
				if (windows) return true;
				if (posix) return false;
				try {
					const stamped = document.documentElement.dataset.platform;
					if (typeof stamped === 'string' && stamped !== '') return stamped !== 'darwin' && stamped !== 'linux';
				} catch {
					// No stamp to read: fall through to the browser's own platform.
				}
				try {
					return /Windows/i.test(navigator.userAgent);
				} catch {
					return false;
				}
			}

			/**
			 * Canonicalize one directory path the way the Host matches it: trim, unify
			 * separators, drop trailing separators, and fold case exactly when the Host
			 * does.
			 * @param value - candidate path.
			 * @param foldCase - the Host's own case rule.
			 * @returns the comparable path, or undefined for a non-string or blank value.
			 */
			function canonicalPath(value, foldCase) {
				if (typeof value !== 'string') return undefined;
				const trimmed = value.trim();
				if (trimmed === '') return undefined;
				const unified = trimmed.replace(/[\\/]+/g, '/').replace(/\/+$/, '');
				return foldCase ? unified.toLowerCase() : unified;
			}

			/** One select value identifies one exact provider/model route. */
			function routeKey(provider, model) {
				return `${provider}\u0000${model}`;
			}

			/** Normalize whatever the namespace currently holds into mapping rows. */
			function readMappings(section) {
				const raw = section !== null && typeof section === 'object' && Array.isArray(section.mappings) ? section.mappings : [];
				const out = [];
				for (const entry of raw) {
					if (entry === null || typeof entry !== 'object') continue;
					const path = typeof entry.path === 'string' ? entry.path : '';
					const provider = typeof entry.provider === 'string' ? entry.provider : '';
					const model = typeof entry.model === 'string' ? entry.model : '';
					if (path === '' || provider === '' || model === '') continue;
					const effort = typeof entry.reasoningEffort === 'string' ? entry.reasoningEffort : '';
					out.push({ path, provider, model, ...(effort === '' ? {} : { reasoningEffort: effort }) });
				}
				return out;
			}

			/** Project the Host catalog into provider groups plus a route lookup. */
			function projectCatalog(catalog) {
				const groups = [];
				const byKey = new Map();
				const source = catalog !== null && typeof catalog === 'object' && Array.isArray(catalog.groups) ? catalog.groups : [];
				for (const group of source) {
					if (group === null || typeof group !== 'object' || typeof group.id !== 'string' || group.id === '') continue;
					const models = [];
					for (const item of Array.isArray(group.models) ? group.models : []) {
						if (item === null || typeof item !== 'object' || typeof item.id !== 'string' || item.id === '') continue;
						const key = routeKey(group.id, item.id);
						if (byKey.has(key)) continue;
						const efforts = Array.isArray(item.reasoning?.efforts)
							? item.reasoning.efforts.filter((effort) => effort !== null && typeof effort === 'object' && typeof effort.id === 'string')
							: [];
						const model = {
							key,
							id: item.id,
							name: typeof item.name === 'string' && item.name !== '' ? item.name : item.id,
							efforts,
							defaultEffort: typeof item.reasoning?.defaultEffort === 'string' ? item.reasoning.defaultEffort : undefined,
						};
						byKey.set(key, model);
						models.push(model);
					}
					if (models.length > 0) groups.push({ provider: group.id, name: typeof group.name === 'string' && group.name !== '' ? group.name : group.id, models });
				}
				return { groups, byKey };
			}

			/** Stable selector: the workspace list array itself. */
			const selectWorkspaceItems = (snapshot) => (snapshot !== null && typeof snapshot === 'object' ? snapshot.items : undefined);
			const noWorkspaces = () => undefined;

			/** Choose the effort to keep when a row switches to another model. */
			function pickEffort(model, previous) {
				if (model === undefined) return undefined;
				if (typeof previous === 'string' && previous !== '' && model.efforts.some((effort) => effort.id === previous)) return previous;
				return model.defaultEffort;
			}

			/** The wire payload for one mapping row. */
			function mappingPayload(path, model, effort) {
				const entry = { path, provider: model.provider, model: model.id };
				if (typeof effort === 'string' && effort !== '') entry.reasoningEffort = effort;
				return entry;
			}

			/**
			 * Read one stored model selection (`{ provider, model, reasoningEffort? }`),
			 * from a settings form value or from the catalog's own `default`.
			 * @returns the selection, or undefined when it names no route.
			 */
			function readSelection(value) {
				if (value === null || typeof value !== 'object') return undefined;
				const provider = typeof value.provider === 'string' ? value.provider : '';
				const model = typeof value.model === 'string' ? value.model : '';
				if (provider === '' || model === '') return undefined;
				const effort = typeof value.reasoningEffort === 'string' ? value.reasoningEffort : '';
				return { provider, model, ...(effort === '' ? {} : { reasoningEffort: effort }) };
			}

			/**
			 * The ordered ops that replace the process-wide default in one atomic write:
			 * clearing the effort removes the field so the model default applies again.
			 * @param selection - the complete selection to store.
			 * @returns ops accepted by the settings transport's `mutate`.
			 */
			function globalSelectionOps(selection) {
				return [
					{ op: 'set', path: ['provider'], value: selection.provider },
					{ op: 'set', path: ['model'], value: selection.model },
					typeof selection.reasoningEffort === 'string' && selection.reasoningEffort !== ''
						? { op: 'set', path: ['reasoningEffort'], value: selection.reasoningEffort }
						: { op: 'unset', path: ['reasoningEffort'] },
				];
			}

			return {
				// The page itself needs only slots + locale, so it appears even in a
				// composition that never mounts a Remote namespace.
				inject: ['slots', 'locale'],
				apply(ctx) {
					// The namespace dictionaries are owned by this feature; the bound
					// translator is only a convenience, so a registration failure still
					// leaves a readable English fallback.
					try {
						ctx.effect(() => ctx.locale.register(NS, 'en', EN));
						ctx.effect(() => ctx.locale.register(NS, 'zh', ZH));
					} catch (error) {
						console.warn('local-kit: workspace models: locale dictionaries not registered', error);
					}
					let bound = null;
					try {
						bound = ctx.locale.bind(NS);
					} catch (error) {
						console.warn('local-kit: workspace models: locale namespace not bound', error);
					}
					const activeLocale = () => {
						try {
							const snapshot = ctx.locale.getLocale();
							return snapshot !== null && typeof snapshot === 'object' && typeof snapshot.active === 'string' ? snapshot.active : 'en';
						} catch {
							return 'en';
						}
					};
					const t = (key) => {
						if (bound !== null) {
							try {
								const text = bound(key);
								if (typeof text === 'string' && text !== key) return text;
							} catch {
								// Fall through to the local dictionary.
							}
						}
						const dict = activeLocale().toLowerCase().startsWith('zh') ? ZH : EN;
						return dict[key] ?? EN[key] ?? key;
					};

					// The model catalog moved namespaces in dsh 0.2.3: the settings
					// controller answers `remote.models.catalog()` now, while earlier hosts
					// served the same catalogue as `remote.session.modelCatalog()`. Each
					// Remote namespace is its own Cordis service under the dotted key
					// `remote.<namespace>` (api-gateway's RemoteNamespaceService), so one is
					// reachable only from a context that injected that exact key — hence one
					// watch per key, with the resolver preferring `models` whichever mounted
					// last. The watches also remove the mount race: a `dsh.client.inject`
					// edge is prefetch metadata, never apply order.
					const catalogNamespaces = new Map();
					let announceReady = null;
					/** Whether one namespace answers the model catalog at all. */
					const servesCatalog = (namespace) => typeof namespace.catalog === 'function'
						|| typeof namespace.modelCatalog === 'function';
					/** Adopt one mounted namespace and tell the page a read may proceed. */
					const adoptNamespace = (key, namespace) => {
						catalogNamespaces.set(key, namespace);
						if (announceReady !== null) announceReady();
						return () => {
							if (catalogNamespaces.get(key) === namespace) catalogNamespaces.delete(key);
						};
					};
					for (const key of ['remote.models', 'remote.session']) {
						try {
							ctx.inject(['remote', key], (child) => {
								let namespace = null;
								try {
									const viaGet = child.get(key);
									if (viaGet !== undefined && viaGet !== null) namespace = viaGet;
								} catch {
									// Fall through to the property path.
								}
								if (namespace === null) {
									try {
										const [head, leaf] = key.split('.');
										const viaProperty = child[head]?.[leaf];
										if (viaProperty !== undefined && viaProperty !== null) namespace = viaProperty;
									} catch {
										// The namespace stays unavailable; the page says so.
									}
								}
								if (namespace === null || !servesCatalog(namespace)) return;
								return adoptNamespace(key, namespace);
							});
						} catch (error) {
							console.warn(`local-kit: workspace models: ${key} watch not installed`, error);
						}
					}
					/** Notified when a catalogue namespace appears, so the page can read it. */
					const onNamespaceReady = (listener) => {
						announceReady = listener;
						return () => {
							if (announceReady === listener) announceReady = null;
						};
					};
					/** The catalogue namespace, preferring the current one over the legacy one. */
					const catalogNamespaceOf = () => catalogNamespaces.get('remote.models')
						?? catalogNamespaces.get('remote.session')
						?? null;
					/** Namespaces the Host actually serves, for the diagnostic line. */
					const servedNamespaces = () => {
						try {
							const configForms = ctx.get('configForms');
							if (configForms === undefined || configForms === null) return undefined;
							const snapshot = configForms.describe().getSnapshot();
							const view = snapshot !== null && typeof snapshot === 'object' ? snapshot.view : undefined;
							const namespaces = view !== null && typeof view === 'object' ? view.namespaces : undefined;
							if (!Array.isArray(namespaces)) return undefined;
							return namespaces
								.map((row) => (row !== null && typeof row === 'object' && typeof row.ns === 'string' ? row.ns : undefined))
								.filter((value) => typeof value === 'string');
						} catch {
							return undefined;
						}
					};

					/** Subscribe to the shared settings form for one Host namespace. */
					function useNamespaceForm(namespace) {
						const form = React.useMemo(() => {
							const configForms = ctx.get('configForms');
							if (configForms === undefined || configForms === null) return null;
							try {
								return configForms.get(namespace) ?? null;
							} catch (error) {
								console.warn(`local-kit: workspace models: settings form "${namespace}" is unavailable`, error);
								return null;
							}
						}, [namespace]);
						const subscribe = React.useCallback((onChange) => (form === null ? () => {} : form.subscribe(onChange)), [form]);
						const read = React.useCallback(() => (form === null ? null : form.getSnapshot()), [form]);
						return { form, snapshot: React.useSyncExternalStore(subscribe, read, read) };
					}

					/** This plugin's own mapping list. */
					function useForm() {
						return useNamespaceForm(NS);
					}

					/**
					 * The deployment's global default. Its namespace is owned by
					 * `@deepseek-ai/dsh-agent-default-model`, so a deployment without that
					 * plugin reports the namespace as unavailable and this page only shows
					 * the catalog's default.
					 */
					function useGlobalForm() {
						return useNamespaceForm(GLOBAL_NS);
					}

					/** Load the Host model catalog when the namespace is up, or on demand. */
					function useCatalog() {
						const [state, setState] = React.useState({ status: 'loading', catalog: null, error: null });
						const [nonce, setNonce] = React.useState(0);
						React.useEffect(() => {
							let live = true;
							let timer;
							let attempt = 0;
							/** Identifies the newest attempt, so a superseded one cannot publish. */
							let generation = 0;
							const cancelRetry = () => {
								if (timer !== undefined) {
									clearTimeout(timer);
									timer = undefined;
								}
							};
							const run = async () => {
								const mine = (generation += 1);
								attempt += 1;
								try {
									const namespace = catalogNamespaceOf();
									if (namespace === null || namespace === undefined) throw new Error('no model-catalog namespace is mounted yet');
									// 0.3.x answers on `models`; the legacy host only has `session`.
									const answer = typeof namespace.catalog === 'function'
										? await namespace.catalog()
										: await namespace.modelCatalog();
									const value = answer !== null && typeof answer === 'object' && 'ok' in answer
										? (answer.ok === true ? answer.value : null)
										: answer;
									if (!live || mine !== generation) return;
									if (value === null || value === undefined) {
										const failure = answer !== null && typeof answer === 'object' && answer.error !== undefined ? answer.error : undefined;
										throw new Error(typeof failure?.message === 'string' ? failure.message : 'the model catalog answered nothing');
									}
									setState({ status: 'ready', catalog: value, error: null });
								} catch (error) {
									if (!live || mine !== generation) return;
									const message = error instanceof Error ? error.message : String(error);
									if (attempt < 3) {
										setState({ status: 'loading', catalog: null, error: message });
										cancelRetry();
										timer = setTimeout(() => { void run(); }, 900 * attempt);
										return;
									}
									setState({ status: 'error', catalog: null, error: message });
								}
							};
							// The namespace watch fires the moment the service mounts, which is
							// the real readiness signal; the retries only cover a slow mount. It
							// also cancels a pending retry, and each attempt carries a generation,
							// so a late timer or an overtaken fetch can never replace a catalogue
							// that already loaded with a loading or error panel.
							const off = onNamespaceReady(() => {
								cancelRetry();
								attempt = 0;
								void run();
							});
							void run();
							return () => {
								live = false;
								cancelRetry();
								off();
							};
						}, [nonce]);
						return { ...state, reload: React.useCallback(() => setNonce((value) => value + 1), []) };
					}

					function Section(props) {
						const { form, snapshot } = useForm();
						const { form: globalForm, snapshot: globalSnapshot } = useGlobalForm();
						const catalogState = useCatalog();
						const hostUseWorkspaces = props !== null && typeof props === 'object' ? props.useWorkspaces : undefined;
						const useWorkspaces = typeof hostUseWorkspaces === 'function' ? hostUseWorkspaces : noWorkspaces;
						// The hook selects `items`; tolerate a host that hands back the whole
						// snapshot instead of the selected slice.
						const selected = useWorkspaces(selectWorkspaceItems);
						const items = Array.isArray(selected) ? selected : (Array.isArray(selected?.items) ? selected.items : []);
						const [draft, setDraft] = React.useState(null);
						/** The namespace revision the mapping draft was built from, or null. */
						const [draftFence, setDraftFence] = React.useState(null);
						const [busy, setBusy] = React.useState(false);
						const [notice, setNotice] = React.useState(null);
						const [globalDraft, setGlobalDraft] = React.useState(null);
						/** The namespace revision the global-default draft was built from, or null. */
						const [globalFence, setGlobalFence] = React.useState(null);
						const [globalBusy, setGlobalBusy] = React.useState(false);
						const [globalNotice, setGlobalNotice] = React.useState(null);

						const status = snapshot === null ? 'unavailable' : snapshot.status;
						const writable = snapshot !== null && snapshot.writable === true;
						const globalStatus = globalSnapshot === null ? 'unavailable' : globalSnapshot.status;
						const globalWritable = globalSnapshot !== null && globalSnapshot.writable === true;
						const hostMappings = readMappings(snapshot === null ? undefined : snapshot.value);
						const current = draft === null ? hostMappings : draft;
						const routes = React.useMemo(() => projectCatalog(catalogState.catalog), [catalogState.catalog]);
						const catalogueReady = catalogState.status === 'ready';

						// Every row is keyed by the Host's own path identity, so two mappings and
						// two workspaces can only merge where the Host itself would merge them.
						const pathEvidence = [];
						for (const item of Array.isArray(items) ? items : []) {
							if (typeof item?.path === 'string') pathEvidence.push(item.path);
						}
						for (const mapping of current) pathEvidence.push(mapping.path);
						const foldCase = hostFoldsCase(pathEvidence);
						const keyOf = (value) => canonicalPath(value, foldCase);

						const byKey = new Map();
						for (const mapping of current) {
							const key = keyOf(mapping.path);
							if (key === undefined) continue;
							const list = byKey.get(key);
							if (list === undefined) byKey.set(key, [mapping]);
							else list.push(mapping);
						}
						// A row owns its mapping only when the key names exactly one of them:
						// two stored mappings that normalize alike stay visible as their own rows
						// instead of one of them being silently dropped by the next save.
						const consumed = new Set();
						const take = (key) => {
							const list = byKey.get(key);
							if (list === undefined || list.length !== 1) return undefined;
							consumed.add(list[0]);
							return list[0];
						};
						const rows = [];
						const listed = new Set();
						for (const item of Array.isArray(items) ? items : []) {
							const path = typeof item?.path === 'string' ? item.path : '';
							const key = keyOf(path);
							if (key === undefined || listed.has(key)) continue;
							listed.add(key);
							rows.push({ key: `workspace:${key}`, path, title: typeof item?.title === 'string' ? item.title : '', mapping: take(key) });
						}
						// Nothing is ever dropped: a mapping no row claimed keeps a row of its
						// own, whatever its spelling.
						for (const mapping of current) {
							if (consumed.has(mapping)) continue;
							consumed.add(mapping);
							rows.push({ key: `stored:${mapping.path}:${rows.length}`, path: mapping.path, title: '', mapping });
						}

						/** The complete mapping list these rows would save. */
						function payload() {
							const out = [];
							for (const row of rows) {
								const mapping = row.mapping;
								if (mapping === undefined || mapping === null) continue;
								out.push(mappingPayload(row.path, { provider: mapping.provider, id: mapping.model }, mapping.reasoningEffort));
							}
							return out;
						}

						const nextPayload = payload();
						const savedPayload = hostMappings.map((mapping) => mappingPayload(mapping.path, { provider: mapping.provider, id: mapping.model }, mapping.reasoningEffort));
						// Compare logically: the row order follows the sidebar, which is
						// not the stored order, and a reordering is not an edit.
						const canonical = (list) => JSON.stringify(list
							.map((entry) => `${keyOf(entry.path) ?? entry.path}\u0000${entry.provider}\u0000${entry.model}\u0000${entry.reasoningEffort ?? ''}`)
							.sort());
						const dirty = canonical(nextPayload) !== canonical(savedPayload);

						// The global default comes from the settings namespace that owns it,
						// so a change made anywhere else (the model picker in a Session) shows
						// here too; the catalog's `default` only covers a deployment that does
						// not serve that namespace.
						const storedGlobal = readSelection(globalSnapshot === null ? undefined : globalSnapshot.value);
						const baselineGlobal = storedGlobal ?? readSelection(catalogState.catalog?.default);
						const currentGlobal = globalDraft === null ? baselineGlobal : globalDraft;
						const globalDirty = globalDraft !== null && (baselineGlobal === undefined
							|| baselineGlobal.provider !== globalDraft.provider
							|| baselineGlobal.model !== globalDraft.model
							|| (baselineGlobal.reasoningEffort ?? '') !== (globalDraft.reasoningEffort ?? ''));
						/** The diagnostic facts that separate "cannot read" from "cannot write". */
						const servedText = status === 'unavailable' || globalStatus === 'unavailable'
							? (() => {
								const served = servedNamespaces();
								return served === undefined ? 'unknown' : (served.length === 0 ? 'none' : `${served.slice(0, 8).join(',')}${served.length > 8 ? ',…' : ''}`);
							})()
							: undefined;
						/** Providers whose model list the Host could not load, with its reason. */
						const catalogFailures = catalogState.catalog !== null
							&& typeof catalogState.catalog === 'object'
							&& Array.isArray(catalogState.catalog.failures)
							? catalogState.catalog.failures
							: [];

						/**
						 * Model choices for one selected route. A stored route the catalogue
						 * does not list stays visible rather than silently reading as another
						 * model, and `emptyLabel` adds the "no mapping" choice rows need.
						 */
						function modelOptionNodes(selectedKey, emptyLabel) {
							const nodes = [];
							if (emptyLabel !== undefined) nodes.push(h('option', { key: '', value: '' }, emptyLabel));
							if (selectedKey !== '' && !routes.byKey.has(selectedKey)) {
								// Only claim a model is missing while the catalogue actually
								// loaded: with no catalogue yet, "not listed" would be a guess.
								const provider = selectedKey.slice(0, selectedKey.indexOf('\u0000'));
								const model = selectedKey.slice(selectedKey.indexOf('\u0000') + 1);
								nodes.push(h('option', { key: selectedKey, value: selectedKey }, catalogueReady
									? `${provider} · ${model} (${t('not in the current model list')})`
									: `${provider} · ${model}`));
							}
							for (const group of routes.groups) {
								nodes.push(h('optgroup', { key: group.provider, label: group.name }, group.models.map((model) => h('option', {
									key: model.key,
									value: model.key,
								}, model.name === model.id ? model.id : `${model.name} (${model.id})`))));
							}
							return nodes;
						}

						/**
						 * Reasoning-effort choices for one model, keeping a stored effort the
						 * model no longer advertises visible so the control never shows a
						 * value other than the stored one.
						 */
						function effortOptionNodes(model, storedEffort) {
							const nodes = [
								h('option', { key: '', value: '' }, `${t('Model default')}${model?.defaultEffort === undefined ? '' : ` (${model.defaultEffort})`}`),
								...model.efforts.map((effort) => h('option', { key: effort.id, value: effort.id }, effort.name === undefined || effort.name === '' ? effort.id : `${effort.name} (${effort.id})`)),
							];
							if (storedEffort !== '' && !model.efforts.some((effort) => effort.id === storedEffort)) {
								nodes.push(h('option', { key: storedEffort, value: storedEffort }, `${storedEffort} (${t('not in the current model list')})`));
							}
							return nodes;
						}

						/**
						 * Replace the mapping one row owns, by identity rather than by a
						 * normalized key: a key that names more than one stored mapping must not
						 * cost any of them. The first edit of a draft also records the revision
						 * it was built from, which is the fence the save sends.
						 * @param row - the row being edited.
						 * @param mapping - the replacement, or null to clear the row.
						 */
						function assign(row, mapping) {
							if (draftFence === null && snapshot !== null && typeof snapshot.revision === 'number') {
								setDraftFence(snapshot.revision);
							}
							const base = current.filter((entry) => entry !== row.mapping);
							setDraft(mapping === null ? base : [...base, mapping]);
							setNotice(null);
						}

						/**
						 * Start or continue the global-default draft, remembering the revision
						 * it read so a write that landed elsewhere is refused, not overwritten.
						 * @param next - the complete selection being drafted.
						 */
						function editGlobal(next) {
							if (globalFence === null && globalSnapshot !== null && typeof globalSnapshot.revision === 'number') {
								setGlobalFence(globalSnapshot.revision);
							}
							setGlobalDraft(next);
							setGlobalNotice(null);
						}

						async function save() {
							if (form === null || busy || !writable) return;
							setBusy(true);
							setNotice(null);
							try {
								// One fence for the whole list, taken when the draft began: the
								// settings service refuses a write whose read is stale rather than
								// silently overwriting whatever landed in between. `set` cannot
								// carry a fixed revision, so the list is written as one field op.
								const accepted = await form.mutate(
									[{ op: 'set', path: ['mappings'], value: nextPayload }],
									draftFence ?? undefined,
								);
								if (accepted) {
									setDraft(null);
									setDraftFence(null);
									setNotice({ kind: 'ok', text: t('Saved') });
								} else {
									setNotice({ kind: 'error', text: t('The Host refused this configuration.') });
								}
							} catch (error) {
								setNotice({ kind: 'error', text: `${t('Failed')}: ${error instanceof Error ? error.message : String(error)}` });
							} finally {
								setBusy(false);
							}
						}

						/**
						 * Store the process-wide default model. One `mutate` carries the whole
						 * selection, so provider and model can never be applied apart, and the
						 * write rides the same settings transport (and revision fence) as the
						 * mapping list.
						 */
						async function saveGlobal() {
							if (globalForm === null || globalBusy || !globalWritable || globalStatus !== 'ready') return;
							const next = currentGlobal;
							if (next === undefined) return;
							setGlobalBusy(true);
							setGlobalNotice(null);
							try {
								const accepted = await globalForm.mutate(globalSelectionOps(next), globalFence ?? undefined);
								if (accepted) {
									setGlobalDraft(null);
									setGlobalFence(null);
									setGlobalNotice({ kind: 'ok', text: t('Saved') });
								} else {
									setGlobalNotice({ kind: 'error', text: t('The Host refused this configuration.') });
								}
							} catch (error) {
								setGlobalNotice({ kind: 'error', text: `${t('Failed')}: ${error instanceof Error ? error.message : String(error)}` });
							} finally {
								setGlobalBusy(false);
							}
						}

						function renderRow(row) {
							const mapping = row.mapping;
							const selectedKey = mapping === undefined || mapping === null ? '' : routeKey(mapping.provider, mapping.model);
							const selectedModel = routes.byKey.get(selectedKey);
							const options = modelOptionNodes(selectedKey, t('Follow the global default'));
							const efforts = selectedModel === undefined ? [] : selectedModel.efforts;
							const controls = [h('select', {
								key: 'model',
								className: 'wdm-select',
								'aria-label': t('Select a model'),
								value: selectedKey,
								// Still usable without a catalogue: the empty choice clears a mapping.
								disabled: busy || !writable,
								onChange: (event) => {
									const value = event.target.value;
									if (value === '') {
										assign(row, null);
										return;
									}
									const model = routes.byKey.get(value);
									if (model === undefined) return;
									const provider = value.slice(0, value.indexOf('\u0000'));
									const effort = pickEffort(model, mapping?.reasoningEffort);
									assign(row, mappingPayload(row.path, { provider, id: model.id }, effort));
								},
							}, options)];
							if (selectedKey !== '' && efforts.length > 0) {
								const storedEffort = typeof mapping.reasoningEffort === 'string' ? mapping.reasoningEffort : '';
								controls.push(h('select', {
									key: 'effort',
									className: 'wdm-select',
									'aria-label': t('Reasoning effort'),
									value: storedEffort,
									disabled: busy || !writable,
									onChange: (event) => {
										const value = event.target.value;
										assign(row, mappingPayload(row.path, { provider: mapping.provider, id: mapping.model }, value === '' ? undefined : value));
									},
								}, effortOptionNodes(selectedModel, storedEffort)));
							} else if (selectedKey !== '' && typeof mapping.reasoningEffort === 'string' && mapping.reasoningEffort !== '') {
								// No catalogue means no effort list to choose from, but the stored
								// value must still be visible rather than silently hidden.
								controls.push(h('span', { className: 'wdm-note', key: 'effort-readonly' }, `${t('Reasoning effort')}: ${mapping.reasoningEffort}`));
							}
							return h('div', { className: 'wdm-row', key: row.key },
								h('div', { className: 'wdm-row-head' },
									h('span', { className: 'wdm-name' }, row.title === '' ? row.path : row.title),
									row.title === '' ? null : h('span', { className: 'wdm-path' }, row.path)),
								h('div', { className: 'wdm-controls' }, controls));
						}

						const notices = [];
						if (status === 'loading') notices.push(h('span', { className: 'wdm-note', key: 'loading' }, t('Loading…')));
						if (status === 'unavailable') {
							// The bracketed facts separate "this client cannot write" from
							// "the Host never declared the namespace". `status` is the
							// snapshot field dsh 0.2.1 kept; it replaced `mode`.
							const facts = `configForms=${form === null ? 'missing' : 'ok'}; status=${snapshot === null ? 'n/a' : snapshot.status}; served=${servedText ?? 'unknown'}`;
							notices.push(h('span', { className: 'wdm-error', key: 'unavailable' }, form === null
								? t('This page needs the Harness settings service (ctx.configForms), which this client does not provide.')
								: `${t('The Host does not expose the settings namespace "local-kit". Its plugin row is loaded but declared no Config schema — usually @deepseek-ai/schemastery (or its version) could not be resolved inside the running dsh; editing cordis.patch.yml still works.')} [${facts}]`));
						}
						if (status === 'ready' && !writable) notices.push(h('span', { className: 'wdm-warn', key: 'readonly' }, t('The Host document is read-only for this page (remotes cannot write a non-loopback page).')));
						if (catalogState.status === 'error') notices.push(h('span', { className: 'wdm-warn', key: 'catalog' }, `${t('The model list could not be read; stored mappings stay editable.')}${catalogState.error === null ? '' : ` — ${catalogState.error}`}`));
						if (catalogState.status === 'ready' && catalogFailures.length > 0) {
							notices.push(h('span', { className: 'wdm-warn', key: 'catalog-failures' }, `${t('These providers did not answer their model list:')} ${catalogFailures
							.map((failure) => `${failure?.name ?? failure?.id ?? '?'} — ${failure?.message ?? '?'}`)
							.join('; ')}`));
						}
						if (notice !== null) notices.push(h('span', { className: notice.kind === 'ok' ? 'wdm-ok' : 'wdm-error', key: 'notice' }, notice.text));
						if (notice === null && dirty) notices.push(h('span', { className: 'wdm-note', key: 'dirty' }, t('Unsaved changes')));

						// The global default is a model selection like a row's, so it uses
						// the same controls; unlike a row it can never be "not set".
						const globalKey = currentGlobal === undefined ? '' : routeKey(currentGlobal.provider, currentGlobal.model);
						const globalModel = routes.byKey.get(globalKey);
						const globalEfforts = globalModel === undefined ? [] : globalModel.efforts;
						const storedGlobalEffort = typeof currentGlobal?.reasoningEffort === 'string' ? currentGlobal.reasoningEffort : '';
						const globalReady = globalStatus === 'ready';
						const globalControls = [h('select', {
							key: 'model',
							className: 'wdm-select',
							'aria-label': t('Select a model'),
							value: globalKey,
							disabled: globalBusy || !globalWritable || !globalReady,
							onChange: (event) => {
								const value = event.target.value;
								if (value === '') return;
								const model = routes.byKey.get(value);
								if (model === undefined) return;
								const provider = value.slice(0, value.indexOf('\u0000'));
								const effort = pickEffort(model, storedGlobalEffort);
								editGlobal({
									provider,
									model: model.id,
									...(typeof effort === 'string' && effort !== '' ? { reasoningEffort: effort } : {}),
								});
							},
						}, modelOptionNodes(globalKey, undefined))];
						if (globalKey !== '' && globalEfforts.length > 0) {
							globalControls.push(h('select', {
								key: 'effort',
								className: 'wdm-select',
								'aria-label': t('Reasoning effort'),
								value: storedGlobalEffort,
								disabled: globalBusy || !globalWritable || !globalReady,
								onChange: (event) => {
									const value = event.target.value;
									editGlobal({
										provider: currentGlobal.provider,
										model: currentGlobal.model,
										...(value === '' ? {} : { reasoningEffort: value }),
									});
								},
							}, effortOptionNodes(globalModel, storedGlobalEffort)));
						} else if (globalKey !== '' && storedGlobalEffort !== '') {
							globalControls.push(h('span', { className: 'wdm-note', key: 'effort-readonly' }, `${t('Reasoning effort')}: ${storedGlobalEffort}`));
						}

						const globalNotices = [];
						if (globalStatus === 'loading') globalNotices.push(h('span', { className: 'wdm-note', key: 'g-loading' }, t('Loading…')));
						if (globalStatus === 'unavailable') {
							const facts = `configForms=${globalForm === null ? 'missing' : 'ok'}; status=${globalSnapshot === null ? 'n/a' : globalSnapshot.status}; served=${servedText ?? 'unknown'}`;
							globalNotices.push(h('span', { className: 'wdm-error', key: 'g-unavailable' }, globalForm === null
								? t('This page needs the Harness settings service (ctx.configForms), which this client does not provide.')
								: `${t('The Host does not expose the settings namespace "agent-default-model", so the global default is only shown here.')} [${facts}]`));
						}
						if (globalStatus === 'ready' && !globalWritable) globalNotices.push(h('span', { className: 'wdm-warn', key: 'g-readonly' }, t('The Host document is read-only for this page (remotes cannot write a non-loopback page).')));
						if (globalNotice !== null) globalNotices.push(h('span', { className: globalNotice.kind === 'ok' ? 'wdm-ok' : 'wdm-error', key: 'g-notice' }, globalNotice.text));
						else if (globalDirty) globalNotices.push(h('span', { className: 'wdm-note', key: 'g-dirty' }, t('Unsaved changes')));

						return h('div', { className: 'wdm-root' },
							h('style', null, CSS),
							h('div', { className: 'wdm-head' },
								h('h3', null, t('Workspace models')),
								h('p', { className: 'wdm-desc' }, t('New Sessions in a listed directory start on that model instead of the global default. The longest matching directory wins, so a parent directory covers everything beneath it.'))),
							h('div', { className: 'wdm-row' },
								h('div', { className: 'wdm-row-head' },
									h('span', { className: 'wdm-name' }, t('Global default')),
									h('span', { className: 'wdm-path' }, t('New Sessions in a directory without its own mapping start on this model.')),
									h('span', { className: 'wdm-path' }, t('Rows below still override this for their own directories.'))),
								h('div', { className: 'wdm-controls' }, globalControls),
								h('div', { className: 'wdm-foot' },
									h('button', {
										type: 'button',
										className: 'wdm-btn wdm-btn-primary',
										disabled: globalBusy || !globalWritable || !globalReady || !globalDirty,
										onClick: () => saveGlobal(),
									}, t('Save global default')),
									...globalNotices)),
							rows.length === 0
								? h('div', { className: 'wdm-note' }, t('No workspaces yet. Open a workspace from the sidebar first.'))
								: h('div', { className: 'wdm-rows' }, rows.map(renderRow)),
							h('div', { className: 'wdm-foot' },
								h('button', {
									type: 'button',
									className: 'wdm-btn wdm-btn-primary',
									disabled: busy || !writable || !dirty,
									onClick: () => { void save(); },
								}, t('Save')),
								h('button', {
									type: 'button',
									className: 'wdm-btn',
									disabled: catalogState.status === 'loading',
									onClick: catalogState.reload,
								}, t('Reload model list')),
								...notices));
					}

					ctx.slots.inject('settings.section', () => ctx.slots.register({
						name: 'settings.section',
						id: NS,
						order: 25,
						label: () => t('Workspace models'),
					}, Section));
				},
			};
		})();

		return {
			// `slots` and `locale` serve both features; the pill also needs the
			// Session event window. A composition without `sessions` still loads
			// this module for the Settings page, and the pill stays hidden.
			inject: ['slots', 'sessions', 'locale'],
			apply(ctx) {
				// The Settings section must be the LAST slot registered: the offline
				// probe keeps the newest registration and mounts that element.
				for (const [feature, mount] of [['turn stats', turnStats], ['workspace models', workspaceModels]]) {
					try {
						mount.apply(ctx);
					} catch (error) {
						// One failing half must not take the other's UI down with it.
						console.warn(`local-kit: ${feature} not applied`, error);
					}
				}
			},
			/**
			 * Test seams: the newest-Turn fold and its formatters, so
			 * `test/fold.mjs` exercises the figures without a browser.
			 */
			internals: turnStats.internals,
		};
	},
});
