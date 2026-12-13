/**
 * Local kit Host half: per-workspace default model for newly created Sessions,
 * plus the Config namespace the bundle's Settings page edits.
 *
 * Most of this module is the policy that used to ship alone as
 * `dsh-workspace-default-model`; the client half of this bundle also renders the
 * newest-Turn statistics pill, which needs no Host code.
 *
 * For a fresh top-level Session whose recorded directory is owned by a
 * configured mapping it:
 *
 * 1. resolves the mapped route through `ctx.llm.resolveCallConfig` — the same
 *    validation the Web model picker performs — and records it as the Session's
 *    own selection, so the picker shows it immediately and it survives as
 *    durable Session intent;
 * 2. makes the next step's route follow that selection. Which call does that
 *    depends on the Host: 0.2.2 gave the Agent an owned selection
 *    (`agent.model.select`), and the step preparation now reads it back itself,
 *    so recording it is enough. Before that API existed the recorded selection
 *    alone did not steer the first request, so this module also replaced the
 *    route from a **prepended** `agent/request` listener.
 *
 * The listener is installed either way but rewrites nothing on a Host that has
 * `agent.model.select`: there the request's route is fixed before the
 * `agent/request` waterfall runs, and a listener that changed it made the step
 * throw ("use agent.model.select() before step preparation"). Only the legacy
 * path still carries a promise for it to honour.
 *
 * After the first request the logged request header carries the mapped route, so
 * later steps, resumes, and forks keep it without help. A manual model switch in
 * the Session wins over the mapping.
 *
 * The mapping list is the bundle's own Config namespace (`local-kit`), so the
 * Web settings page (`./client`, section id `local-kit`) reads and writes the
 * very array this module applies; a page write lands in the profile's
 * `cordis.patch.yml` override for this row and the Loader hot-applies it.
 *
 * The bundle imports no Harness package: a `link:`-installed workspace bundle
 * resolves its imports from the workspace, not from the profile, so a plain
 * `import z from '@deepseek-ai/schemastery'` would fail to load here.
 * `@deepseek-ai/schemastery` is therefore resolved at load time through
 * `createRequire` against the running dsh installation, the profile, or a
 * sibling profile, and the Config is declared only when that succeeds — the
 * mapping policy itself never needs it.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { findMapping, normalizeMappings, sameRoute, sameSelection } from './match.js';

export const name = 'local-kit';
export const inject = ['agentDefaultModel', 'llm', 'sessionProjections'];

/**
 * Add the desktop application's managed version trees, newest install first.
 * The application records its data directory in `<APPDATA>/DSH/settings.json`
 * and installs every dsh under `<dataDir>/versions/<version>`, so that tree is
 * the only dsh on a machine that never ran a global npm install. Nothing here
 * is specific to one machine: an absent or unreadable file just drops the
 * candidate.
 * @param add - receives each candidate base, best first.
 */
function addDesktopVersions(add) {
	const appData = process.env.APPDATA;
	if (typeof appData !== 'string' || appData === '') return;
	const root = join(appData, 'DSH');
	let dataDir = join(root, 'data');
	try {
		const settings = JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8'));
		if (typeof settings?.dataDir === 'string' && settings.dataDir !== '') dataDir = settings.dataDir;
	} catch {
		// No readable settings file just keeps the default data directory.
	}
	const versions = join(dataDir, 'versions');
	try {
		if (!existsSync(versions)) return;
		const trees = [];
		for (const name of readdirSync(versions)) {
			try {
				trees.push({ name, at: statSync(join(versions, name)).mtimeMs });
			} catch {
				// A version tree that cannot be stat'ed is simply skipped.
			}
		}
		trees.sort((left, right) => right.at - left.at);
		for (const tree of trees) add(join(versions, tree.name, 'node_modules', '@deepseek-ai', 'dsh', 'package.json'));
	} catch {
		// A missing or unreadable versions directory just skips this candidate.
	}
}

/**
 * Every place a resolvable `@deepseek-ai/schemastery` may sit, best first. The
 * harness process itself does NOT carry `DSH_PROFILE_DIR` — the composition
 * injects that into shell calls — so the running dsh entry and the profile
 * layout are what actually locate the package.
 * @returns candidate `package.json` paths to resolve from.
 */
function schemasteryBases() {
	const bases = [];
	const add = (base) => {
		if (typeof base === 'string' && base !== '' && !bases.includes(base)) bases.push(base);
	};
	const home = process.env.DSH_HOME
		?? (typeof process.env.USERPROFILE === 'string' ? join(process.env.USERPROFILE, '.dsh') : undefined);
	if (typeof process.env.DSH_PROFILE_DIR === 'string') add(join(process.env.DSH_PROFILE_DIR, 'package.json'));
	if (typeof process.env.DSH_PROFILE === 'string' && home !== undefined) {
		add(join(home, 'profiles', process.env.DSH_PROFILE, 'package.json'));
	}
	// The running dsh entry resolves its own dependencies, whatever launched it:
	// a global npm install, pnpm, npx, or the desktop application.
	for (const arg of process.argv.slice(1)) {
		if (typeof arg === 'string' && /\.(?:mjs|cjs|js)$/i.test(arg)) add(arg);
	}
	add(process.argv[1]);
	if (typeof process.env.APPDATA === 'string') {
		add(join(process.env.APPDATA, 'npm', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'));
	}
	addDesktopVersions(add);
	if (home !== undefined) {
		const profiles = join(home, 'profiles');
		try {
			if (existsSync(profiles)) for (const name of readdirSync(profiles)) add(join(profiles, name, 'package.json'));
		} catch {
			// A missing or unreadable profiles directory just skips this candidate.
		}
	}
	add(join(process.cwd(), 'package.json'));
	return bases;
}

/**
 * Resolve `@deepseek-ai/schemastery` so this bundle can declare a Config. A
 * `link:`-installed bundle resolves imports from the workspace, never from the
 * profile, so this is the only way to get a schema the settings service accepts.
 * @returns the schemastery module and the base that answered it, or undefined.
 */
function loadSchemastery() {
	for (const base of schemasteryBases()) {
		try {
			const required = createRequire(base)('@deepseek-ai/schemastery');
			const candidate = required?.default ?? required;
			if (candidate !== undefined && candidate !== null && typeof candidate.object === 'function') {
				return { schema: candidate, base };
			}
		} catch {
			// Try the next candidate; the mapping policy runs without a Config either way.
		}
	}
	return undefined;
}

const schemastery = loadSchemastery();

/**
 * The mapping list as live Config. `mappings` is volatile so the settings
 * service may write it and the Loader applies the change without a remount.
 * Absent when schemastery cannot be resolved: the policy still reads the
 * deployment's `cordis.patch.yml` value, but no settings page can edit it.
 */
export const Config = schemastery === undefined ? undefined : schemastery.schema.object({
	mappings: schemastery.schema.array(schemastery.schema.object({
		path: schemastery.schema.string().description('Workspace directory; the longest matching prefix wins.').required(),
		provider: schemastery.schema.string().description('Registered provider route.').required(),
		model: schemastery.schema.string().description('Provider-owned model id.').required(),
		reasoningEffort: schemastery.schema.string().description('Optional reasoning effort; the model default when omitted.'),
	})).description('Per-workspace default model for new Sessions.').default([]).volatile(),
});

/**
 * The route this plugin promised one Session, keyed by that Session object.
 * Populated at creation and dropped once the Session's first request header is
 * logged, so a Session never carries plugin state past the decision.
 */
const promised = new WeakMap();

/**
 * Read the configured mapping list from a resolved Config. A volatile field
 * arrives as a live reference, and `apply` is not re-run when it changes, so
 * every decision reads the current value rather than a captured snapshot.
 * @param config - the plugin's resolved Config.
 * @returns the raw mapping entries, in configured order.
 */
function configMappings(config) {
	const field = config?.mappings;
	const value = field !== null
		&& typeof field === 'object'
		&& !Array.isArray(field)
		&& typeof field.get === 'function'
		? field.get()
		: field;
	return Array.isArray(value) ? value : [];
}

/**
 * Whether a resolve failure is the adapter refusing one reasoning effort — the
 * only failure this plugin may retry without the effort. Any other error (an
 * unknown route, a transient capability lookup) is the real answer and must not
 * be reported as an effort problem or cost the request its effort.
 * @param error - the thrown value.
 * @returns whether the effort is what the adapter refused.
 */
function isUnsupportedEffort(error) {
	return error !== null && typeof error === 'object' && error.code === 'UNSUPPORTED_REASONING_EFFORT';
}

/**
 * Whether this agent event is a fresh top-level conversation: not a resume, a
 * cleared or compacted Session, a fork seed, or a subagent child.
 * @param agent - the entered agent.
 * @param source - why the Session lifecycle began.
 * @returns whether the workspace mapping may decide this Session's model.
 */
function isFreshTopLevelSession(agent, source) {
	if (source !== 'startup') return false;
	const header = agent.session.header;
	if (header.cwd === undefined) return false;
	if (header.parentSession !== undefined) return false;
	if (header.isSeeded === true || header.origin === 'subagent') return false;
	return true;
}

/**
 * Install the per-workspace default-model policy.
 * @param ctx - the plugin's context.
 * @param config - the deployment's mapping list.
 */
export function apply(ctx, config) {
	ctx.logger.info('local-kit: active; workspace mappings are Config and are editable in Settings');

	// A custom client page owns this namespace's presentation, so the settings
	// service must not offer a schema-generated page beside it. The child runs
	// only in compositions that mount Settings; the policy works without it.
	const owner = ctx.fiber;
	ctx.inject(['settings'], (settingsCtx) => {
		settingsCtx.effect(() => {
			try {
				return settingsCtx.settings.configure({ auto: false }, owner);
			} catch (error) {
				settingsCtx.logger.warn(`local-kit: settings page policy not registered: ${String(error)}`);
				return undefined;
			}
		});
	});
	if (Config === undefined) {
		ctx.logger.warn('local-kit: @deepseek-ai/schemastery was not resolvable, so the Settings page cannot read or write these mappings; editing the profile cordis.patch.yml keeps working');
	} else {
		ctx.logger.info(`local-kit: Config schema resolved through ${schemastery.base}`);
	}

	/** Resolve one mapping through the composition's own model resolution. */
	async function resolveSelection(mapping) {
		try {
			const resolved = await ctx.llm.resolveCallConfig({
				provider: mapping.provider,
				model: mapping.model,
				...(mapping.reasoningEffort === undefined ? {} : { reasoningEffort: mapping.reasoningEffort }),
			});
			return {
				provider: resolved.provider,
				model: resolved.model,
				...(resolved.reasoningEffort === undefined ? {} : { reasoningEffort: String(resolved.reasoningEffort) }),
			};
		} catch (error) {
			if (mapping.reasoningEffort === undefined || !isUnsupportedEffort(error)) throw error;
			// An unsupported effort must not cost the workspace its model: the
			// route is what the mapping promised, the effort was an extra. Any other
			// failure is not about the effort, so it is not papered over here.
			ctx.logger.warn(`local-kit: ${mapping.rawPath} rejects reasoning effort "${mapping.reasoningEffort}" for ${mapping.provider}/${mapping.model}; using the model default instead (${String(error)})`);
			const resolved = await ctx.llm.resolveCallConfig({ provider: mapping.provider, model: mapping.model });
			return {
				provider: resolved.provider,
				model: resolved.model,
				...(resolved.reasoningEffort === undefined ? {} : { reasoningEffort: String(resolved.reasoningEffort) }),
			};
		}
	}

	/**
	 * Read one Session's recorded model choice through the projection registry.
	 *
	 * `sessionProjections.getProjections(session, keys)` is the registry's
	 * current read — dsh 0.2.3-alpha.4 renamed it from `snapshot`, which still
	 * resolves as a deprecated alias: it returns the requested unit's
	 * client-visible view, and the `modelSelection` view is `{lastUsed, next}`
	 * with `next = pending ?? lastUsed` — the very value this plugin decides on.
	 * The registry-level `stateOf(session, key)` this module used before is
	 * deprecated and logs one warning per key, so it remains only as a fallback
	 * for a Host whose registry predates both reads.
	 * @param ctx - Context carrying the `sessionProjections` registry.
	 * @param session - Session whose recorded selection is read.
	 * @returns the recorded selection, `null` when none is recorded, or
	 *   `undefined` when no `modelSelection` unit is registered.
	 */
	function recordedSelection(ctx, session) {
		const projections = ctx.sessionProjections;
		const read = typeof projections.getProjections === 'function'
			? projections.getProjections(session, ['modelSelection'])
			: typeof projections.snapshot === 'function'
				? projections.snapshot(session, ['modelSelection'])
				: undefined;
		if (read !== undefined) {
			const view = read?.values?.modelSelection;
			return view === undefined ? undefined : view.next;
		}
		const state = projections.stateOf(session, 'modelSelection');
		return state === undefined ? undefined : (state.pending ?? state.lastUsed);
	}

	ctx.on('agent/created', async ({ agent, source }) => {
		try {
			if (!isFreshTopLevelSession(agent, source)) return;
			const entries = configMappings(config);
			const mappings = normalizeMappings(entries);
			if (entries.length !== mappings.length) {
				ctx.logger.warn(`local-kit: ignored ${entries.length - mappings.length} incomplete mapping entr${entries.length - mappings.length === 1 ? 'y' : 'ies'}; each needs a path, provider, and model`);
			}
			if (mappings.length === 0) return;
			const { session } = agent;
			if (session.requestHeader() !== undefined) return;
			const recorded = recordedSelection(ctx, session);
			if (recorded !== undefined && recorded !== null) return;
			const mapping = findMapping(mappings, session.header.cwd);
			if (mapping === undefined) return;
			const deployment = ctx.agentDefaultModel.currentSelection();
			// A creator that named a complete, different route keeps it (webhook, SDK
			// and ACP callers). A creator that named nothing at all is not a competing
			// choice — `AgentOptions.provider`/`model` are optional and an ACP caller
			// without them passes `{}` — so the mapping still decides.
			const named = agent.options ?? {};
			if (named.provider !== undefined && named.model !== undefined && !sameRoute(named, deployment)) return;
			// A creator that also named an effort made that choice explicitly: the
			// mapping still owns the route, but the caller's effort is what gets
			// resolved (and therefore validated) instead of the mapping's.
			const wanted = named.reasoningEffort === undefined
				? mapping
				: { ...mapping, reasoningEffort: String(named.reasoningEffort) };
			if (sameRoute(wanted, deployment) && wanted.reasoningEffort === undefined) return;
			const selection = await resolveSelection(wanted);
			if (sameRoute(selection, deployment) && selection.reasoningEffort === undefined) return;
			// Harness 0.2.2+ owns this choice on the Agent: `agent.model.select`
			// records the same `model/selection` event, but the step preparation
			// then reads it back, so the first request needs no listener to
			// rewrite its route. Older Hosts have no such API; there the recorded
			// event alone leaves the request on the deployment default, and the
			// promise below is what the `agent/request` listener acts on.
			const selects = typeof agent.model?.select === 'function';
			if (selects) agent.model.select(selection);
			else {
				session.append('model/selection', selection);
				promised.set(session, selection);
			}
			ctx.logger.info(`local-kit: ${mapping.rawPath} starts new Sessions on ${selection.provider}/${selection.model}${selection.reasoningEffort === undefined ? '' : ` (${selection.reasoningEffort})`}${selects ? '' : ' via agent/request'}`);
		} catch (error) {
			ctx.logger.warn(`local-kit: no workspace model applied for "${agent.session.header.cwd ?? 'unknown'}": ${String(error)}`);
		}
	});

	// Legacy Hosts only (no `agent.model.select`): the entry point's own selection
	// hook is registered during factory setup and rewrites the resolved config
	// after its inner listeners, so the outermost listener is the only one that
	// can still replace the route. It acts only on the promise the legacy path
	// left behind, so on 0.2.2+ — where the route is fixed before this waterfall
	// runs and proposing another one fails the step — it returns unchanged.
	ctx.on('agent/request', async ({ agent }, next) => {
		const resolved = await next();
		const selection = promised.get(agent.session);
		if (selection === undefined) return resolved;
		try {
			if (agent.session.requestHeader() !== undefined) {
				promised.delete(agent.session);
				return resolved;
			}
			const recorded = recordedSelection(ctx, agent.session) ?? null;
			if (recorded !== null && !sameSelection(recorded, selection)) {
				// A manual model switch in this Session owns the route from here on.
				promised.delete(agent.session);
				return resolved;
			}
			const { reasoningEffort: _inheritedEffort, ...withoutInheritedEffort } = resolved;
			return {
				...withoutInheritedEffort,
				provider: selection.provider,
				model: selection.model,
				...(selection.reasoningEffort === undefined ? {} : { reasoningEffort: selection.reasoningEffort }),
			};
		} catch (error) {
			ctx.logger.warn(`local-kit: kept the resolved route: ${String(error)}`);
			return resolved;
		}
	}, { prepend: true });
}
