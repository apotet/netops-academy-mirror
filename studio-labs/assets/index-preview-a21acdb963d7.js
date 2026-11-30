import { n as __toESM } from "./rolldown-runtime-CO0Nlsmt.js";
import { A as require_react, C as CodeXml, D as CircleCheck, E as CircleQuestionMark, O as CircleAlert, S as FolderTree, T as Circle, _ as Maximize2, a as Terminal, b as GitBranch, c as ShieldCheck, d as RotateCcw, f as Plus, g as Minimize2, h as Moon, i as Trash2, k as ArrowRight, l as ShieldAlert, m as Network, n as Unplug, o as Sun, p as Play, r as TriangleAlert, s as Shield, t as Wifi, u as Server, v as Layers, w as Cloud, x as Funnel, y as GitMerge } from "./icons-C4K6E7cm.js";
import { n as require_client, t as require_jsx_runtime } from "./vendor-react-R7CbiS2k.js";
// \0vite/modulepreload-polyfill.js
(function polyfill() {
	const relList = document.createElement("link").relList;
	if (relList && relList.supports && relList.supports("modulepreload")) return;
	for (const link of document.querySelectorAll("link[rel=\"modulepreload\"]")) processPreload(link);
	new MutationObserver((mutations) => {
		for (const mutation of mutations) {
			if (mutation.type !== "childList") continue;
			for (const node of mutation.addedNodes) if (node.tagName === "LINK" && node.rel === "modulepreload") processPreload(node);
		}
	}).observe(document, {
		childList: true,
		subtree: true
	});
	function getFetchOpts(link) {
		const fetchOpts = {};
		if (link.integrity) fetchOpts.integrity = link.integrity;
		if (link.referrerPolicy) fetchOpts.referrerPolicy = link.referrerPolicy;
		if (link.crossOrigin === "use-credentials") fetchOpts.credentials = "include";
		else if (link.crossOrigin === "anonymous") fetchOpts.credentials = "omit";
		else fetchOpts.credentials = "same-origin";
		return fetchOpts;
	}
	function processPreload(link) {
		if (link.ep) return;
		link.ep = true;
		const fetchOpts = getFetchOpts(link);
		fetch(link.href, fetchOpts);
	}
})();
// src/index.css
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_client = /* @__PURE__ */ __toESM(require_client(), 1);
// src/labs-workbench/core/labCoreContract.ts
var STUDIO_PRACTICE_RECEIPT_SCOPE = "netops-academy-workbench20-receipts-v1:";
var refKey = (ref) => `${ref.id}.${ref.revision}`;
function receiptStorageKey(rec) {
	return `${STUDIO_PRACTICE_RECEIPT_SCOPE}r:${[
		rec.scenario,
		rec.practice,
		rec.adapter,
		rec.topology
	].map(refKey).join(":")}:${rec.attemptId}:${rec.resetIndex}`;
}
function measureJsonStateBudget(value) {
	let nodes = 0;
	let maxDepth = 0;
	function visit(item, depth) {
		nodes += 1;
		if (depth > maxDepth) maxDepth = depth;
		if (nodes > 8192 || depth > 20) return;
		if (Array.isArray(item)) for (const child of item) visit(child, depth + 1);
		else if (item && typeof item === "object") for (const child of Object.values(item)) visit(child, depth + 1);
	}
	visit(value, 0);
	return {
		nodes,
		maxDepth,
		withinCoreLimit: nodes <= 4096 && maxDepth <= 12
	};
}
function savePracticeReceipt(obs) {
	if (!obs.passed || obs.goalIds.length === 0) return { ok: false };
	const record = {
		schema: 1,
		kind: "practice-receipt",
		execution: "simulation",
		outcome: "passed",
		credit: "none",
		attemptId: obs.attemptId,
		resetIndex: obs.resetIndex,
		scenario: obs.scenarioRef,
		practice: obs.practiceRef,
		adapter: obs.adapterRef,
		topology: obs.topologyRef,
		goalIds: [...obs.goalIds]
	};
	try {
		const key = receiptStorageKey(record);
		window.localStorage.setItem(key, JSON.stringify(record));
		return {
			ok: true,
			key
		};
	} catch {
		return { ok: false };
	}
}
function listPracticeReceipts() {
	const results = [];
	try {
		for (let i = 0; i < window.localStorage.length; i += 1) {
			const key = window.localStorage.key(i);
			if (!key || !key.startsWith(`netops-academy-workbench20-receipts-v1:r:`)) continue;
			const raw = window.localStorage.getItem(key);
			if (!raw) continue;
			const parsed = JSON.parse(raw);
			if (parsed?.schema === 1 && parsed?.kind === "practice-receipt" && parsed?.credit === "none") results.push(parsed);
		}
	} catch {
		return [];
	}
	return results;
}
function createAttemptId(prefix) {
	const rand = Math.random().toString(36).slice(2, 8);
	return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
// src/cli-lab/engine/CommandResolution.ts
/** Enter and TAB give an exact keyword precedence over longer prefixes. */
function matchingKeywords(keywords, token) {
	const partial = token.toLowerCase();
	return keywords.includes(partial) ? [partial] : keywords.filter((k) => k.startsWith(partial));
}
/** Session commands must not be offered or accepted through do. */
var DO_FORBIDDEN_IDS = /* @__PURE__ */ new Set([
	"cisco.reload_simulated",
	"cisco.disable",
	"cisco.exit",
	"cisco.end",
	"cisco.configure_terminal"
]);
var DO_FORBIDDEN_REASON = "% Command not available through do in configuration mode";
function completedForbiddenDo(specs, words, privilege) {
	const blocked = specs.filter((s) => DO_FORBIDDEN_IDS.has(s.id));
	if (!blocked.length || !words.length) return false;
	const resolved = resolveKeywords(blocked, words, "privileged", privilege);
	if (resolved.ambiguous || resolved.candidates.length !== 1) return false;
	const spec = resolved.candidates[0];
	return spec.match.length === words.length && spec.match.every((keyword, i) => keyword === resolved.tokens[i]);
}
/** Resolve a completed 'do' prefix with the same mode/privilege rules as Enter. */
function commandContext(specs, words, mode, privilege) {
	const leading = resolveKeywords(specs, words.slice(0, 1), mode, privilege);
	const delegated = words.length > 0 && !leading.ambiguous && leading.tokens[0] === "do" && leading.candidates.some((s) => s.match.length === 1 && s.match[0] === "do");
	return {
		delegated,
		specs: delegated ? specs.filter((s) => s.match[0] !== "do") : specs,
		words: delegated ? words.slice(1) : words,
		mode: delegated ? "privileged" : mode,
		privilege: delegated ? 15 : privilege
	};
}
/**
* Resolve IOS-like abbreviations against registered executable command paths.
* A keyword may be abbreviated only when it identifies one keyword at its
* position in the current mode. Exact keywords take precedence over prefixes.
* Arguments (interfaces, VLANs, hostnames...) are never abbreviated here.
*/
function resolveKeywords(specs, words, mode, privilege) {
	let candidates = specs.filter((s) => s.modes.includes(mode) && (s.minPrivilege ?? 0) <= privilege);
	const tokens = [...words];
	for (let i = 0; i < words.length; i++) {
		const token = words[i].toLowerCase();
		const keywords = Array.from(new Set(candidates.filter((s) => s.match.length > i).map((s) => s.match[i])));
		if (!keywords.length) break;
		const matching = matchingKeywords(keywords, token);
		if (!matching.length) break;
		if (matching.length > 1) return {
			tokens,
			candidates: [],
			ambiguous: matching.sort()
		};
		tokens[i] = matching[0];
		candidates = candidates.filter((s) => s.match.length <= i || s.match[i] === matching[0]);
	}
	return {
		tokens,
		candidates
	};
}
/** Walk the registered keyword paths and typed suffixes without invoking handlers. */
function inspectCommand(specs, words, mode, privilege, device) {
	const context = commandContext(specs, words, mode, privilege);
	if (context.delegated && completedForbiddenDo(context.specs, context.words, context.privilege)) return {
		status: "invalid",
		tokens: ["do", ...context.words],
		next: [],
		invalidReason: DO_FORBIDDEN_REASON
	};
	let branches = (context.delegated ? context.specs.filter((s) => !DO_FORBIDDEN_IDS.has(s.id)) : context.specs).filter((s) => s.modes.includes(context.mode) && (s.minPrivilege ?? 0) <= context.privilege && (!s.available || !!device && s.available(device))).flatMap((spec) => (spec.arguments ?? [[]]).map((args) => ({
		spec,
		path: [...spec.match.map((keyword) => ({ keyword })), ...args]
	})));
	const tokens = [...context.words];
	const at = (path, index) => {
		const last = path[path.length - 1];
		return path[index] ?? (last && "rest" in last && last.rest ? last : void 0);
	};
	for (let i = 0; i < tokens.length; i++) {
		const matching = matchingKeywords([...new Set(branches.flatMap((b) => {
			const node = at(b.path, i);
			return node && "keyword" in node ? [node.keyword] : [];
		}))], tokens[i]);
		if (matching.length > 1) return {
			status: "ambiguous",
			tokens: words,
			ambiguous: matching.sort(),
			next: []
		};
		if (matching.length === 1) {
			tokens[i] = matching[0];
			branches = branches.filter((b) => {
				const node = at(b.path, i);
				return node && "keyword" in node && node.keyword === matching[0];
			});
		} else {
			const messages = /* @__PURE__ */ new Set();
			branches = branches.filter((b) => {
				const node = at(b.path, i);
				if (!node || !("validate" in node)) return false;
				const valid = node.validate(tokens[i], device, tokens.slice(0, i));
				if (!valid && node.invalidMessage) messages.add(node.invalidMessage);
				return valid;
			});
			if (!branches.length && messages.size === 1) return {
				status: "invalid",
				tokens: words,
				next: [],
				invalidReason: [...messages][0]
			};
		}
		if (!branches.length) return {
			status: "invalid",
			tokens: words,
			next: []
		};
	}
	const complete = branches.filter((b) => b.path.length <= tokens.length).sort((a, b) => b.spec.match.length - a.spec.match.length)[0];
	const next = branches.flatMap((b) => {
		const node = at(b.path, tokens.length);
		return node ? [node] : [];
	});
	const outer = context.delegated ? specs.find((s) => s.match.length === 1 && s.match[0] === "do") : void 0;
	return {
		status: complete ? "complete" : branches.length ? "incomplete" : "invalid",
		tokens: context.delegated ? ["do", ...tokens] : tokens,
		spec: complete ? outer ?? complete.spec : void 0,
		next
	};
}
function commandFor(specs, words, mode, privilege, device) {
	return inspectCommand(specs, words, mode, privilege, device);
}
// src/cli-lab/engine/ContextualHelp.ts
/**
* Cisco-like contextual CLI help. The tree is built from executable command specs
* (not from scenario hints), so unsupported keywords never appear.
* Output is a lab approximation, not an IOS command reference.
*/
var keywordDescriptions = {
	access: "Access-port characteristics",
	add: "Add VLANs without replacing the current allowed list",
	all: "Permit all VLANs (1-4094)",
	address: "Configure IPv4 address",
	allowed: "Set permitted trunk VLANs",
	brief: "Brief summary",
	configure: "Enter configuration mode",
	copy: "Copy running configuration",
	cost: "CST port path cost (lab range 1-65535)",
	"port-priority": "CST port priority (0-240, step 16)",
	priority: "Common tree priority (0-61440, step 4096)",
	disable: "Leave privileged EXEC",
	do: "Run EXEC command from configuration mode",
	enable: "Enter privileged EXEC",
	end: "Leave configuration mode",
	exit: "Exit current mode",
	hostname: "Set device hostname",
	interface: "Select or inspect an interface",
	interfaces: "Interface information",
	ip: "IP-related commands",
	memory: "Save configuration",
	mode: "Select switchport mode",
	name: "Set VLAN name",
	no: "Negate a command",
	none: "Permit no VLANs on this trunk",
	ping: "Check modeled SVI IPv4 reachability",
	reload: "Simulated device reload",
	remove: "Remove VLANs from the current allowed list",
	route: "Static routes / route display",
	"running-config": "Current configuration",
	show: "Show device information",
	"spanning-tree": "Converged IEEE 802.1D common spanning tree (CST)",
	shutdown: "Administratively disable interface",
	startup: "Startup configuration",
	"startup-config": "Saved startup configuration",
	status: "Interface status summary",
	switchport: "Layer 2 switching configuration",
	terminal: "Configure from terminal",
	trunk: "Trunk-port characteristics",
	vlan: "VLAN configuration or display",
	vlans: "VLAN selection",
	write: "Write configuration"
};
function format(items) {
	if (!items.size) return "% Unrecognized command at this position (CLI Lab subset).";
	return [...items].sort(([a], [b]) => a.localeCompare(b)).map(([key, label]) => `  ${key.padEnd(22)} ${label}`).join("\n");
}
function contextualHelp(commands, device, line) {
	const raw = line.slice(0, -1);
	const spaceBeforeQuestion = /\s$/.test(raw);
	const completed = raw.trim() ? raw.trim().split(/\s+/) : [];
	const partial = spaceBeforeQuestion ? "" : (completed.pop() ?? "").toLowerCase();
	const parsed = inspectCommand(commands, completed, device.modeCtx.mode, device.privilege, device);
	const items = /* @__PURE__ */ new Map();
	if (parsed.ambiguous) {
		for (const word of parsed.ambiguous) items.set(word, keywordDescriptions[word] ?? "CLI keyword");
		return format(items);
	}
	if (parsed.status === "invalid") return parsed.invalidReason ?? format(items);
	for (const node of parsed.next) if ("keyword" in node) {
		const keyword = node.keyword;
		if (keyword.startsWith(partial)) items.set(keyword, node.description ?? keywordDescriptions[keyword] ?? "CLI keyword");
	} else if (!partial || node.validate(partial, device, parsed.tokens)) items.set(node.name, node.description);
	if (!partial && parsed.status === "complete") items.set("<cr>", "Execute command");
	const output = format(items);
	if (!spaceBeforeQuestion && partial && items.has(partial)) {
		if (inspectCommand(commands, [...completed, partial], device.modeCtx.mode, device.privilege, device).next.length) return output + "\n\n  Подсказка: для списка подкоманд добавьте пробел перед ?: " + [...completed, partial].join(" ") + " ?";
	}
	return output;
}
// src/cli-lab/engine/ConfigPersistence.ts
function configInterfaces(interfaces) {
	return Object.fromEntries(Object.entries(interfaces).map(([name, { operUp: _legacy, ...config }]) => [name, config]));
}
/** Lab-only configuration snapshot; runtime, mode/privilege and links are not saved. */
function snapshotConfig(device) {
	return structuredClone({
		...device.stp !== void 0 ? { stp: device.stp } : {},
		hostname: device.hostname,
		interfaces: configInterfaces(device.interfaces),
		vlans: device.vlans,
		routes: device.routes
	});
}
function initializeStartupConfigs(state) {
	const next = structuredClone(state);
	for (const device of Object.values(next.devices)) {
		device.interfaces = configInterfaces(device.interfaces);
		device.startupConfig = snapshotConfig(device.startupConfig ?? device);
	}
	return next;
}
function hasUnsavedChanges(device) {
	return !device.startupConfig || JSON.stringify(snapshotConfig(device)) !== JSON.stringify(snapshotConfig(device.startupConfig));
}
function saveStartup(device) {
	device.startupConfig = snapshotConfig(device);
}
function reloadFromStartup(device) {
	if (!device.startupConfig) throw new Error("Startup configuration not initialized");
	const saved = snapshotConfig(device.startupConfig);
	device.startupConfig = saved;
	if (saved.stp === void 0) delete device.stp;
	else device.stp = structuredClone(saved.stp);
	device.hostname = saved.hostname;
	device.interfaces = structuredClone(saved.interfaces);
	device.vlans = structuredClone(saved.vlans);
	device.routes = structuredClone(saved.routes);
	device.modeCtx = { mode: "exec" };
	device.privilege = 0;
}
// src/cli-lab/engine/VlanMembership.ts
/** Local VLAN membership is independent of how the peer is configured. */
function carriesLocalVlan(dev, iface, vlanId) {
	if (!iface.adminUp || !dev.vlans[vlanId]?.active) return false;
	if (iface.switchport?.mode === "access") return iface.switchport.accessVlan === vlanId;
	if (iface.switchport?.mode === "trunk") return iface.switchport.trunkAllowed === void 0 || iface.switchport.trunkAllowed.includes(vlanId);
	return false;
}
// src/cli-lab/engine/SpanningTree.ts
var cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
function compareBridgeIds(a, b) {
	return a.priority - b.priority || cmp(a.mac, b.mac);
}
function comparePortIds(a, b) {
	return a.priority - b.priority || a.number - b.number;
}
function integer(value, min, max, step, label) {
	if (!Number.isInteger(value) || value < min || value > max || value % step !== 0) throw new Error(`Invalid STP ${label}: ${value}`);
	return value;
}
/** Stable FNV-1a over UTF-8 device key; 40 hash bits plus local/unicast octet 02. */
function syntheticMac(id) {
	let hash = 14695981039346656037n;
	for (const byte of new TextEncoder().encode(id)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 1099511628211n);
	return "02:" + (hash & 1099511627775n).toString(16).padStart(10, "0").match(/../g).join(":");
}
function bridgeId$1(state, id) {
	const config = state.devices[id].stp;
	const mac = (config?.mac ?? syntheticMac(id)).toLowerCase();
	if (!/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac) || parseInt(mac.slice(0, 2), 16) & 1 || mac === "00:00:00:00:00:00") throw new Error(`Invalid STP bridge MAC: ${mac}`);
	return {
		priority: integer(config?.priority ?? 32768, 0, 61440, 4096, "bridge priority"),
		mac
	};
}
var isL2 = (port) => !!port.switchport && !/^Vlan\d+$/i.test(port.name);
function portOrder(a, b) {
	const aa = a.match(/\d+|\D+/g), bb = b.match(/\d+|\D+/g);
	for (let i = 0; i < Math.min(aa.length, bb.length); i++) {
		const d = /^\d+$/.test(aa[i]) && /^\d+$/.test(bb[i]) ? Number(aa[i]) - Number(bb[i]) : cmp(aa[i], bb[i]);
		if (d) return d;
	}
	return aa.length - bb.length || cmp(a, b);
}
function compareCandidates(a, b) {
	return compareBridgeIds(a.root, b.root) || a.cost - b.cost || compareBridgeIds(a.sender, b.sender) || comparePortIds(a.senderPort, b.senderPort) || comparePortIds(a.localPort, b.localPort);
}
/**
* Pure stable-state IEEE 802.1D priority-vector calculation on point-to-point links.
* Invalid/ambiguous topology or STP configuration throws rather than inventing a tree.
* No derived output is written to NetworkState or startup-config.
*/
function deriveSpanningTree(state, instance = { kind: "cst" }) {
	if (instance.kind !== "cst") throw new Error("Only CST is implemented");
	const bridges = {};
	const ids = Object.keys(state.devices).filter((id) => state.devices[id].stp !== void 0 || Object.values(state.devices[id].interfaces).some(isL2)).sort(cmp);
	const seenMacs = /* @__PURE__ */ new Set();
	for (const id of ids) {
		const bid = bridgeId$1(state, id);
		if (seenMacs.has(bid.mac)) throw new Error(`Duplicate STP bridge MAC: ${bid.mac}; configure unique MACs`);
		seenMacs.add(bid.mac);
		const ports = {};
		const names = Object.keys(state.devices[id].interfaces).filter((p) => isL2(state.devices[id].interfaces[p])).sort(portOrder);
		const numbers = /* @__PURE__ */ new Set();
		for (const name of names) {
			const n = state.devices[id].interfaces[name].stp?.number;
			if (n !== void 0) {
				integer(n, 1, 4095, 1, "port number");
				if (numbers.has(n)) throw new Error(`Duplicate STP port number on ${id}: ${n}`);
				numbers.add(n);
			}
		}
		let nextNumber = 1;
		for (const name of names) {
			const config = state.devices[id].interfaces[name].stp;
			while (numbers.has(nextNumber)) nextNumber++;
			const number = config?.number ?? integer(nextNumber, 1, 4095, 1, "port number");
			numbers.add(number);
			ports[name] = {
				portId: {
					priority: integer(config?.priority ?? 128, 0, 240, 16, "port priority"),
					number
				},
				pathCost: integer(config?.pathCost ?? 19, 1, 65535, 1, "path cost"),
				physicalUp: false,
				portRole: "disabled",
				portState: "blocking",
				designatedBridge: null,
				designatedPort: null
			};
		}
		bridges[id] = {
			bridgeId: bid,
			rootBridge: bid,
			rootDevice: id,
			rootPathCost: 0,
			rootPort: null,
			ports
		};
	}
	const segments = [];
	const occupied = /* @__PURE__ */ new Set();
	for (const link of state.links) {
		const a = {
			device: link.a,
			port: link.aIf
		}, b = {
			device: link.b,
			port: link.bIf
		};
		for (const ep of [a, b]) {
			if (!state.devices[ep.device]?.interfaces[ep.port]) throw new Error(`Missing link endpoint ${ep.device}/${ep.port}`);
			const key = JSON.stringify([ep.device, ep.port]);
			if (occupied.has(key)) throw new Error(`Multiple links on port ${ep.device}/${ep.port}`);
			occupied.add(key);
		}
		if (!link.up || !state.devices[a.device].interfaces[a.port].adminUp || !state.devices[b.device].interfaces[b.port].adminUp) continue;
		for (const ep of [a, b]) {
			const port = bridges[ep.device]?.ports[ep.port];
			if (port) {
				port.physicalUp = true;
				port.portRole = "designated";
				port.portState = "forwarding";
				port.designatedBridge = bridges[ep.device].bridgeId;
				port.designatedPort = port.portId;
			}
		}
		if (bridges[a.device]?.ports[a.port] && bridges[b.device]?.ports[b.port]) segments.push({
			a,
			b
		});
	}
	let paths = Object.fromEntries(ids.map((id) => [id, {
		root: bridges[id].bridgeId,
		rootDevice: id,
		cost: 0,
		sender: bridges[id].bridgeId,
		senderPort: {
			priority: 0,
			number: 0
		},
		localPort: {
			priority: 0,
			number: 0
		},
		port: null
	}]));
	for (let round = 0; round < ids.length - 1; round++) {
		const next = { ...paths };
		for (const { a, b } of segments) for (const [local, peer] of [[a, b], [b, a]]) {
			const port = bridges[local.device].ports[local.port];
			const candidate = {
				root: paths[peer.device].root,
				rootDevice: paths[peer.device].rootDevice,
				cost: paths[peer.device].cost + port.pathCost,
				sender: bridges[peer.device].bridgeId,
				senderPort: bridges[peer.device].ports[peer.port].portId,
				localPort: port.portId,
				port: local.port
			};
			if (compareCandidates(candidate, next[local.device]) < 0) next[local.device] = candidate;
		}
		paths = next;
	}
	for (const id of ids) {
		bridges[id].rootBridge = paths[id].root;
		bridges[id].rootDevice = paths[id].rootDevice;
		bridges[id].rootPathCost = paths[id].cost;
		bridges[id].rootPort = paths[id].port;
	}
	for (const { a, b } of segments) {
		const ba = bridges[a.device], bb = bridges[b.device];
		const pa = ba.ports[a.port], pb = bb.ports[b.port];
		const designated = (compareBridgeIds(ba.rootBridge, bb.rootBridge) || ba.rootPathCost - bb.rootPathCost || compareBridgeIds(ba.bridgeId, bb.bridgeId) || comparePortIds(pa.portId, pb.portId)) < 0 ? a : b;
		for (const ep of [a, b]) {
			const bridge = bridges[ep.device], port = bridge.ports[ep.port];
			port.designatedBridge = bridges[designated.device].bridgeId;
			port.designatedPort = bridges[designated.device].ports[designated.port].portId;
			port.portRole = ep === designated ? "designated" : bridge.rootPort === ep.port ? "root" : "nondesignated";
			port.portState = port.portRole === "nondesignated" ? "blocking" : "forwarding";
		}
	}
	return {
		instance: { kind: "cst" },
		bridges
	};
}
/** Local VLAN readiness, not end-to-end connectivity. tree must derive from this snapshot. */
function isStpForwarding(state, tree, device, port, vlan) {
	const dev = state.devices[device], iface = dev?.interfaces[port];
	const stp = tree.bridges[device]?.ports[port];
	return !!dev && !!iface && !!stp?.physicalUp && stp.portState === "forwarding" && carriesLocalVlan(dev, iface, vlan);
}
/** Both ends must forward the same VLAN in addition to their physical link being up. */
function isStpLinkForwarding(state, tree, link, vlan) {
	const a = state.devices[link.a]?.interfaces[link.aIf], b = state.devices[link.b]?.interfaces[link.bIf];
	return link.up && !!a && !!b && a.switchport?.mode === b.switchport?.mode && isStpForwarding(state, tree, link.a, link.aIf, vlan) && isStpForwarding(state, tree, link.b, link.bIf, vlan);
}
// src/cli-lab/engine/VlanForwarding.ts
/**
* One synchronous, read-only forwarding projection per reachability query.
* No cache: callers must derive again after any config/topology edit. Never persist it.
* CST is common to all VLANs; VLAN filters cannot elect a second tree around blocking.
*/
function deriveVlanForwarding(state) {
	const tree = deriveSpanningTree(state);
	return {
		/** Local SVI autostate deliberately does not require the peer to carry this VLAN. */
		localSviPortUp(id, vlanId) {
			const device = state.devices[id];
			return !!device && Object.keys(device.interfaces).some((port) => isStpForwarding(state, tree, id, port, vlanId));
		},
		/** Traversal requires physical and CST/VLAN readiness at both ends. */
		neighbors(id, vlanId) {
			const peers = /* @__PURE__ */ new Set();
			for (const link of state.links) {
				const peer = link.a === id ? link.b : link.b === id ? link.a : null;
				if (peer !== null && isStpLinkForwarding(state, tree, link, vlanId)) peers.add(peer);
			}
			return [...peers].sort();
		},
		/**
		* Legacy L2 goals use uncabled access ports as logical client attachment points
		* (there are no PC nodes). Preserve that config check. Any explicitly cabled
		* attachment must actually forward: a blocked ingress is not a working client.
		*/
		accessEndpointReady(id, port, vlanId) {
			const device = state.devices[id], iface = device?.interfaces[port];
			if (!device || !iface || iface.switchport?.mode !== "access" || !carriesLocalVlan(device, iface, vlanId)) return false;
			return !state.links.some((link) => link.a === id && link.aIf === port || link.b === id && link.bIf === port) || isStpForwarding(state, tree, id, port, vlanId);
		}
	};
}
/** Compatibility API; derive afresh for each standalone query. */
function localSviPortUp(state, id, vlanId) {
	return deriveVlanForwarding(state).localSviPortUp(id, vlanId);
}
// src/cli-lab/engine/VlanPath.ts
/** Configuration-level VLAN path check. Does not simulate frames, MAC learning, or ICMP. */
function checkVlanPath(state, vlanId, fromDevice, fromIf, toDevice, toIf) {
	const start = state.devices[fromDevice];
	const end = state.devices[toDevice];
	if (!start || !end) return {
		reachable: false,
		detail: "Устройство не найдено"
	};
	const forwarding = deriveVlanForwarding(state);
	for (const [device, port] of [[start, fromIf], [end, toIf]]) if (!forwarding.accessEndpointReady(device.id, port, vlanId)) return {
		reachable: false,
		detail: `${device.hostname} ${port}: access VLAN ${vlanId} не готов (VLAN/admin/link/STP forwarding)`
	};
	const visited = /* @__PURE__ */ new Set([fromDevice]);
	const queue = [fromDevice];
	while (queue.length) {
		const current = queue.shift();
		if (current === toDevice) return {
			reachable: true,
			detail: `VLAN ${vlanId} проходит между ${fromDevice} и ${toDevice} (проверка конфигурации)`
		};
		for (const peerId of forwarding.neighbors(current, vlanId)) if (!visited.has(peerId)) {
			visited.add(peerId);
			queue.push(peerId);
		}
	}
	return {
		reachable: false,
		detail: `VLAN ${vlanId}: сквозной L2-путь не подтверждён. Проверьте VLAN на портах, allowed list, STP forwarding и оба конца линка`
	};
}
// src/cli-lab/engine/SviIpv4Reachability.ts
/**
* Configuration-level, converged CST-aware reachability model. It distinguishes an owned address,
* an unambiguous remote SVI path and duplicate ownership. No ICMP/ARP packets.
*/
function toInt$1(address) {
	return address.split(".").reduce((n, octet) => (n << 8 | Number(octet)) >>> 0, 0);
}
function sameSubnet$1(a, b, prefix) {
	const mask = prefix === 0 ? 0 : 4294967295 << 32 - prefix >>> 0;
	return (toInt$1(a) & mask) === (toInt$1(b) & mask);
}
function svi(dev, vlanId) {
	const iface = dev.interfaces[`Vlan${vlanId}`];
	return iface && iface.adminUp && dev.vlans[vlanId]?.active ? iface : void 0;
}
function checkSviIpv4Reachability(state, sourceId, destinationAddress) {
	const source = state.devices[sourceId];
	if (!source) return {
		reachable: false,
		kind: "unreachable",
		detail: "Исходный коммутатор не найден"
	};
	const forwarding = deriveVlanForwarding(state);
	const origins = Object.values(source.interfaces).filter((iface) => /^Vlan\d+$/i.test(iface.name) && iface.adminUp && iface.ipv4 && !!source.vlans[Number(iface.name.slice(4))]?.active && forwarding.localSviPortUp(sourceId, Number(iface.name.slice(4))) && sameSubnet$1(iface.ipv4.address, destinationAddress, iface.ipv4.prefix));
	if (!origins.length) return {
		reachable: false,
		kind: "unreachable",
		detail: `Нет активного локального SVI в подсети назначения ${destinationAddress}`
	};
	const localMatches = origins.filter((iface) => iface.ipv4.address === destinationAddress);
	const remoteMatches = [];
	for (const origin of origins) {
		const vlanId = Number(origin.name.slice(4));
		const visited = /* @__PURE__ */ new Set([sourceId]);
		const queue = [sourceId];
		while (queue.length) {
			const id = queue.shift();
			if (id !== sourceId) {
				const dev = state.devices[id];
				if ((dev && svi(dev, vlanId))?.ipv4?.address === destinationAddress && forwarding.localSviPortUp(id, vlanId)) remoteMatches.push({
					device: id,
					vlan: vlanId
				});
			}
			for (const next of forwarding.neighbors(id, vlanId)) if (!visited.has(next)) {
				visited.add(next);
				queue.push(next);
			}
		}
	}
	if (localMatches.length && remoteMatches.length || remoteMatches.length > 1 || localMatches.length > 1) return {
		reachable: false,
		kind: "conflict",
		detail: `CONFLICT: адрес ${destinationAddress} принадлежит нескольким SVI в одной достижимой VLAN; нормальная IP-связность не подтверждена`
	};
	if (localMatches.length) return {
		reachable: true,
		kind: "local",
		detail: `LOCAL: ${destinationAddress} — собственный адрес активного SVI; это не доказательство связи с другим коммутатором`
	};
	if (remoteMatches.length === 1) {
		const owner = remoteMatches[0];
		const target = svi(state.devices[owner.device], owner.vlan);
		if (!origins.find((iface) => Number(iface.name.slice(4)) === owner.vlan && sameSubnet$1(destinationAddress, iface.ipv4.address, target.ipv4.prefix))) return {
			reachable: false,
			kind: "unreachable",
			detail: `Адрес ${destinationAddress} найден на ${owner.device.toUpperCase()}, но обратная on-link подсеть не совпадает`
		};
		return {
			reachable: true,
			kind: "remote",
			detail: `REMOTE: ${destinationAddress} найден на ${remoteMatches[0].device.toUpperCase()} через VLAN ${remoteMatches[0].vlan}; L2-путь и обе подсети согласованы`
		};
	}
	return {
		reachable: false,
		kind: "unreachable",
		detail: `Нет подтверждённого SVI IPv4-пути к ${destinationAddress}. Проверьте IP/маску, VLAN, L2-путь, STP forwarding и линк (маршрутизация/ARP/ICMP не моделируются)`
	};
}
// src/cli-lab/engine/HostIpv4Reachability.ts
function toInt(ip) {
	const octets = ip.split(".").map(Number);
	if (octets.length !== 4 || octets.some((v) => !Number.isInteger(v) || v < 0 || v > 255)) return NaN;
	return octets.reduce((a, v) => (a << 8 | v) >>> 0, 0);
}
function sameSubnet(a, b, prefix) {
	if (prefix < 0 || prefix > 32) return false;
	const m = prefix === 0 ? 0 : 4294967295 << 32 - prefix >>> 0;
	return (toInt(a) & m) === (toInt(b) & m);
}
function attachment(state, id) {
	const host = state.devices[id];
	if (!host || host.vendor !== "linux-host") return null;
	const interfaces = Object.values(host.interfaces).filter((i) => i.adminUp && i.ipv4);
	if (interfaces.length !== 1) return null;
	const nic = interfaces[0];
	const links = state.links.filter((l) => l.a === id && l.aIf === nic.name || l.b === id && l.bIf === nic.name);
	if (links.length !== 1 || !links[0].up) return null;
	const link = links[0];
	const switchId = link.a === id ? link.b : link.a;
	const switchPort = link.a === id ? link.bIf : link.aIf;
	if (state.devices[switchId]?.vendor !== "cisco-ios") return null;
	return {
		host,
		switchId,
		switchPort,
		ip: nic.ipv4
	};
}
function checkHostIpv4Reachability(state, fromHost, toHost) {
	const a = attachment(state, fromHost), b = attachment(state, toHost);
	if (!a || !b) return {
		reachable: false,
		detail: "ПК без IP или подключённого активного интерфейса"
	};
	const portA = state.devices[a.switchId].interfaces[a.switchPort];
	const portB = state.devices[b.switchId].interfaces[b.switchPort];
	const vlanA = portA?.switchport?.mode === "access" ? portA.switchport.accessVlan : void 0;
	const vlanB = portB?.switchport?.mode === "access" ? portB.switchport.accessVlan : void 0;
	if (!vlanA || vlanA !== vlanB) return {
		reachable: false,
		detail: "ПК подключены к разным или ненастроенным access VLAN; L3-маршрутизация не реализована"
	};
	if (a.ip.address === b.ip.address) return {
		reachable: false,
		vlanId: vlanA,
		detail: "Конфликт IP-адресов ПК"
	};
	if (!sameSubnet(a.ip.address, b.ip.address, a.ip.prefix) || !sameSubnet(a.ip.address, b.ip.address, b.ip.prefix)) return {
		reachable: false,
		vlanId: vlanA,
		detail: "IP и маски ПК не согласованы для прямой связи"
	};
	const result = checkVlanPath(state, vlanA, a.switchId, a.switchPort, b.switchId, b.switchPort);
	return {
		reachable: result.reachable,
		vlanId: vlanA,
		detail: result.reachable ? `ПК ${a.host.hostname} ↔ ${b.host.hostname}: VLAN ${vlanA}, IP и сквозная L2-проходимость подтверждены моделью (без ICMP/ARP)` : result.detail
	};
}
// src/cli-lab/engine/GoalEvaluator.ts
function deviceOf(state, id) {
	return state.devices[id];
}
function evaluatePredicate(state, p) {
	const dev = "device" in p ? deviceOf(state, p.device) : void 0;
	switch (p.type) {
		case "ipv4.hostReachable": {
			const result = checkHostIpv4Reachability(state, p.fromHost, p.toHost);
			return {
				predicate: p,
				passed: result.reachable,
				detail: result.detail
			};
		}
		case "stp.bridgePriority": {
			const ok = dev?.stp?.priority === p.priority;
			return {
				predicate: p,
				passed: ok,
				detail: ok ? `${dev?.hostname}: CST bridge priority ${p.priority}` : `${dev?.hostname ?? p.device}: ожидается CST bridge priority ${p.priority}`
			};
		}
		case "ipv4.sviReachable": {
			const result = checkSviIpv4Reachability(state, p.device, p.destination);
			return {
				predicate: p,
				passed: result.kind === "remote",
				detail: result.detail
			};
		}
		case "l2.vlanReachable": {
			const result = checkVlanPath(state, p.vlanId, p.fromDevice, p.fromIf, p.toDevice, p.toIf);
			return {
				predicate: p,
				passed: result.reachable,
				detail: result.detail
			};
		}
		case "config.saved": {
			const ok = !!dev && !hasUnsavedChanges(dev);
			return {
				predicate: p,
				passed: ok,
				detail: ok ? `${dev.hostname}: running-config сохранена в startup-config` : `${dev?.hostname ?? p.device}: есть несохранённые изменения. Выполните copy running-config startup-config`
			};
		}
		case "hostname": {
			const ok = !!dev && dev.hostname.toLowerCase() === p.hostname.toLowerCase();
			return {
				predicate: p,
				passed: ok,
				detail: ok ? `Hostname = ${p.hostname}` : `Ожидался hostname ${p.hostname}, сейчас ${dev?.hostname ?? "—"}`
			};
		}
		case "mode": {
			const current = dev?.modeCtx.mode;
			const ok = !!current && p.modes.includes(current);
			return {
				predicate: p,
				passed: ok,
				detail: ok ? `Режим ${current}` : `Режим сейчас ${current ?? "—"}, нужен один из: ${p.modes.join(", ")}`
			};
		}
		case "privilege": {
			const ok = !!dev && dev.privilege >= p.min;
			return {
				predicate: p,
				passed: ok,
				detail: ok ? `Privilege ≥ ${p.min}` : `Privilege сейчас ${dev?.privilege ?? 0}, нужно ≥ ${p.min}`
			};
		}
		case "vlan.exists": {
			const vlan = dev?.vlans[p.vlanId];
			const exists = !!vlan;
			const nameOk = p.name ? vlan?.name?.toLowerCase() === p.name.toLowerCase() : true;
			const ok = exists && nameOk;
			return {
				predicate: p,
				passed: ok,
				detail: ok ? `VLAN ${p.vlanId}${p.name ? ` (${p.name})` : ""} есть` : `Нет VLAN ${p.vlanId}${p.name ? ` с именем ${p.name}` : ""}`
			};
		}
		case "if.admin": {
			const iface = dev?.interfaces[p.ifName];
			const ok = !!iface && iface.adminUp === p.up;
			return {
				predicate: p,
				passed: ok,
				detail: ok ? `${p.ifName} admin ${p.up ? "up" : "down"}` : `${p.ifName}: ожидался admin ${p.up ? "up" : "down"}`
			};
		}
		case "if.switchportMode": {
			const iface = dev?.interfaces[p.ifName];
			const ok = iface?.switchport?.mode === p.mode;
			return {
				predicate: p,
				passed: ok,
				detail: ok ? `${p.ifName} mode ${p.mode}` : `${p.ifName}: mode сейчас ${iface?.switchport?.mode ?? "unset"}, нужен ${p.mode}`
			};
		}
		case "if.accessVlan": {
			const iface = dev?.interfaces[p.ifName];
			const ok = iface?.switchport?.mode === "access" && iface.switchport.accessVlan === p.vlanId;
			return {
				predicate: p,
				passed: ok,
				detail: ok ? `${p.ifName} access VLAN ${p.vlanId}` : `${p.ifName}: access VLAN сейчас ${iface?.switchport?.accessVlan ?? "—"}, нужен ${p.vlanId}`
			};
		}
		case "if.ipv4": {
			const iface = dev?.interfaces[p.ifName];
			const ok = iface?.ipv4?.address === p.address && iface?.ipv4?.prefix === p.prefix;
			return {
				predicate: p,
				passed: ok,
				detail: ok ? `${p.ifName} ${p.address}/${p.prefix}` : `${p.ifName}: сейчас ${iface?.ipv4 ? `${iface.ipv4.address}/${iface.ipv4.prefix}` : "без IP"}`
			};
		}
		case "if.trunkAllowed": {
			const iface = dev?.interfaces[p.ifName];
			const allowed = iface?.switchport?.trunkAllowed ?? [];
			const need = [...p.vlans].sort((a, b) => a - b);
			const have = [...allowed].sort((a, b) => a - b);
			const ok = iface?.switchport?.mode === "trunk" && need.length === have.length && need.every((v, i) => v === have[i]);
			return {
				predicate: p,
				passed: ok,
				detail: ok ? `${p.ifName} trunk allowed ${need.join(",")}` : `${p.ifName}: allowed сейчас ${have.join(",") || "—"}, нужно ${need.join(",")}`
			};
		}
		case "route.exists": {
			const ok = !!(dev?.routes ?? []).find((r) => {
				if (r.prefix !== p.prefix || r.prefixLen !== p.prefixLen) return false;
				if (p.nextHop && r.nextHop !== p.nextHop) return false;
				return true;
			});
			return {
				predicate: p,
				passed: ok,
				detail: ok ? `Маршрут ${p.prefix}/${p.prefixLen}${p.nextHop ? ` via ${p.nextHop}` : ""}` : `Нет маршрута ${p.prefix}/${p.prefixLen}${p.nextHop ? ` via ${p.nextHop}` : ""}`
			};
		}
		default: return {
			predicate: p,
			passed: false,
			detail: "Неизвестный предикат"
		};
	}
}
function evaluateGoals(state, goals) {
	const results = goals.map((g) => evaluatePredicate(state, g));
	return {
		allPassed: results.every((r) => r.passed),
		results
	};
}
// src/cli-lab/engine/LabEngine.ts
function cloneState(state) {
	return structuredClone(state);
}
function activeDevice(state) {
	const d = state.devices[state.activeDeviceId];
	if (!d) throw new Error(`Active device ${state.activeDeviceId} missing`);
	return d;
}
var LabEngine = class {
	constructor(profile, commands, state) {
		this.profile = profile;
		this.commands = commands;
		this.state = state;
		this.state = initializeStartupConfigs(state);
	}
	getState() {
		return this.state;
	}
	setState(state) {
		this.state = initializeStartupConfigs(state);
	}
	/** Switch console target without resetting either device's mode/configuration. */
	selectDevice(deviceId) {
		if (this.state.devices[deviceId]?.vendor !== this.profile.id) return false;
		this.state = {
			...this.state,
			activeDeviceId: deviceId
		};
		return true;
	}
	/** Physical-layer failure injection; not a config operation and not persisted on reload. */
	setLinkState(index, up) {
		if (!Number.isInteger(index) || index < 0 || index >= this.state.links.length) return false;
		if (this.state.links[index].up === up) return true;
		const next = cloneState(this.state);
		next.links[index].up = up;
		this.state = next;
		return true;
	}
	getPrompt() {
		return this.profile.prompt(activeDevice(this.state));
	}
	reset(initial) {
		this.state = initializeStartupConfigs(cloneState(initial));
	}
	/**
	* Tab-completion for the current input line.
	* Returns completed line and/or candidate tokens when ambiguous.
	*/
	complete(line) {
		const device = activeDevice(this.state);
		const mode = device.modeCtx.mode;
		const priv = device.privilege;
		const endsWithSpace = /\s$/.test(line);
		const trimmed = line.trim();
		const parts = trimmed.length === 0 ? [] : trimmed.split(/\s+/);
		const tokens = endsWithSpace ? parts : parts.slice(0, -1);
		const partial = endsWithSpace ? "" : (parts[parts.length - 1] ?? "").toLowerCase();
		if (!partial) return { candidates: [] };
		const parsed = inspectCommand(this.commands, tokens, mode, priv, device);
		if (parsed.ambiguous) return { candidates: parsed.ambiguous };
		if (parsed.status === "invalid") return { candidates: [] };
		const nextTokens = matchingKeywords([...new Set(parsed.next.flatMap((node) => "keyword" in node ? [node.keyword] : []))], partial).sort();
		const base = tokens.join(" ");
		const prefix = base ? base + " " : "";
		if (nextTokens.length === 1) return {
			completed: prefix + nextTokens[0] + " ",
			candidates: nextTokens
		};
		if (nextTokens.length > 1) {
			let common = nextTokens[0];
			for (const word of nextTokens.slice(1)) {
				let i = 0;
				while (i < common.length && i < word.length && common[i] === word[i]) i++;
				common = common.slice(0, i);
			}
			if (common.length > partial.length) return {
				completed: prefix + common,
				candidates: nextTokens
			};
			return { candidates: nextTokens };
		}
		return { candidates: [] };
	}
	/** Context-sensitive ? help, read-only and available independent of scenario. */
	help(line) {
		const trimmedEnd = line.trimEnd();
		return contextualHelp(this.commands, activeDevice(this.state), trimmedEnd.endsWith("?") ? trimmedEnd : line + "?");
	}
	execute(line) {
		const trimmed = line.trim();
		if (!trimmed) return { output: "" };
		if (trimmed.endsWith("?")) return { output: this.help(line) };
		const tokens = trimmed.split(/\s+/);
		const device = activeDevice(this.state);
		const resolved = commandFor(this.commands, tokens, device.modeCtx.mode, device.privilege, device);
		if (resolved.ambiguous) return {
			output: "% Ambiguous command: " + resolved.ambiguous.join(", "),
			error: true
		};
		if (resolved.invalidReason) return {
			output: resolved.invalidReason,
			error: true
		};
		if (resolved.status === "incomplete") return {
			output: this.profile.messages.incomplete,
			error: true
		};
		const spec = resolved.spec;
		if (!spec) return {
			output: this.commands.some((s) => !s.modes.includes(device.modeCtx.mode) && s.modes.some((mode) => inspectCommand(this.commands, tokens, mode, Math.max(device.privilege, s.minPrivilege ?? 0), device).spec === s)) ? this.profile.messages.invalid + "\n(Команда недоступна в этом режиме)" : this.profile.messages.invalid,
			error: true
		};
		const working = cloneState(this.state);
		const workingDevice = activeDevice(working);
		const result = spec.handler(resolved.tokens, working, workingDevice, this.profile);
		if (!result.error && result.state) this.state = result.state;
		else if (!result.error && result.modeCtx) {
			const next = cloneState(this.state);
			next.devices[next.activeDeviceId].modeCtx = result.modeCtx;
			this.state = next;
		}
		return {
			output: result.output,
			error: result.error,
			state: this.state,
			modeCtx: this.state.devices[this.state.activeDeviceId].modeCtx
		};
	}
	checkGoals(goals) {
		return evaluateGoals(this.state, goals);
	}
};
// src/cli-lab/vendors/cisco-ios/profile.ts
var ciscoIosProfile = {
	id: "cisco-ios",
	displayName: "Cisco IOS",
	capabilities: [
		"hostname",
		"vlan",
		"switchport-access",
		"interface-admin",
		"show-basic"
	],
	initialMode: { mode: "exec" },
	prompt: (device) => {
		const host = device.hostname || "Switch";
		const { mode, ifName, vlanId } = device.modeCtx;
		switch (mode) {
			case "exec": return `${host}>`;
			case "privileged": return `${host}#`;
			case "config": return `${host}(config)#`;
			case "config-if": return `${host}(config-if)#`;
			case "config-vlan": return `${host}(config-vlan)#`;
			default: return `${host}>`;
		}
	},
	messages: {
		invalid: "% Invalid input detected at '^' marker.",
		incomplete: "% Incomplete command.",
		needEnable: "% Privilege level insufficient. Use \"enable\"."
	}
};
// src/cli-lab/vendors/cisco-ios/arguments.ts
/** Canonical decimal-only policy: no signs, blanks, hex, exponent or leading-zero octets. */
function isIpv4(value) {
	return /^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(value) && value.split(".").every((octet) => Number(octet) <= 255);
}
function maskToPrefix(mask) {
	if (!isIpv4(mask)) return null;
	let bits = 0, seenZero = false;
	for (const octet of mask.split(".").map(Number)) for (let i = 7; i >= 0; i--) if (octet >> i & 1) {
		if (seenZero) return null;
		bits++;
	} else seenZero = true;
	return bits;
}
/** Validate an interface host address, not an IPv4 route prefix. */
function isAssignableIpv4(address, prefix) {
	if (!isIpv4(address) || prefix < 1 || prefix > 32) return false;
	const n = address.split(".").reduce((value, octet) => (value << 8 | Number(octet)) >>> 0, 0);
	const first = n >>> 24;
	if (first === 0 || first === 127 || first >= 224) return false;
	if (prefix >= 31) return true;
	const hostMask = 2 ** (32 - prefix) - 1 >>> 0;
	const host = n & hostMask;
	return host !== 0 && host !== hostMask;
}
function isLayer2Interface(device, name) {
	return !!device.interfaces[name]?.switchport;
}
/** Shared by Enter, Tab and ?: IP only on a routed port or SVI. */
function routedInterfaceAvailable(device) {
	const name = device.modeCtx.ifName;
	return !!name && !!device.interfaces[name] && !isLayer2Interface(device, name);
}
/** Shared by Enter, Tab and ?: switchport only on an L2 port. */
function l2InterfaceAvailable(device) {
	const name = device.modeCtx.ifName;
	return !!name && isLayer2Interface(device, name);
}
function normalizeIfaceName(raw) {
	const compact = raw.replace(/\s+/g, "");
	const m = /^(fa|fastethernet|gi|gigabitethernet|eth|ethernet|vlan)(\d+(?:\/\d+)*)$/i.exec(compact);
	if (!m) return compact;
	return {
		fa: "FastEthernet",
		fastethernet: "FastEthernet",
		gi: "GigabitEthernet",
		gigabitethernet: "GigabitEthernet",
		eth: "Ethernet",
		ethernet: "Ethernet",
		vlan: "Vlan"
	}[m[1].toLowerCase()] + m[2];
}
/** Same VLAN-list parser for the grammar and trunk operations; [] is not default all. */
function parseVlanList(raw) {
	if (!/^\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$/.test(raw)) return null;
	const result = /* @__PURE__ */ new Set();
	for (const part of raw.split(",")) {
		const [left, right = left] = part.split("-");
		const lo = Number(left), hi = Number(right);
		if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < 1 || hi > 4094 || lo > hi) return null;
		for (let v = lo; v <= hi; v++) result.add(v);
	}
	return [...result].sort((a, b) => a - b);
}
var ipv4Argument = {
	name: "A.B.C.D",
	description: "IPv4 address",
	validate: isIpv4
};
var maskArgument = {
	name: "A.B.C.D",
	description: "Contiguous subnet mask (/0 through /32)",
	validate: (value) => maskToPrefix(value) !== null
};
var interfaceMaskArgument = {
	name: "A.B.C.D",
	description: "Interface subnet mask (/1 through /32)",
	validate: (value) => maskToPrefix(value) !== null
};
var wordArgument = {
	name: "WORD",
	description: "Device hostname",
	validate: (value) => value.length > 0
};
var vlanArgument = {
	name: "<1-4094>",
	description: "VLAN identifier",
	validate: (value) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 4094
};
var vlanListArgument = {
	name: "<vlan-list>",
	description: "VLAN IDs/ranges, e.g. 10,20-30",
	validate: (value) => parseVlanList(value) !== null
};
var interfaceArgument = {
	name: "INTERFACE",
	description: "Existing interface, e.g. Fa0/24",
	validate: (value, device) => !!device?.interfaces[normalizeIfaceName(value)]
};
var interfaceTypeArgument = {
	name: "INTERFACE-TYPE",
	description: "Interface type followed by number",
	validate: (value, device) => /^(fa|fastethernet|gi|gigabitethernet|eth|ethernet|vlan)$/i.test(value) && Object.keys(device?.interfaces ?? {}).some((name) => name.startsWith(normalizeIfaceName(value + "0").slice(0, -1)))
};
var interfaceNumberArgument = {
	name: "INTERFACE-NUMBER",
	description: "Existing port number",
	validate: (value, device, preceding) => /^\d+(?:\/\d+)*$/.test(value) && !!device?.interfaces[normalizeIfaceName(preceding[preceding.length - 1] + value)]
};
var vlanNameArgument = {
	name: "WORD",
	description: "VLAN name (1–32 ASCII characters, words allowed)",
	rest: true,
	validate: (value, _device, preceding) => {
		const name = [...preceding.slice(1), value].join(" ");
		return /^[\x20-\x7e]{1,32}$/.test(name);
	}
};
// src/cli-lab/engine/OperationalState.ts
/**
* Limited operational-state model. PHY requires an up link and enabled peer.
* SVI autostate requires a local CST-forwarding VLAN member, not the peer's
* VLAN/allowed configuration or an end-to-end path. PHY is independent of STP.
*/
function interfaceStatus(state, device, iface) {
	const sviId = /^Vlan(\d+)$/i.exec(iface.name);
	if (sviId) {
		const vlanId = Number(sviId[1]);
		const operUp = iface.adminUp && !!device.vlans[vlanId]?.active && localSviPortUp(state, device.id, vlanId);
		return {
			operUp,
			physical: !iface.adminUp ? "administratively down" : operUp ? "up" : "down",
			protocol: operUp ? "up" : "down"
		};
	}
	const operUp = iface.adminUp && state.links.some((link) => {
		if (!link.up) return false;
		const peer = link.a === device.id && link.aIf === iface.name ? {
			device: link.b,
			iface: link.bIf
		} : link.b === device.id && link.bIf === iface.name ? {
			device: link.a,
			iface: link.aIf
		} : null;
		return peer !== null && state.devices[peer.device]?.interfaces[peer.iface]?.adminUp === true;
	});
	return {
		operUp,
		physical: !iface.adminUp ? "administratively down" : operUp ? "up" : "down",
		protocol: operUp ? "up" : "down"
	};
}
// src/cli-lab/vendors/cisco-ios/trunkCommands.ts
function commitDevice$2(state, device) {
	return {
		...state,
		devices: {
			...state.devices,
			[device.id]: { ...device }
		}
	};
}
/** A trunk without an explicit allowed list permits VLAN IDs 1–4094. [] means none. */
var ALL_VLANS = Array.from({ length: 4094 }, (_, i) => i + 1);
function formatAllowedVlans(allowed) {
	if (allowed === void 0) return "1-4094";
	if (allowed.length === 0) return "none";
	const sorted = [...new Set(allowed)].sort((a, b) => a - b);
	const chunks = [];
	for (let i = 0; i < sorted.length;) {
		let j = i;
		while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
		chunks.push(j === i ? String(sorted[i]) : sorted[i] + "-" + sorted[j]);
		i = j + 1;
	}
	return chunks.join(",");
}
function updateAllowed(tokens, state, device) {
	const ifName = device.modeCtx.ifName;
	const iface = ifName ? device.interfaces[ifName] : void 0;
	if (!iface) return {
		output: ciscoIosProfile.messages.invalid,
		error: true
	};
	if (!isLayer2Interface(device, ifName)) return {
		output: "% Switchport configuration is not available on this interface",
		error: true
	};
	if (iface.switchport?.mode !== "trunk") return {
		output: "% Configure switchport mode trunk first",
		error: true
	};
	const operation = tokens[4]?.toLowerCase();
	let allowed;
	if (operation === "all" || operation === "none") {
		if (tokens.length !== 5) return {
			output: "% Invalid input detected",
			error: true
		};
		allowed = operation === "all" ? void 0 : [];
	} else {
		const modifier = operation === "add" || operation === "remove" ? operation : "replace";
		const offset = modifier === "replace" ? 4 : 5;
		if (tokens.length !== offset + 1) return {
			output: tokens.length <= offset ? ciscoIosProfile.messages.incomplete : "% Invalid VLAN list",
			error: true
		};
		const vlanList = parseVlanList(tokens[offset]);
		if (!vlanList) return {
			output: "% Invalid VLAN list",
			error: true
		};
		if (modifier === "replace") allowed = vlanList;
		else {
			const prior = iface.switchport.trunkAllowed ?? ALL_VLANS;
			const choice = new Set(vlanList);
			allowed = modifier === "add" ? [.../* @__PURE__ */ new Set([...prior, ...vlanList])].sort((a, b) => a - b) : prior.filter((v) => !choice.has(v));
			if (allowed.length === 4094) allowed = void 0;
		}
	}
	device.interfaces = {
		...device.interfaces,
		[ifName]: {
			...iface,
			switchport: {
				...iface.switchport,
				mode: "trunk",
				trunkAllowed: allowed
			}
		}
	};
	return {
		output: "",
		state: commitDevice$2(state, device)
	};
}
var ciscoTrunkCommands = [
	{
		id: "cisco.switchport_mode_trunk",
		available: l2InterfaceAvailable,
		match: [
			"switchport",
			"mode",
			"trunk"
		],
		modes: ["config-if"],
		minPrivilege: 15,
		handler: (_tokens, state, device) => {
			const ifName = device.modeCtx.ifName;
			if (!ifName || !device.interfaces[ifName]) return {
				output: ciscoIosProfile.messages.invalid,
				error: true
			};
			if (!isLayer2Interface(device, ifName)) return {
				output: "% Switchport configuration is not available on this interface",
				error: true
			};
			const prev = device.interfaces[ifName];
			const iface = {
				...prev,
				switchport: {
					mode: "trunk",
					trunkAllowed: prev.switchport?.trunkAllowed,
					accessVlan: void 0
				}
			};
			device.interfaces = {
				...device.interfaces,
				[ifName]: iface
			};
			return {
				output: "",
				state: commitDevice$2(state, device)
			};
		}
	},
	...[
		"add",
		"remove",
		"all",
		"none"
	].map((operation) => ({
		id: "cisco.switchport_trunk_allowed_vlan_" + operation,
		available: l2InterfaceAvailable,
		match: [
			"switchport",
			"trunk",
			"allowed",
			"vlan",
			operation
		],
		arguments: operation === "add" || operation === "remove" ? [[vlanListArgument]] : [[]],
		modes: ["config-if"],
		minPrivilege: 15,
		handler: (tokens, state, device) => updateAllowed(tokens, state, device)
	})),
	{
		id: "cisco.switchport_trunk_allowed_vlan",
		available: l2InterfaceAvailable,
		match: [
			"switchport",
			"trunk",
			"allowed",
			"vlan"
		],
		arguments: [[vlanListArgument]],
		modes: ["config-if"],
		minPrivilege: 15,
		handler: updateAllowed
	},
	{
		id: "cisco.show_interfaces_trunk",
		match: [
			"show",
			"interfaces",
			"trunk"
		],
		modes: ["exec", "privileged"],
		handler: (_tokens, state, device) => {
			const lines = [`${"Port".padEnd(21)}${"Mode".padEnd(17)}${"Encapsulation".padEnd(15)}${"Status".padEnd(14)}Native vlan`];
			const trunks = Object.values(device.interfaces).filter((i) => i.switchport?.mode === "trunk");
			if (trunks.length === 0) return { output: lines.join("\n") + "\n" };
			for (const iface of trunks) {
				const status = interfaceStatus(state, device, iface).operUp ? "trunking" : "down";
				lines.push(`${iface.name.padEnd(21, " ")}${"on".padEnd(17)}${"802.1q".padEnd(15)}${status.padEnd(14, " ")}1`);
			}
			lines.push("");
			lines.push(`${"Port".padEnd(21)}Vlans allowed on trunk`);
			for (const iface of trunks) {
				const allowed = formatAllowedVlans(iface.switchport?.trunkAllowed);
				lines.push(`${iface.name.padEnd(21, " ")}${allowed}`);
			}
			return { output: lines.join("\n") + "\n\nCLI Lab: configured trunks are listed even when down; negotiation is not emulated; this physical-status table does not display STP forwarding/blocking." };
		}
	}
];
// src/cli-lab/vendors/cisco-ios/configFormatter.ts
/** One IOS-style renderer for both running and startup snapshots. */
function formatDeviceConfig(config) {
	const lines = [
		"!",
		`hostname ${config.hostname}`,
		"!"
	];
	if (config.stp?.priority !== void 0 || Object.values(config.interfaces).some((iface) => iface.stp?.pathCost !== void 0 || iface.stp?.priority !== void 0)) lines.push("! CLI Lab: CST-only STP configuration applies to ALL VLANs; no PVST.");
	if (config.stp?.priority !== void 0) lines.push("! VLAN 1 priority is a compatibility mapping to the single common tree.", `spanning-tree vlan 1 priority ${config.stp.priority}`, "!");
	for (const vlan of Object.values(config.vlans).sort((a, b) => a.id - b.id)) {
		if (vlan.id === 1) continue;
		lines.push(`vlan ${vlan.id}`);
		if (vlan.name) lines.push(` name ${vlan.name}`);
		lines.push("!");
	}
	for (const iface of Object.values(config.interfaces)) {
		lines.push(`interface ${iface.name}`);
		if (iface.switchport?.mode === "access") {
			lines.push(" switchport mode access");
			if (iface.switchport.accessVlan != null && iface.switchport.accessVlan !== 1) lines.push(` switchport access vlan ${iface.switchport.accessVlan}`);
		} else if (iface.switchport?.mode === "trunk") {
			lines.push(" switchport mode trunk");
			if (iface.switchport.trunkAllowed !== void 0) lines.push(` switchport trunk allowed vlan ${formatAllowedVlans(iface.switchport.trunkAllowed)}`);
		}
		if (iface.stp?.pathCost !== void 0) lines.push(` spanning-tree cost ${iface.stp.pathCost}`);
		if (iface.stp?.priority !== void 0) lines.push(` spanning-tree port-priority ${iface.stp.priority}`);
		if (iface.ipv4) lines.push(` ip address ${iface.ipv4.address} ${iface.ipv4.mask}`);
		lines.push(iface.adminUp ? " no shutdown" : " shutdown", "!");
	}
	for (const route of config.routes) {
		const prefix = route.prefixLen;
		const mask = prefix === 0 ? 0 : 4294967295 << 32 - prefix >>> 0;
		const dottedMask = [
			24,
			16,
			8,
			0
		].map((shift) => mask >>> shift & 255).join(".");
		if (route.nextHop) lines.push(`ip route ${route.prefix} ${dottedMask} ${route.nextHop}`);
	}
	lines.push("end");
	return lines.join("\n");
}
function formatRunningConfig(device) {
	return [
		"Building configuration...",
		"",
		"Current configuration:",
		formatDeviceConfig(device)
	].join("\n");
}
function formatStartupConfig(config) {
	return config ? ["Using saved startup configuration:", formatDeviceConfig(config)].join("\n") : "% Non-volatile configuration memory is not available";
}
// src/cli-lab/vendors/cisco-ios/l3Commands.ts
function commitDevice$1(state, device) {
	return {
		...state,
		devices: {
			...state.devices,
			[device.id]: { ...device }
		}
	};
}
var ciscoL3Commands = [
	{
		id: "cisco.ping",
		match: ["ping"],
		arguments: [[ipv4Argument]],
		modes: ["exec", "privileged"],
		handler: (tokens, state, device) => {
			const target = tokens[1];
			const check = checkSviIpv4Reachability(state, device.id, target);
			return { output: `CLI Lab ping ${target}: ${check.kind === "local" ? "LOCAL" : check.kind === "conflict" ? "CONFLICT" : check.kind === "remote" ? "REACHABLE" : "UNREACHABLE"} (SVI IPv4 configuration model; no ICMP packets).\n${check.detail}` };
		}
	},
	{
		id: "cisco.ip_address",
		match: ["ip", "address"],
		arguments: [[ipv4Argument, interfaceMaskArgument]],
		modes: ["config-if"],
		available: routedInterfaceAvailable,
		minPrivilege: 15,
		handler: (tokens, state, device) => {
			if (tokens.length < 4) return {
				output: ciscoIosProfile.messages.incomplete,
				error: true
			};
			const addr = tokens[2];
			const mask = tokens[3];
			if (!isIpv4(addr) || !isIpv4(mask)) return {
				output: "% Invalid IP address or mask",
				error: true
			};
			const prefix = maskToPrefix(mask);
			if (prefix == null) return {
				output: "% Incomplete or invalid netmask",
				error: true
			};
			const ifName = device.modeCtx.ifName;
			if (!ifName || !device.interfaces[ifName]) return {
				output: ciscoIosProfile.messages.invalid,
				error: true
			};
			if (isLayer2Interface(device, ifName)) return {
				output: "% IP address is not available on a Layer 2 switchport; use interface Vlan or a routed interface",
				error: true
			};
			if (!isAssignableIpv4(addr, prefix)) return {
				output: "% Invalid interface host address for this subnet mask",
				error: true
			};
			const iface = {
				...device.interfaces[ifName],
				ipv4: {
					address: addr,
					prefix,
					mask
				}
			};
			device.interfaces = {
				...device.interfaces,
				[ifName]: iface
			};
			return {
				output: "",
				state: commitDevice$1(state, device)
			};
		}
	},
	{
		id: "cisco.no_ip_address",
		match: [
			"no",
			"ip",
			"address"
		],
		modes: ["config-if"],
		available: routedInterfaceAvailable,
		minPrivilege: 15,
		handler: (_tokens, state, device) => {
			const ifName = device.modeCtx.ifName;
			if (!ifName || !device.interfaces[ifName]) return {
				output: ciscoIosProfile.messages.invalid,
				error: true
			};
			const cleared = { ...device.interfaces[ifName] };
			delete cleared.ipv4;
			device.interfaces = {
				...device.interfaces,
				[ifName]: cleared
			};
			return {
				output: "",
				state: commitDevice$1(state, device)
			};
		}
	},
	{
		id: "cisco.ip_route",
		match: ["ip", "route"],
		arguments: [[
			ipv4Argument,
			maskArgument,
			ipv4Argument
		]],
		modes: ["config"],
		minPrivilege: 15,
		handler: (tokens, state, device) => {
			if (tokens.length < 5) return {
				output: ciscoIosProfile.messages.incomplete,
				error: true
			};
			const dest = tokens[2];
			const mask = tokens[3];
			const nh = tokens[4];
			if (!isIpv4(dest) || !isIpv4(mask) || !isIpv4(nh)) return {
				output: "% Invalid route prefix, mask or next-hop",
				error: true
			};
			const prefixLen = maskToPrefix(mask);
			if (prefixLen == null) return {
				output: "% Incomplete or invalid netmask",
				error: true
			};
			const ipInt = (value) => value.split(".").reduce((n, octet) => (n << 8 | Number(octet)) >>> 0, 0);
			const maskBits = prefixLen === 0 ? 0 : 4294967295 << 32 - prefixLen >>> 0;
			if ((ipInt(dest) & maskBits) !== ipInt(dest) || prefixLen === 0 && dest !== "0.0.0.0") return {
				output: "% Invalid route network address: host bits must be zero",
				error: true
			};
			if (!isAssignableIpv4(nh, 32) || nh === "255.255.255.255") return {
				output: "% Invalid route next-hop address",
				error: true
			};
			const entry = {
				prefix: dest,
				prefixLen,
				nextHop: nh,
				metric: 1
			};
			const routes = device.routes.filter((r) => !(r.prefix === dest && r.prefixLen === prefixLen));
			routes.push(entry);
			device.routes = routes;
			return {
				output: "",
				state: commitDevice$1(state, device)
			};
		}
	},
	{
		id: "cisco.show_ip_route",
		match: [
			"show",
			"ip",
			"route"
		],
		modes: ["exec", "privileged"],
		handler: (_tokens, _state, device) => {
			const lines = ["Codes: C - connected, S - static", ""];
			for (const iface of Object.values(device.interfaces)) if (iface.ipv4 && iface.adminUp) lines.push(`C  ${iface.ipv4.address}/${iface.ipv4.prefix} is directly connected, ${iface.name}`);
			for (const r of device.routes) lines.push(`S  ${r.prefix}/${r.prefixLen} [1/${r.metric ?? 0}] via ${r.nextHop ?? "?"}`);
			if (lines.length === 2) lines.push("% Network not in table");
			return { output: lines.join("\n") };
		}
	}
];
// src/cli-lab/vendors/cisco-ios/showInterfaceCommands.ts
function describe(state, device, iface) {
	const { physical, protocol } = interfaceStatus(state, device, iface);
	const sw = iface.switchport;
	const lines = [
		`${iface.name} is ${physical}, line protocol is ${protocol}`,
		"  Hardware is simulated Ethernet (CLI Lab; no packet/counter/PHY emulation)",
		`  Description: ${iface.description ?? "(not set)"}`,
		`  Internet address: ${iface.ipv4 ? iface.ipv4.address + "/" + iface.ipv4.prefix : "unassigned"}`,
		`  Switchport: ${sw?.mode ?? "not modeled"}`
	];
	if (sw?.mode === "access") lines.push(`  Access VLAN: ${sw.accessVlan ?? 1}`);
	if (sw?.mode === "trunk") lines.push(`  Trunk allowed VLANs: ${sw.trunkAllowed?.join(",") ?? "1-4094 (default)"}`);
	return lines.join("\n");
}
function showInterfaces(tokens, state, device) {
	if (tokens.length === 2) return { output: Object.values(device.interfaces).map((i) => describe(state, device, i)).join("\n\n") };
	const wantsSwitchport = tokens[tokens.length - 1]?.toLowerCase() === "switchport";
	const parts = tokens.slice(2, wantsSwitchport ? -1 : void 0);
	if (parts.length < 1 || parts.length > 2) return {
		output: "% Invalid input detected. Use show interfaces [interface-name]",
		error: true
	};
	const ifaceName = normalizeIfaceName(parts.join(" "));
	const iface = device.interfaces[ifaceName];
	if (!iface) return {
		output: `% Invalid interface ${parts.join(" ")}`,
		error: true
	};
	if (wantsSwitchport) {
		if (!iface.switchport) return {
			output: "% Switchport not available on this Layer 3 interface",
			error: true
		};
		return showSwitchport(iface);
	}
	return { output: describe(state, device, iface) };
}
function showStatus(tokens, state, device) {
	if (tokens.length !== 3) return {
		output: "% Invalid input detected",
		error: true
	};
	const lines = ["Port                 Status                Vlan       Duplex  Speed  Type"];
	for (const iface of Object.values(device.interfaces)) {
		const { physical } = interfaceStatus(state, device, iface);
		const st = physical === "up" ? "connected" : physical === "administratively down" ? "disabled" : "notconnect";
		const vlan = iface.switchport?.mode === "trunk" ? "trunk" : iface.switchport?.mode === "access" ? String(iface.switchport.accessVlan ?? 1) : "--";
		lines.push(`${iface.name.padEnd(21)}${st.padEnd(22)}${vlan.padEnd(11)}auto    auto   simulated`);
	}
	return { output: lines.join("\n") + "\n\nCLI Lab: speed/duplex and link negotiation are not emulated." };
}
function showSwitchport(iface) {
	const sw = iface.switchport;
	return { output: [
		`Name: ${iface.name}`,
		`Administrative Mode: ${sw.mode}`,
		`Access Mode VLAN: ${sw.accessVlan ?? 1}`,
		`Trunking VLANs Enabled: ${sw.trunkAllowed?.join(",") ?? "1-4094"}`,
		"CLI Lab: operational switching/negotiation not emulated."
	].join("\n") };
}
function showIpInterface(tokens, state, device) {
	const name = normalizeIfaceName(tokens.slice(3).join(" "));
	const iface = device.interfaces[name];
	if (!iface) return {
		output: `% Invalid interface ${name}`,
		error: true
	};
	const status = interfaceStatus(state, device, iface);
	return { output: [
		`${name} is ${status.physical}, line protocol is ${status.protocol}`,
		`  Internet address is ${iface.ipv4 ? `${iface.ipv4.address}/${iface.ipv4.prefix}` : "unassigned"}`,
		`  Subnet mask is ${iface.ipv4?.mask ?? "unassigned"}`,
		"  CLI Lab: IP interface state is simulated; ARP and packets are not emulated."
	].join("\\n") };
}
var ciscoInterfaceShowCommands = [
	{
		id: "cisco.show_ip_interface",
		match: [
			"show",
			"ip",
			"interface"
		],
		arguments: [[interfaceArgument], [interfaceTypeArgument, interfaceNumberArgument]],
		modes: ["exec", "privileged"],
		handler: showIpInterface
	},
	{
		id: "cisco.show_interfaces_status",
		match: [
			"show",
			"interfaces",
			"status"
		],
		modes: ["exec", "privileged"],
		handler: showStatus
	},
	{
		id: "cisco.show_interfaces",
		match: ["show", "interfaces"],
		arguments: [
			[],
			[interfaceArgument],
			[interfaceTypeArgument, interfaceNumberArgument],
			[interfaceArgument, {
				keyword: "switchport",
				description: "Display interface switching configuration"
			}],
			[
				interfaceTypeArgument,
				interfaceNumberArgument,
				{
					keyword: "switchport",
					description: "Display interface switching configuration"
				}
			]
		],
		modes: ["exec", "privileged"],
		handler: showInterfaces
	}
];
// src/cli-lab/vendors/cisco-ios/persistenceCommands.ts
function changed$1(state, device) {
	return {
		...state,
		devices: {
			...state.devices,
			[device.id]: { ...device }
		}
	};
}
function save(tokens, state, device) {
	if (tokens.length !== 1 && tokens.join(" ").toLowerCase() !== "copy running-config startup-config" && tokens.join(" ").toLowerCase() !== "write memory") return {
		output: "% Invalid input detected",
		error: true
	};
	saveStartup(device);
	return {
		output: "Building configuration...\n[OK]\nКонфигурация сохранена в startup-config (модель CLI Lab).",
		state: changed$1(state, device)
	};
}
var ciscoPersistenceCommands = [
	{
		id: "cisco.copy_running_startup",
		match: [
			"copy",
			"running-config",
			"startup-config"
		],
		modes: ["privileged"],
		minPrivilege: 15,
		handler: (tokens, state, device) => save(tokens, state, device)
	},
	{
		id: "cisco.write_memory",
		match: ["write", "memory"],
		modes: ["privileged"],
		minPrivilege: 15,
		handler: (tokens, state, device) => save(tokens, state, device)
	},
	{
		id: "cisco.show_startup_config",
		match: ["show", "startup-config"],
		modes: ["privileged"],
		minPrivilege: 15,
		handler: (tokens, _state, device) => tokens.length === 2 && device.startupConfig ? { output: formatStartupConfig(device.startupConfig) } : {
			output: "% Invalid command",
			error: true
		}
	},
	{
		id: "cisco.reload_simulated",
		match: ["reload"],
		modes: ["privileged"],
		minPrivilege: 15,
		handler: (tokens, state, device) => {
			if (tokens.length !== 1) return {
				output: "% Invalid command",
				error: true
			};
			reloadFromStartup(device);
			return {
				output: "Simulated reload completed. Running-config restored from startup-config.\nUnsaved changes were discarded. Physical boot and hardware behavior are not simulated.",
				state: changed$1(state, device)
			};
		}
	}
];
// src/cli-lab/vendors/cisco-ios/spanningTreeCommands.ts
var roleNames = {
	root: "Root",
	designated: "Designated",
	nondesignated: "Nondesignated",
	disabled: "Disabled"
};
var stateNames = {
	forwarding: "Forwarding",
	blocking: "Blocking"
};
var portId = (id) => id ? `${id.priority}.${id.number}` : "none";
var bridgeId = (id) => id ? `${id.priority} / ${id.mac}` : "none";
var scope = "CLI Lab: one converged CST shared by all VLANs; no BPDU packets, counters or transition timers are simulated.";
function formatTree(device, bridge, isRoot, detail) {
	const lines = [
		"CST - IEEE 802.1D (converged model)",
		`Root ID    Priority ${bridge.rootBridge.priority}`,
		`           Address  ${bridge.rootBridge.mac}`,
		`Bridge ID  Priority ${bridge.bridgeId.priority}`,
		`           Address  ${bridge.bridgeId.mac}`,
		`Root Path Cost: ${bridge.rootPathCost}`,
		`Root Port: ${bridge.rootPort === null ? "none" : `${bridge.rootPort} (${portId(bridge.ports[bridge.rootPort].portId)})`}`
	];
	if (isRoot) lines.push("This bridge is the root");
	lines.push("", "Interface                 Role           State       Cost   Port ID");
	for (const [name, port] of Object.entries(bridge.ports)) lines.push(`${name.padEnd(26)}${roleNames[port.portRole].padEnd(15)}${stateNames[port.portState].padEnd(12)}${String(port.pathCost).padEnd(7)}${portId(port.portId)}`);
	if (Object.keys(bridge.ports).length === 0) lines.push("(no modeled Layer 2 ports)");
	if (detail) {
		lines.push("", `Root device (component): ${bridge.rootDevice}`);
		for (const [name, port] of Object.entries(bridge.ports)) lines.push("", `Interface: ${name}`, `  Administrative: ${device.interfaces[name].adminUp ? "up" : "down"}`, `  Physical link: ${port.physicalUp ? "up" : "down"}`, `  Role: ${roleNames[port.portRole]}`, `  State: ${stateNames[port.portState]}`, `  Path Cost: ${port.pathCost}`, `  Port ID: ${portId(port.portId)}`, `  Designated Bridge: ${bridgeId(port.designatedBridge)}`, `  Designated Port: ${portId(port.designatedPort)}`, `  PortFast configured: ${device.interfaces[name].stp?.portfast ? "yes" : "no"} (no transition timing modeled)`);
	}
	lines.push("", scope);
	return lines.join("\n");
}
function showSpanningTree(tokens, state, device) {
	if (tokens[2] === "summary" || tokens[2] === "vlan") return {
		output: `% CLI Lab: show spanning-tree ${tokens[2]} is not supported. Only one CST is modeled; PVST+ and per-VLAN STP instances are not implemented. Use show spanning-tree or show spanning-tree detail.`,
		error: true
	};
	let tree;
	try {
		tree = deriveSpanningTree(state);
	} catch (error) {
		return {
			output: `% Cannot derive CST: ${error instanceof Error ? error.message : String(error)}`,
			error: true
		};
	}
	const bridge = tree.bridges[state.activeDeviceId];
	if (!bridge) return { output: "No spanning-tree instance on this device: no modeled Layer 2 bridge.\n" + scope };
	return { output: formatTree(device, bridge, bridge.rootDevice === state.activeDeviceId, tokens[2] === "detail") };
}
/** One canonical grammar for Enter, TAB, ?, abbreviations and config-mode do show. */
var ciscoSpanningTreeCommands = [{
	id: "cisco.show_spanning_tree",
	match: ["show", "spanning-tree"],
	modes: ["exec", "privileged"],
	arguments: [
		[],
		[{
			keyword: "detail",
			description: "CST details from the model; no BPDU statistics or timers"
		}],
		[{
			keyword: "summary",
			description: "Unsupported summary: display the CST-only limitation"
		}],
		[{
			keyword: "vlan",
			description: "Unsupported per-VLAN STP: display the CST-only limitation"
		}, vlanArgument]
	],
	handler: showSpanningTree
}];
// src/cli-lab/vendors/cisco-ios/spanningTreeConfigCommands.ts
var cstPriorityNotice = "CLI Lab: CST-only: VLAN 1 priority sets the common tree priority for ALL VLANs, not PVST.";
var l2Port = (iface) => !!iface.switchport && !/^Vlan\d+$/i.test(iface.name);
var bridgeAvailable = (device) => Object.values(device.interfaces).some(l2Port);
var portAvailable = (device) => {
	const iface = device.interfaces[device.modeCtx.ifName ?? ""];
	return !!iface && l2Port(iface);
};
function numeric(name, description, min, max, step) {
	return {
		name,
		description,
		validate: (value) => /^(?:0|[1-9]\d*)$/.test(value) && Number(value) >= min && Number(value) <= max && Number(value) % step === 0
	};
}
var cost = numeric("<1-65535>", "CST path cost (lab limit; default 19)", 1, 65535, 1);
var portPriority = numeric("<0-240>", "Port priority in steps of 16 (default 128)", 0, 240, 16);
var bridgePriority = numeric("<0-61440>", "Common tree priority in steps of 4096 (default 32768)", 0, 61440, 4096);
var vlan = {
	name: "1",
	description: "VLAN 1 maps to the common CST for ALL VLANs, not PVST",
	validate: (value) => value === "1",
	invalidMessage: "% CLI Lab: only VLAN 1 is accepted as a CST compatibility mapping. Other VLANs cannot configure STP; PVST+ is not implemented."
};
var priorityKeyword = {
	keyword: "priority",
	description: "CST-only compatibility mapping, NOT per-VLAN STP"
};
var changed = (state) => ({
	output: "",
	state
});
function setBridge(tokens, state, device, reset) {
	const config = { ...device.stp };
	if (reset) delete config.priority;
	else config.priority = Number(tokens[4]);
	if (Object.keys(config).length) device.stp = config;
	else delete device.stp;
	return {
		output: cstPriorityNotice,
		state
	};
}
function setPort(tokens, state, device, field, reset) {
	const iface = device.interfaces[device.modeCtx.ifName];
	const config = { ...iface.stp };
	if (reset) delete config[field];
	else config[field] = Number(tokens[2]);
	if (Object.keys(config).length) iface.stp = config;
	else delete iface.stp;
	return changed(state);
}
var ciscoSpanningTreeConfigCommands = [
	{
		id: "cisco.stp_bridge_priority",
		match: ["spanning-tree", "vlan"],
		modes: ["config"],
		minPrivilege: 15,
		available: bridgeAvailable,
		arguments: [[
			vlan,
			priorityKeyword,
			bridgePriority
		]],
		handler: (tokens, state, device) => setBridge(tokens, state, device, false)
	},
	{
		id: "cisco.no_stp_bridge_priority",
		match: [
			"no",
			"spanning-tree",
			"vlan"
		],
		modes: ["config"],
		minPrivilege: 15,
		available: bridgeAvailable,
		arguments: [[vlan, priorityKeyword]],
		handler: (tokens, state, device) => setBridge(tokens, state, device, true)
	},
	...["cost", "port-priority"].flatMap((keyword) => {
		const field = keyword === "cost" ? "pathCost" : "priority";
		const id = keyword.replaceAll("-", "_");
		return [{
			id: `cisco.stp_${id}`,
			match: ["spanning-tree", keyword],
			modes: ["config-if"],
			minPrivilege: 15,
			available: portAvailable,
			arguments: [[keyword === "cost" ? cost : portPriority]],
			handler: (tokens, state, device) => setPort(tokens, state, device, field, false)
		}, {
			id: `cisco.no_stp_${id}`,
			match: [
				"no",
				"spanning-tree",
				keyword
			],
			modes: ["config-if"],
			minPrivilege: 15,
			available: portAvailable,
			handler: (tokens, state, device) => setPort(tokens, state, device, field, true)
		}];
	})
];
// src/cli-lab/vendors/cisco-ios/commands.ts
function commitDevice(state, device) {
	return {
		...state,
		devices: {
			...state.devices,
			[device.id]: { ...device }
		}
	};
}
function ensureVlan(device, id) {
	if (!device.vlans[id]) device.vlans[id] = {
		id,
		active: true,
		name: void 0
	};
}
var ciscoIosCommands = [
	...[
		{
			id: "cisco.enable",
			match: ["enable"],
			modes: ["exec"],
			handler: (_tokens, state, device) => {
				device.privilege = 15;
				device.modeCtx = { mode: "privileged" };
				return {
					output: "",
					state: commitDevice(state, device)
				};
			}
		},
		{
			id: "cisco.disable",
			match: ["disable"],
			modes: ["privileged"],
			minPrivilege: 1,
			handler: (_tokens, state, device) => {
				device.privilege = 0;
				device.modeCtx = { mode: "exec" };
				return {
					output: "",
					state: commitDevice(state, device)
				};
			}
		},
		{
			id: "cisco.exit",
			match: ["exit"],
			modes: [
				"exec",
				"privileged",
				"config",
				"config-if",
				"config-vlan"
			],
			handler: (_tokens, state, device) => {
				const m = device.modeCtx.mode;
				if (m === "config-if" || m === "config-vlan") device.modeCtx = { mode: "config" };
				else if (m === "config") device.modeCtx = { mode: "privileged" };
				else if (m === "privileged") {
					device.modeCtx = { mode: "exec" };
					device.privilege = 0;
				}
				return {
					output: "",
					state: commitDevice(state, device)
				};
			}
		},
		{
			id: "cisco.end",
			match: ["end"],
			modes: [
				"config",
				"config-if",
				"config-vlan"
			],
			minPrivilege: 15,
			handler: (_tokens, state, device) => {
				device.modeCtx = { mode: "privileged" };
				return {
					output: "",
					state: commitDevice(state, device)
				};
			}
		},
		{
			id: "cisco.configure_terminal",
			match: ["configure", "terminal"],
			modes: ["privileged"],
			minPrivilege: 15,
			handler: (_tokens, state, device) => {
				device.modeCtx = { mode: "config" };
				return {
					output: "Enter configuration commands, one per line. End with CNTL/Z.",
					state: commitDevice(state, device)
				};
			}
		},
		{
			id: "cisco.hostname",
			match: ["hostname"],
			arguments: [[wordArgument]],
			modes: ["config"],
			minPrivilege: 15,
			handler: (tokens, state, device) => {
				if (tokens.length < 2) return {
					output: ciscoIosProfile.messages.incomplete,
					error: true
				};
				device.hostname = tokens[1];
				return {
					output: "",
					state: commitDevice(state, device)
				};
			}
		},
		{
			id: "cisco.vlan",
			match: ["vlan"],
			arguments: [[vlanArgument]],
			modes: ["config"],
			minPrivilege: 15,
			handler: (tokens, state, device) => {
				if (tokens.length < 2) return {
					output: ciscoIosProfile.messages.incomplete,
					error: true
				};
				const id = Number(tokens[1]);
				if (!Number.isInteger(id) || id < 1 || id > 4094) return {
					output: "% Invalid VLAN id",
					error: true
				};
				ensureVlan(device, id);
				device.modeCtx = {
					mode: "config-vlan",
					vlanId: id
				};
				return {
					output: "",
					state: commitDevice(state, device)
				};
			}
		},
		{
			id: "cisco.vlan_name",
			match: ["name"],
			arguments: [[vlanNameArgument]],
			modes: ["config-vlan"],
			minPrivilege: 15,
			handler: (tokens, state, device) => {
				if (tokens.length < 2) return {
					output: ciscoIosProfile.messages.incomplete,
					error: true
				};
				const id = device.modeCtx.vlanId;
				if (id == null || !device.vlans[id]) return {
					output: ciscoIosProfile.messages.invalid,
					error: true
				};
				device.vlans[id] = {
					...device.vlans[id],
					name: tokens.slice(1).join(" ")
				};
				return {
					output: "",
					state: commitDevice(state, device)
				};
			}
		},
		{
			id: "cisco.interface",
			match: ["interface"],
			arguments: [[interfaceArgument], [interfaceTypeArgument, interfaceNumberArgument]],
			modes: ["config"],
			minPrivilege: 15,
			handler: (tokens, state, device) => {
				if (tokens.length < 2) return {
					output: ciscoIosProfile.messages.incomplete,
					error: true
				};
				const name = normalizeIfaceName(tokens.slice(1).join(" "));
				if (!device.interfaces[name]) return {
					output: `% Invalid interface type and number\n${ciscoIosProfile.messages.invalid}`,
					error: true
				};
				device.modeCtx = {
					mode: "config-if",
					ifName: name
				};
				return {
					output: "",
					state: commitDevice(state, device)
				};
			}
		},
		{
			id: "cisco.no_shutdown",
			match: ["no", "shutdown"],
			modes: ["config-if"],
			minPrivilege: 15,
			handler: (_tokens, state, device) => {
				const ifName = device.modeCtx.ifName;
				if (!ifName || !device.interfaces[ifName]) return {
					output: ciscoIosProfile.messages.invalid,
					error: true
				};
				const iface = {
					...device.interfaces[ifName],
					adminUp: true
				};
				device.interfaces = {
					...device.interfaces,
					[ifName]: iface
				};
				return {
					output: "",
					state: commitDevice(state, device)
				};
			}
		},
		{
			id: "cisco.shutdown",
			match: ["shutdown"],
			modes: ["config-if"],
			minPrivilege: 15,
			handler: (_tokens, state, device) => {
				const ifName = device.modeCtx.ifName;
				if (!ifName || !device.interfaces[ifName]) return {
					output: ciscoIosProfile.messages.invalid,
					error: true
				};
				const iface = {
					...device.interfaces[ifName],
					adminUp: false
				};
				device.interfaces = {
					...device.interfaces,
					[ifName]: iface
				};
				return {
					output: "",
					state: commitDevice(state, device)
				};
			}
		},
		{
			id: "cisco.switchport_mode_access",
			available: l2InterfaceAvailable,
			match: [
				"switchport",
				"mode",
				"access"
			],
			modes: ["config-if"],
			minPrivilege: 15,
			handler: (_tokens, state, device) => {
				const ifName = device.modeCtx.ifName;
				if (!ifName || !device.interfaces[ifName]) return {
					output: ciscoIosProfile.messages.invalid,
					error: true
				};
				if (!isLayer2Interface(device, ifName)) return {
					output: "% Switchport configuration is not available on this interface",
					error: true
				};
				const prev = device.interfaces[ifName];
				const iface = {
					...prev,
					switchport: {
						mode: "access",
						accessVlan: prev.switchport?.accessVlan ?? 1
					}
				};
				device.interfaces = {
					...device.interfaces,
					[ifName]: iface
				};
				return {
					output: "",
					state: commitDevice(state, device)
				};
			}
		},
		{
			id: "cisco.switchport_access_vlan",
			available: l2InterfaceAvailable,
			match: [
				"switchport",
				"access",
				"vlan"
			],
			arguments: [[vlanArgument]],
			modes: ["config-if"],
			minPrivilege: 15,
			handler: (tokens, state, device) => {
				if (tokens.length < 4) return {
					output: ciscoIosProfile.messages.incomplete,
					error: true
				};
				const vlanId = Number(tokens[3]);
				if (!Number.isInteger(vlanId) || vlanId < 1 || vlanId > 4094) return {
					output: "% Invalid VLAN id",
					error: true
				};
				const ifName = device.modeCtx.ifName;
				if (!ifName || !device.interfaces[ifName]) return {
					output: ciscoIosProfile.messages.invalid,
					error: true
				};
				if (!isLayer2Interface(device, ifName)) return {
					output: "% Switchport configuration is not available on this interface",
					error: true
				};
				ensureVlan(device, vlanId);
				const iface = {
					...device.interfaces[ifName],
					switchport: {
						mode: "access",
						accessVlan: vlanId
					}
				};
				device.interfaces = {
					...device.interfaces,
					[ifName]: iface
				};
				return {
					output: "",
					state: commitDevice(state, device)
				};
			}
		},
		{
			id: "cisco.show_vlan_brief",
			match: [
				"show",
				"vlan",
				"brief"
			],
			modes: ["exec", "privileged"],
			handler: (_tokens, state, device) => {
				const lines = ["VLAN Name                             Status    Ports", "---- -------------------------------- --------- -------------------------------"];
				const ids = Object.keys(device.vlans).map(Number).sort((a, b) => a - b);
				for (const id of ids) {
					const name = (device.vlans[id].name || (id === 1 ? "default" : `VLAN${id}`)).padEnd(32, " ");
					const ports = Object.values(device.interfaces).filter((i) => i.switchport?.mode === "access" && i.switchport.accessVlan === id).map((i) => i.name).join(", ");
					lines.push(`${String(id).padEnd(4, " ")} ${name} active    ${ports}`);
				}
				return { output: lines.join("\n") };
			}
		},
		{
			id: "cisco.show_vlan",
			match: ["show", "vlan"],
			modes: ["exec", "privileged"],
			handler: (tokens, state, device, profile) => {
				if (tokens.length > 2) return {
					output: profile.messages.invalid,
					error: true
				};
				const brief = ciscoIosCommands.find((c) => c.id === "cisco.show_vlan_brief");
				return brief ? brief.handler(tokens, state, device, profile) : { output: "" };
			}
		},
		{
			id: "cisco.show_ip_interface_brief",
			match: [
				"show",
				"ip",
				"interface",
				"brief"
			],
			modes: ["exec", "privileged"],
			handler: (_tokens, state, device) => {
				const lines = ["Interface                  IP-Address      OK? Method Status                Protocol"];
				for (const iface of Object.values(device.interfaces)) {
					const ip = iface.ipv4?.address ?? "unassigned";
					const { physical: status, protocol: proto } = interfaceStatus(state, device, iface);
					lines.push(`${iface.name.padEnd(26, " ")} ${ip.padEnd(15, " ")} YES unset  ${status.padEnd(22, " ")} ${proto}`);
				}
				return { output: lines.join("\n") };
			}
		},
		{
			id: "cisco.show_running_config",
			match: ["show", "running-config"],
			arguments: [
				[],
				[{
					keyword: "interface",
					description: "Display configuration of a specific interface"
				}, interfaceArgument],
				[
					{
						keyword: "interface",
						description: "Display configuration of a specific interface"
					},
					interfaceTypeArgument,
					interfaceNumberArgument
				]
			],
			modes: ["privileged"],
			minPrivilege: 15,
			handler: (tokens, _state, device) => {
				if (tokens.length === 2) return { output: formatRunningConfig(device) };
				if (tokens[2] !== "interface" || tokens.length < 4) return {
					output: ciscoIosProfile.messages.invalid,
					error: true
				};
				const name = normalizeIfaceName(tokens.slice(3).join(" "));
				if (!device.interfaces[name]) return {
					output: `% Invalid interface ${name}`,
					error: true
				};
				const config = formatRunningConfig(device);
				const header = `interface ${name}`;
				const lines = config.split("\n");
				const start = lines.indexOf(header);
				if (start === -1) return {
					output: `% Interface ${name} not found in running-config`,
					error: true
				};
				const end = lines.indexOf("!", start + 1);
				return { output: lines.slice(start, end === -1 ? void 0 : end).join("\n") };
			}
		},
		{
			id: "cisco.do",
			match: ["do"],
			modes: [
				"config",
				"config-if",
				"config-vlan"
			],
			minPrivilege: 15,
			handler: (tokens, state, device, profile) => {
				if (tokens.length < 2) return {
					output: profile.messages.incomplete,
					error: true
				};
				const rest = tokens.slice(1);
				const savedMode = device.modeCtx;
				const savedPriv = device.privilege;
				device.modeCtx = { mode: "privileged" };
				device.privilege = 15;
				const resolved = commandFor(ciscoIosCommands.filter((s) => s.id !== "cisco.do"), rest, "privileged", 15, device);
				if (resolved.ambiguous) {
					device.modeCtx = savedMode;
					device.privilege = savedPriv;
					return {
						output: "% Ambiguous command: " + resolved.ambiguous.join(", "),
						error: true
					};
				}
				const best = resolved.spec;
				if (!best) {
					device.modeCtx = savedMode;
					device.privilege = savedPriv;
					return {
						output: resolved.status === "incomplete" ? profile.messages.incomplete : profile.messages.invalid,
						error: true
					};
				}
				if (DO_FORBIDDEN_IDS.has(best.id)) {
					device.modeCtx = savedMode;
					device.privilege = savedPriv;
					return {
						output: "% Command not available through do in configuration mode",
						error: true
					};
				}
				const result = best.handler(resolved.tokens, state, device, profile);
				if (result.state) {
					const d = result.state.devices[result.state.activeDeviceId];
					if (d) {
						d.modeCtx = savedMode;
						d.privilege = savedPriv;
					}
					return result;
				}
				device.modeCtx = savedMode;
				device.privilege = savedPriv;
				return result;
			}
		}
	],
	...ciscoL3Commands,
	...ciscoTrunkCommands,
	...ciscoPersistenceCommands,
	...ciscoInterfaceShowCommands,
	...ciscoSpanningTreeCommands,
	...ciscoSpanningTreeConfigCommands
];
// src/cli-lab/scenarios/cisco-ios-modes.ts
/** Introductory CLI navigation lab: mode transitions and saving a configuration. */
function initialState$7() {
	return {
		activeDeviceId: "sw1",
		links: [],
		devices: { sw1: {
			id: "sw1",
			hostname: "Switch",
			vendor: "cisco-ios",
			privilege: 0,
			modeCtx: { mode: "exec" },
			interfaces: { "FastEthernet0/1": {
				name: "FastEthernet0/1",
				adminUp: false,
				switchport: { mode: "unset" }
			} },
			vlans: { 1: {
				id: 1,
				name: "default",
				active: true
			} },
			routes: []
		} }
	};
}
var ciscoIosModesScenario = {
	id: "cisco-ios-modes-basic",
	title: "Режимы Cisco IOS и сохранение",
	description: "Пройдите путь от Switch> до конфигурации интерфейса, вернитесь назад, измените hostname и сохраните running-config. Не нужно поднимать порт или имитировать сеть.",
	vendor: "cisco-ios",
	concepts: [
		"cisco-ios-modes",
		"navigation",
		"config-persistence"
	],
	difficulty: 1,
	modesAllowed: [
		"learn",
		"drill",
		"task"
	],
	initialState: initialState$7(),
	steps: [
		{
			id: "modes-1",
			instruction: "Перейдите из Switch> в привилегированный режим Switch#.",
			explanation: "Символ # обозначает Privileged EXEC; ещё ничего не настроено.",
			hint: "Нужна команда повышения уровня доступа.",
			accept: [{
				type: "mode",
				device: "sw1",
				modes: ["privileged"]
			}]
		},
		{
			id: "modes-2",
			instruction: "Откройте глобальную конфигурацию (Switch(config)#).",
			explanation: "В глобальном режиме меняются общие параметры устройства.",
			hint: "В Privileged EXEC используйте команду перехода в конфигурацию.",
			accept: [{
				type: "mode",
				device: "sw1",
				modes: ["config"]
			}]
		},
		{
			id: "modes-3",
			instruction: "Выберите интерфейс FastEthernet0/1. Приглашение должно стать (config-if)#.",
			explanation: "Изменения в config-if относятся к выбранному интерфейсу.",
			hint: "Используйте interface и имя существующего порта.",
			accept: [{
				type: "mode",
				device: "sw1",
				modes: ["config-if"]
			}]
		},
		{
			id: "modes-4",
			instruction: "Вернитесь из настройки интерфейса ровно на один уровень, в (config)#.",
			explanation: "exit возвращает в родительский режим. end вывел бы сразу в #.",
			hint: "Команда выхода на один уровень.",
			accept: [{
				type: "mode",
				device: "sw1",
				modes: ["config"]
			}]
		},
		{
			id: "modes-5",
			instruction: "Измените hostname коммутатора на NETOPS.",
			explanation: "Имя в конфигурации влияет на приглашение командной строки.",
			hint: "В глобальном режиме существует команда hostname.",
			accept: [{
				type: "hostname",
				device: "sw1",
				hostname: "NETOPS"
			}]
		},
		{
			id: "modes-6",
			instruction: "Вернитесь в Privileged EXEC, чтобы сохранить настройки.",
			explanation: "Выход из конфигурации не сохраняет running-config в startup-config.",
			hint: "Выйдите из режима конфигурации, не перезагружая устройство.",
			accept: [{
				type: "mode",
				device: "sw1",
				modes: ["privileged"]
			}]
		},
		{
			id: "modes-7",
			instruction: "Сохраните running-config в startup-config.",
			explanation: "Изменения hostname теперь переживут моделируемую перезагрузку.",
			hint: "Используйте команду copy из running-config в startup-config.",
			accept: [{
				type: "config.saved",
				device: "sw1"
			}]
		}
	],
	goals: [
		{
			type: "hostname",
			device: "sw1",
			hostname: "NETOPS"
		},
		{
			type: "mode",
			device: "sw1",
			modes: ["privileged"]
		},
		{
			type: "config.saved",
			device: "sw1"
		}
	],
	successMessage: "Готово: режимы пройдены, NETOPS задан и конфигурация сохранена. Изменение hostname — конфигурация, а не проверка физической связности."
};
// src/cli-lab/scenarios/cisco-show-diagnostic.ts
var CLIENT = "FastEthernet0/1";
var WORKING = "FastEthernet0/2";
var UPLINK$2 = "FastEthernet0/24";
var vlanIds = [10, 30];
function makeSwitch$5(id) {
	const brokenClient = id === "sw2";
	return {
		id,
		hostname: id.toUpperCase(),
		vendor: "cisco-ios",
		privilege: 0,
		modeCtx: { mode: "exec" },
		interfaces: {
			[CLIENT]: {
				name: CLIENT,
				adminUp: !brokenClient,
				switchport: {
					mode: "access",
					accessVlan: 30
				}
			},
			[WORKING]: {
				name: WORKING,
				adminUp: true,
				switchport: {
					mode: "access",
					accessVlan: 10
				}
			},
			[UPLINK$2]: {
				name: UPLINK$2,
				adminUp: true,
				switchport: {
					mode: "trunk",
					trunkAllowed: [...vlanIds]
				}
			}
		},
		vlans: {
			1: {
				id: 1,
				name: "default",
				active: true
			},
			10: {
				id: 10,
				name: "OFFICE",
				active: true
			},
			30: {
				id: 30,
				name: "CAMERAS",
				active: true
			}
		},
		routes: []
	};
}
var initialState$6 = {
	activeDeviceId: "sw1",
	devices: {
		sw1: makeSwitch$5("sw1"),
		sw2: makeSwitch$5("sw2")
	},
	links: [{
		a: "sw1",
		aIf: UPLINK$2,
		b: "sw2",
		bIf: UPLINK$2,
		up: true
	}]
};
var cameraPath = {
	type: "l2.vlanReachable",
	vlanId: 30,
	fromDevice: "sw1",
	fromIf: CLIENT,
	toDevice: "sw2",
	toIf: CLIENT
};
var officePath = {
	type: "l2.vlanReachable",
	vlanId: 10,
	fromDevice: "sw1",
	fromIf: WORKING,
	toDevice: "sw2",
	toIf: WORKING
};
/** Learn teaches the investigative process, not the failed port or repair command. */
var ciscoShowDiagnosticScenario = {
	id: "cisco-show-diagnostic-basic",
	title: "Диагностика CLI: найди причину",
	description: "Заявка: между SW1 и SW2 недоступен сервис камер (VLAN 30), а офисная сеть (VLAN 10) работает. Выясните причину через CLI и восстановите путь, сохранив работающий сервис. Физические соединения модели исправны. Проверяется L2-модель, не реальный ping.",
	diagnostic: true,
	publicGoalLabels: [
		"Восстановить модельный L2-путь VLAN 30 между клиентскими портами",
		"Не нарушить работающий L2-путь VLAN 10",
		"Сохранить исправленную конфигурацию"
	],
	vendor: "cisco-ios",
	concepts: [
		"cisco-ios-show",
		"context-help",
		"tab",
		"diagnostics",
		"l2-path"
	],
	difficulty: 2,
	modesAllowed: [
		"learn",
		"drill",
		"task"
	],
	initialState: initialState$6,
	steps: [{
		id: "diagnose",
		instruction: "Соберите факты: сравните состояние интерфейсов, наличие VLAN и trunk на обоих устройствах. Используйте ? и TAB, если забыли синтаксис. Устраняйте только подтверждённую неисправность.",
		hint: "Алгоритм: 1) Сравните show interfaces status. 2) Уточните show interfaces <порт> для подозрительных интерфейсов. 3) Сверьте show vlan brief и show interfaces trunk на обоих узлах. 4) Исправьте расхождение, проверьте оба сервиса. Команды для ремонта и неисправный узел намеренно не названы.",
		explanation: "Неисправность находят сопоставлением административного состояния, VLAN и trunk на обоих концах. Наличие VLAN на trunk не доказывает состояние клиентского порта.",
		accept: [cameraPath, officePath]
	}, {
		id: "save",
		instruction: "Путь восстановлен и существующий сервис работает. Сохраните исправление.",
		hint: "Вернитесь в привилегированный режим и сохраните running-config; затем проверьте startup-config.",
		explanation: "Настройка уже действует, но без сохранения может потеряться при reload.",
		accept: [{
			type: "config.saved",
			device: "sw2"
		}]
	}],
	goals: [
		cameraPath,
		officePath,
		{
			type: "config.saved",
			device: "sw2"
		}
	],
	successMessage: "Диагностика завершена: VLAN 30 восстановлен по модели L2, VLAN 10 не пострадал, конфигурация сохранена. ICMP-трафик не эмулируется."
};
// src/cli-lab/scenarios/cisco-vlan-access.ts
function buildInitialState$2() {
	return {
		activeDeviceId: "sw1",
		links: [],
		devices: { sw1: {
			id: "sw1",
			hostname: "Switch",
			vendor: "cisco-ios",
			privilege: 0,
			modeCtx: { mode: "exec" },
			interfaces: {
				"FastEthernet0/1": {
					name: "FastEthernet0/1",
					adminUp: false,
					operUp: false,
					switchport: { mode: "unset" }
				},
				"FastEthernet0/2": {
					name: "FastEthernet0/2",
					adminUp: false,
					operUp: false,
					switchport: { mode: "unset" }
				}
			},
			vlans: { 1: {
				id: 1,
				name: "default",
				active: true
			} },
			routes: []
		} }
	};
}
var ciscoVlanAccessScenario = {
	id: "cisco-vlan-access-basic",
	title: "Access VLAN на порту",
	description: "Создайте VLAN 10 (имя Users), переведите FastEthernet0/1 в access VLAN 10 и поднимите порт (no shutdown).",
	vendor: "cisco-ios",
	concepts: [
		"vlan",
		"access-port",
		"cisco-ios-modes"
	],
	difficulty: 1,
	modesAllowed: [
		"learn",
		"drill",
		"task"
	],
	initialState: buildInitialState$2(),
	steps: [
		{
			id: "s1",
			instruction: "Войдите в privileged EXEC: enable",
			explanation: "Без enable недоступны configure terminal и show running-config.",
			hint: "enable",
			accept: [{
				type: "privilege",
				device: "sw1",
				min: 15
			}]
		},
		{
			id: "s2",
			instruction: "Откройте конфигурацию: configure terminal (или conf t)",
			explanation: "Глобальный config-режим — точка входа для VLAN и интерфейсов.",
			hint: "configure terminal",
			accept: [{
				type: "mode",
				device: "sw1",
				modes: [
					"config",
					"config-if",
					"config-vlan"
				]
			}]
		},
		{
			id: "s3",
			instruction: "Создайте VLAN 10 и задайте имя Users",
			explanation: "vlan 10 → name Users. VLAN появляется в таблице коммутатора.",
			hint: "vlan 10 → name Users → exit",
			accept: [{
				type: "vlan.exists",
				device: "sw1",
				vlanId: 10,
				name: "Users"
			}]
		},
		{
			id: "s4",
			instruction: "На FastEthernet0/1: access mode, access vlan 10, no shutdown",
			explanation: "Access-порт несёт один VLAN без тега 802.1Q для оконечного устройства.",
			hint: "interface FastEthernet0/1 → switchport mode access → switchport access vlan 10 → no shutdown",
			accept: [
				{
					type: "if.switchportMode",
					device: "sw1",
					ifName: "FastEthernet0/1",
					mode: "access"
				},
				{
					type: "if.accessVlan",
					device: "sw1",
					ifName: "FastEthernet0/1",
					vlanId: 10
				},
				{
					type: "if.admin",
					device: "sw1",
					ifName: "FastEthernet0/1",
					up: true
				}
			]
		}
	],
	goals: [
		{
			type: "vlan.exists",
			device: "sw1",
			vlanId: 10,
			name: "Users"
		},
		{
			type: "if.switchportMode",
			device: "sw1",
			ifName: "FastEthernet0/1",
			mode: "access"
		},
		{
			type: "if.accessVlan",
			device: "sw1",
			ifName: "FastEthernet0/1",
			vlanId: 10
		},
		{
			type: "if.admin",
			device: "sw1",
			ifName: "FastEthernet0/1",
			up: true
		}
	],
	successMessage: "Готово: VLAN 10 (Users), Fa0/1 access VLAN 10, порт admin up. Конфигурация выполнена; физический линк проверяется отдельно через show interfaces.",
	nextScenarioId: "cisco-access-vlan-svi-followup"
};
// src/cli-lab/scenarios/cisco-access-svi-followup.ts
/**
* Guided follow-up to cisco-vlan-access-basic.
* Initial configuration represents the successful Access VLAN exercise.
* No physical endpoint is modeled: SVI admin up does not imply line protocol up.
*/
var initialState$5 = {
	activeDeviceId: "sw1",
	links: [],
	devices: { sw1: {
		id: "sw1",
		hostname: "Switch",
		vendor: "cisco-ios",
		privilege: 0,
		modeCtx: { mode: "exec" },
		interfaces: {
			"FastEthernet0/1": {
				name: "FastEthernet0/1",
				adminUp: true,
				switchport: {
					mode: "access",
					accessVlan: 10
				}
			},
			"FastEthernet0/2": {
				name: "FastEthernet0/2",
				adminUp: false,
				switchport: { mode: "unset" }
			},
			Vlan10: {
				name: "Vlan10",
				adminUp: false
			}
		},
		vlans: {
			1: {
				id: 1,
				name: "default",
				active: true
			},
			10: {
				id: 10,
				name: "Users",
				active: true
			}
		},
		routes: []
	} }
};
var sviIp = {
	type: "if.ipv4",
	device: "sw1",
	ifName: "Vlan10",
	address: "192.168.10.2",
	prefix: 24
};
var sviAdmin = {
	type: "if.admin",
	device: "sw1",
	ifName: "Vlan10",
	up: true
};
var ciscoAccessSviFollowupScenario = {
	id: "cisco-access-vlan-svi-followup",
	title: "Продолжение Access VLAN: IP управления на SVI",
	description: "VLAN 10 (Users) и Fa0/1 access VLAN 10 уже настроены, как после предыдущего задания. Не меняя access-порт, добавьте логический interface Vlan10, назначьте коммутатору 192.168.10.2/24 и сохраните конфигурацию. Физическое подключение конечного устройства не моделируется, поэтому SVI может показывать down/down при admin up. Это не проверка ping.",
	vendor: "cisco-ios",
	concepts: [
		"vlan",
		"access-port",
		"svi",
		"ipv4",
		"cisco-ios-modes",
		"config-persistence"
	],
	difficulty: 1,
	modesAllowed: [
		"learn",
		"drill",
		"task"
	],
	initialState: initialState$5,
	steps: [{
		id: "select-svi-and-set-ip",
		instruction: "VLAN 10 уже существует. Выберите её логический IP-интерфейс SVI и задайте 192.168.10.2 с маской 255.255.255.0, затем выполните no shutdown.",
		hint: "Отличай vlan 10 (config-vlan) от interface vlan 10 (config-if). Начни с enable → configure terminal. В режиме config-if введи ip address ... и no shutdown.",
		explanation: "VLAN — L2-сегмент; interface Vlan10 — собственный L3-адрес коммутатора. no shutdown снимает административную блокировку, но не создаёт физический линк.",
		accept: [sviIp, sviAdmin]
	}, {
		id: "save-svi",
		instruction: "Проверьте IP через show ip interface brief и конфигурацию через show running-config. Сохраните running-config в startup-config.",
		hint: "end → show ip interface brief → show running-config → copy running-config startup-config. Статус line protocol down допустим: в этом стенде нет кабеля и подключённого соседа.",
		explanation: "Сохранённая конфигурация переживёт reload. Наличие IP на SVI не означает межвлановую маршрутизацию или достижимость соседей.",
		accept: [{
			type: "config.saved",
			device: "sw1"
		}]
	}],
	goals: [
		{
			type: "vlan.exists",
			device: "sw1",
			vlanId: 10,
			name: "Users"
		},
		{
			type: "if.accessVlan",
			device: "sw1",
			ifName: "FastEthernet0/1",
			vlanId: 10
		},
		{
			type: "if.admin",
			device: "sw1",
			ifName: "FastEthernet0/1",
			up: true
		},
		sviIp,
		sviAdmin,
		{
			type: "config.saved",
			device: "sw1"
		}
	],
	successMessage: "Готово: access VLAN 10 сохранена, Vlan10 получил 192.168.10.2/24 (admin up), running-config сохранена. Настоящая сетевая связность и ICMP здесь не проверяются.",
	nextScenarioId: "cisco-two-switch-management-svi"
};
// src/cli-lab/scenarios/cisco-trunk.ts
function buildInitialState$1() {
	return {
		activeDeviceId: "sw1",
		links: [],
		devices: { sw1: {
			id: "sw1",
			hostname: "Switch",
			vendor: "cisco-ios",
			privilege: 0,
			modeCtx: { mode: "exec" },
			interfaces: {
				"FastEthernet0/1": {
					name: "FastEthernet0/1",
					adminUp: false,
					operUp: false,
					switchport: { mode: "unset" }
				},
				"FastEthernet0/2": {
					name: "FastEthernet0/2",
					adminUp: false,
					operUp: false,
					switchport: { mode: "unset" }
				}
			},
			vlans: { 1: {
				id: 1,
				name: "default",
				active: true
			} },
			routes: []
		} }
	};
}
var ciscoTrunkScenario = {
	id: "cisco-trunk-basic",
	title: "Trunk 802.1Q",
	description: "Создайте VLAN 10 и 20. Переведите FastEthernet0/1 в trunk, разрешите VLAN 10,20 и поднимите порт (no shutdown).",
	vendor: "cisco-ios",
	concepts: [
		"vlan",
		"trunk",
		"802.1q",
		"cisco-ios-modes"
	],
	difficulty: 2,
	modesAllowed: [
		"learn",
		"drill",
		"task"
	],
	initialState: buildInitialState$1(),
	steps: [
		{
			id: "s1",
			instruction: "enable → configure terminal",
			explanation: "Конфигурация VLAN и портов — из global config.",
			hint: "enable → conf t",
			accept: [{
				type: "mode",
				device: "sw1",
				modes: [
					"config",
					"config-if",
					"config-vlan"
				]
			}]
		},
		{
			id: "s2",
			instruction: "Создайте VLAN 10 и VLAN 20",
			explanation: "Trunk несёт несколько VLAN; они должны существовать на коммутаторе.",
			hint: "vlan 10 → exit → vlan 20 → exit",
			accept: [{
				type: "vlan.exists",
				device: "sw1",
				vlanId: 10
			}, {
				type: "vlan.exists",
				device: "sw1",
				vlanId: 20
			}]
		},
		{
			id: "s3",
			instruction: "Fa0/1: switchport mode trunk",
			explanation: "Trunk-порт тегирует кадры 802.1Q (кроме native VLAN).",
			hint: "interface FastEthernet0/1 → switchport mode trunk",
			accept: [{
				type: "if.switchportMode",
				device: "sw1",
				ifName: "FastEthernet0/1",
				mode: "trunk"
			}]
		},
		{
			id: "s4",
			instruction: "Разрешите VLAN 10 и 20 на trunk и no shutdown",
			explanation: "switchport trunk allowed vlan 10,20 ограничивает список VLAN на линке.",
			hint: "switchport trunk allowed vlan 10,20 → no shutdown",
			accept: [{
				type: "if.trunkAllowed",
				device: "sw1",
				ifName: "FastEthernet0/1",
				vlans: [10, 20]
			}, {
				type: "if.admin",
				device: "sw1",
				ifName: "FastEthernet0/1",
				up: true
			}]
		}
	],
	goals: [
		{
			type: "vlan.exists",
			device: "sw1",
			vlanId: 10
		},
		{
			type: "vlan.exists",
			device: "sw1",
			vlanId: 20
		},
		{
			type: "if.switchportMode",
			device: "sw1",
			ifName: "FastEthernet0/1",
			mode: "trunk"
		},
		{
			type: "if.trunkAllowed",
			device: "sw1",
			ifName: "FastEthernet0/1",
			vlans: [10, 20]
		},
		{
			type: "if.admin",
			device: "sw1",
			ifName: "FastEthernet0/1",
			up: true
		}
	],
	successMessage: "Готово: VLAN 10/20, Fa0/1 trunk, allowed 10,20, порт admin up. Trunk настроен; его operational-состояние проверьте через show interfaces trunk."
};
// src/cli-lab/scenarios/cisco-l3-gateway.ts
function buildInitialState() {
	return {
		activeDeviceId: "r1",
		links: [],
		devices: { r1: {
			id: "r1",
			hostname: "Router",
			vendor: "cisco-ios",
			privilege: 0,
			modeCtx: { mode: "exec" },
			interfaces: {
				"GigabitEthernet0/0": {
					name: "GigabitEthernet0/0",
					adminUp: false,
					operUp: false
				},
				"GigabitEthernet0/1": {
					name: "GigabitEthernet0/1",
					adminUp: false,
					operUp: false
				}
			},
			vlans: {},
			routes: []
		} }
	};
}
var ciscoL3GatewayScenario = {
	id: "cisco-l3-gateway-basic",
	title: "IP-адрес и маршрут по умолчанию",
	description: "На Router: hostname R1, на GigabitEthernet0/0 адрес 192.168.10.1/24, no shutdown, default route via 192.168.10.254.",
	vendor: "cisco-ios",
	concepts: [
		"ipv4",
		"static-route",
		"interface-admin",
		"cisco-ios-modes"
	],
	difficulty: 1,
	modesAllowed: [
		"learn",
		"drill",
		"task"
	],
	initialState: buildInitialState(),
	steps: [
		{
			id: "s1",
			instruction: "enable → configure terminal",
			explanation: "Конфигурация интерфейсов и маршрутов выполняется из privileged → config.",
			hint: "enable → conf t",
			accept: [{
				type: "mode",
				device: "r1",
				modes: ["config", "config-if"]
			}]
		},
		{
			id: "s2",
			instruction: "Задайте hostname R1",
			explanation: "hostname виден в prompt и в running-config.",
			hint: "hostname R1",
			accept: [{
				type: "hostname",
				device: "r1",
				hostname: "R1"
			}]
		},
		{
			id: "s3",
			instruction: "Gi0/0: ip address 192.168.10.1 255.255.255.0 и no shutdown",
			explanation: "Маска 255.255.255.0 = /24. no shutdown снимает административное отключение; operational up требует описанного активного линка.",
			hint: "interface GigabitEthernet0/0 → ip address 192.168.10.1 255.255.255.0 → no shutdown",
			accept: [{
				type: "if.ipv4",
				device: "r1",
				ifName: "GigabitEthernet0/0",
				address: "192.168.10.1",
				prefix: 24
			}, {
				type: "if.admin",
				device: "r1",
				ifName: "GigabitEthernet0/0",
				up: true
			}]
		},
		{
			id: "s4",
			instruction: "Маршрут по умолчанию: ip route 0.0.0.0 0.0.0.0 192.168.10.254",
			explanation: "Default route (0.0.0.0/0) указывает next-hop для сетей, которых нет в таблице.",
			hint: "exit (из if) → ip route 0.0.0.0 0.0.0.0 192.168.10.254",
			accept: [{
				type: "route.exists",
				device: "r1",
				prefix: "0.0.0.0",
				prefixLen: 0,
				nextHop: "192.168.10.254"
			}]
		}
	],
	goals: [
		{
			type: "hostname",
			device: "r1",
			hostname: "R1"
		},
		{
			type: "if.ipv4",
			device: "r1",
			ifName: "GigabitEthernet0/0",
			address: "192.168.10.1",
			prefix: 24
		},
		{
			type: "if.admin",
			device: "r1",
			ifName: "GigabitEthernet0/0",
			up: true
		},
		{
			type: "route.exists",
			device: "r1",
			prefix: "0.0.0.0",
			prefixLen: 0,
			nextHop: "192.168.10.254"
		}
	],
	successMessage: "Готово: R1, Gi0/0 = 192.168.10.1/24 admin up, default route настроен via 192.168.10.254. Физическая связность не подтверждена; проверьте show interfaces."
};
// src/cli-lab/scenarios/cisco-two-switch-vlan.ts
function makeSwitch$4(id) {
	return {
		id,
		hostname: id.toUpperCase(),
		vendor: "cisco-ios",
		privilege: 0,
		modeCtx: { mode: "exec" },
		interfaces: Object.fromEntries(["FastEthernet0/1", "FastEthernet0/24"].map((name) => [name, {
			name,
			adminUp: false,
			operUp: false,
			switchport: { mode: "unset" }
		}])),
		vlans: { 1: {
			id: 1,
			name: "default",
			active: true
		} },
		routes: []
	};
}
var initialState$4 = {
	activeDeviceId: "sw1",
	devices: {
		sw1: makeSwitch$4("sw1"),
		sw2: makeSwitch$4("sw2")
	},
	links: [{
		a: "sw1",
		aIf: "FastEthernet0/24",
		b: "sw2",
		bIf: "FastEthernet0/24",
		up: true
	}]
};
var goal = {
	type: "l2.vlanReachable",
	vlanId: 10,
	fromDevice: "sw1",
	fromIf: "FastEthernet0/1",
	toDevice: "sw2",
	toIf: "FastEthernet0/1"
};
var ciscoTwoSwitchVlanScenario = {
	id: "cisco-two-switch-vlan10",
	title: "Два коммутатора · VLAN 10",
	description: "SW1 Fa0/24 ↔ SW2 Fa0/24. На обоих коммутаторах создайте VLAN 10, настройте Fa0/1 как access VLAN 10, Fa0/24 как trunk с VLAN 10 и включите оба порта. Переключайте консоль через SW1 / SW2.",
	vendor: "cisco-ios",
	concepts: [
		"vlan",
		"trunk",
		"access-port",
		"multi-device",
		"l2-path"
	],
	difficulty: 1,
	modesAllowed: [
		"learn",
		"drill",
		"task"
	],
	initialState: initialState$4,
	steps: [
		{
			id: "sw1-access",
			instruction: "На SW1 создайте VLAN 10, настройте Fa0/1 как access VLAN 10 и выполните no shutdown.",
			hint: "enable → conf t → vlan 10 → exit → interface fa0/1 → switchport mode access → switchport access vlan 10 → no shutdown",
			explanation: "SW1 подготовил порт конечного устройства.",
			accept: [
				{
					type: "vlan.exists",
					device: "sw1",
					vlanId: 10
				},
				{
					type: "if.accessVlan",
					device: "sw1",
					ifName: "FastEthernet0/1",
					vlanId: 10
				},
				{
					type: "if.admin",
					device: "sw1",
					ifName: "FastEthernet0/1",
					up: true
				}
			]
		},
		{
			id: "sw1-trunk",
			instruction: "На SW1 переведите Fa0/24 в trunk, разрешите VLAN 10 и включите порт.",
			hint: "exit → interface fa0/24 → switchport mode trunk → switchport trunk allowed vlan 10 → no shutdown",
			explanation: "На SW1 готова локальная сторона межкоммутаторного trunk.",
			accept: [{
				type: "if.trunkAllowed",
				device: "sw1",
				ifName: "FastEthernet0/24",
				vlans: [10]
			}, {
				type: "if.admin",
				device: "sw1",
				ifName: "FastEthernet0/24",
				up: true
			}]
		},
		{
			id: "sw2-access",
			instruction: "Переключите консоль на SW2. Создайте VLAN 10, настройте Fa0/1 как access VLAN 10 и включите порт.",
			hint: "Кнопка SW2 над терминалом → enable → conf t → vlan 10 → exit → interface fa0/1 → switchport access vlan 10 → no shutdown",
			explanation: "У второго коммутатора VLAN и access-порт настроены независимо от SW1.",
			accept: [
				{
					type: "vlan.exists",
					device: "sw2",
					vlanId: 10
				},
				{
					type: "if.accessVlan",
					device: "sw2",
					ifName: "FastEthernet0/1",
					vlanId: 10
				},
				{
					type: "if.admin",
					device: "sw2",
					ifName: "FastEthernet0/1",
					up: true
				}
			]
		},
		{
			id: "sw2-trunk",
			instruction: "На SW2 настройте Fa0/24 как trunk VLAN 10 и включите его. После этого проверьте сквозной путь.",
			hint: "interface fa0/24 → switchport mode trunk → switchport trunk allowed vlan 10 → no shutdown",
			explanation: "Оба конца trunk готовы, VLAN 10 проходит между access-портами по конфигурационной модели.",
			accept: [goal]
		},
		{
			id: "save-sw1",
			instruction: "L2-путь работает. Теперь сохраните конфигурацию SW1 в startup-config.",
			hint: "Выберите SW1 → end (если в config) → copy running-config startup-config",
			explanation: "Без сохранения изменения running-config могут быть потеряны после перезагрузки.",
			accept: [{
				type: "config.saved",
				device: "sw1"
			}]
		},
		{
			id: "save-sw2",
			instruction: "Сохраните конфигурацию SW2. Можно использовать write memory.",
			hint: "Выберите SW2 → end (если в config) → write memory",
			explanation: "Сохранение выполняется отдельно на каждом коммутаторе.",
			accept: [{
				type: "config.saved",
				device: "sw2"
			}]
		}
	],
	goals: [
		goal,
		{
			type: "config.saved",
			device: "sw1"
		},
		{
			type: "config.saved",
			device: "sw2"
		}
	],
	successMessage: "Путь VLAN 10 подтверждён по конфигурации и настройки обоих коммутаторов сохранены в startup-config. Ping не эмулируется."
};
// src/cli-lab/scenarios/cisco-two-switch-trunk-diagnostics.ts
var VLAN10 = "FastEthernet0/1";
var VLAN20 = "FastEthernet0/2";
var UPLINK$1 = "FastEthernet0/24";
function makeSwitch$3(id) {
	const permitted = id === "sw1" ? [10, 20] : [10];
	return {
		id,
		hostname: id.toUpperCase(),
		vendor: "cisco-ios",
		privilege: 0,
		modeCtx: { mode: "exec" },
		interfaces: {
			[VLAN10]: {
				name: VLAN10,
				adminUp: true,
				operUp: true,
				switchport: {
					mode: "access",
					accessVlan: 10
				}
			},
			[VLAN20]: {
				name: VLAN20,
				adminUp: true,
				operUp: true,
				switchport: {
					mode: "access",
					accessVlan: 20
				}
			},
			[UPLINK$1]: {
				name: UPLINK$1,
				adminUp: true,
				operUp: true,
				switchport: {
					mode: "trunk",
					trunkAllowed: permitted
				}
			}
		},
		vlans: {
			1: {
				id: 1,
				name: "default",
				active: true
			},
			10: {
				id: 10,
				name: "STAFF",
				active: true
			},
			20: {
				id: 20,
				name: "CAMERAS",
				active: true
			}
		},
		routes: []
	};
}
var initialState$3 = {
	activeDeviceId: "sw1",
	devices: {
		sw1: makeSwitch$3("sw1"),
		sw2: makeSwitch$3("sw2")
	},
	links: [{
		a: "sw1",
		aIf: UPLINK$1,
		b: "sw2",
		bIf: UPLINK$1,
		up: true
	}]
};
var vlan10Path = {
	type: "l2.vlanReachable",
	vlanId: 10,
	fromDevice: "sw1",
	fromIf: VLAN10,
	toDevice: "sw2",
	toIf: VLAN10
};
var vlan20Path = {
	type: "l2.vlanReachable",
	vlanId: 20,
	fromDevice: "sw1",
	fromIf: VLAN20,
	toDevice: "sw2",
	toIf: VLAN20
};
/** Deliberately do not name the faulty device or interface in learner-facing text. */
var ciscoTwoSwitchTrunkDiagnosticScenario = {
	id: "cisco-two-switch-vlan-selective-diagnostics",
	title: "Два коммутатора · частичная потеря связи",
	description: "SW1 Fa0/24 ↔ SW2 Fa0/24. На обоих коммутаторах Fa0/1 — клиенты VLAN 10, Fa0/2 — клиенты VLAN 20. После изменений VLAN 10 работает, VLAN 20 потеряла сквозную L2-связность. Линки физически подняты. Определите причину, исправьте её, не нарушив VLAN 10, и сохраните результат. Проверяется модель L2-конфигурации, а не ICMP.",
	diagnostic: true,
	publicGoalLabels: [
		"Восстановить сквозной L2-путь VLAN 20",
		"Сохранить рабочий L2-путь VLAN 10",
		"Сохранить конфигурацию на устройстве с изменениями"
	],
	vendor: "cisco-ios",
	concepts: [
		"vlan",
		"trunk",
		"diagnostics",
		"multi-device",
		"l2-path"
	],
	difficulty: 2,
	modesAllowed: [
		"learn",
		"drill",
		"task"
	],
	initialState: initialState$3,
	steps: [{
		id: "investigate",
		instruction: "На обоих коммутаторах выясните, почему одна VLAN проходит, а другая — нет. Исправьте подтверждённую настройку, сохранив связь в обеих VLAN.",
		hint: "Алгоритм: 1) Сравните show interfaces status. 2) Проверьте show vlan brief на каждом узле. 3) Сопоставьте show interfaces trunk на обоих концах. 4) Исправьте только подтверждённое расхождение и проверьте обе VLAN.",
		explanation: "На исправном trunk проверяются не только состояние порта и наличие VLAN, но и разрешённые VLAN на обоих концах.",
		accept: [vlan20Path, vlan10Path]
	}, {
		id: "save",
		instruction: "Сквозные пути обеих VLAN восстановлены. Сохраните running-config на устройстве, где меняли конфигурацию.",
		hint: "Выполните на устройстве с изменениями: end → copy running-config startup-config или write memory. Проверить сохранение можно show startup-config.",
		explanation: "Running-config действует сразу, но может потеряться при перезагрузке без сохранения.",
		accept: [{
			type: "config.saved",
			device: "sw2"
		}]
	}],
	goals: [
		vlan20Path,
		vlan10Path,
		{
			type: "config.saved",
			device: "sw2"
		}
	],
	successMessage: "По модели L2-конфигурации обе VLAN проходят между SW1 и SW2, другие VLAN не потеряны, изменения сохранены. ICMP и реальный трафик не эмулируются."
};
// src/cli-lab/scenarios/cisco-two-switch-svi.ts
var ACCESS = "FastEthernet0/1";
var UPLINK = "FastEthernet0/24";
var SVI = "Vlan10";
var VLAN = 10;
function makeSwitch$2(id) {
	return {
		id,
		hostname: id.toUpperCase(),
		vendor: "cisco-ios",
		privilege: 0,
		modeCtx: { mode: "exec" },
		interfaces: {
			[ACCESS]: {
				name: ACCESS,
				adminUp: false,
				switchport: { mode: "unset" }
			},
			[UPLINK]: {
				name: UPLINK,
				adminUp: false,
				switchport: { mode: "unset" }
			},
			[SVI]: {
				name: SVI,
				adminUp: false
			}
		},
		vlans: { 1: {
			id: 1,
			name: "default",
			active: true
		} },
		routes: []
	};
}
var initialState$2 = {
	activeDeviceId: "sw1",
	devices: {
		sw1: makeSwitch$2("sw1"),
		sw2: makeSwitch$2("sw2")
	},
	links: [{
		a: "sw1",
		aIf: UPLINK,
		b: "sw2",
		bIf: UPLINK,
		up: true
	}]
};
var l2Path = {
	type: "l2.vlanReachable",
	vlanId: VLAN,
	fromDevice: "sw1",
	fromIf: ACCESS,
	toDevice: "sw2",
	toIf: ACCESS
};
function switchGoals(id, address) {
	return [
		{
			type: "vlan.exists",
			device: id,
			vlanId: VLAN
		},
		{
			type: "if.accessVlan",
			device: id,
			ifName: ACCESS,
			vlanId: VLAN
		},
		{
			type: "if.admin",
			device: id,
			ifName: ACCESS,
			up: true
		},
		{
			type: "if.trunkAllowed",
			device: id,
			ifName: UPLINK,
			vlans: [VLAN]
		},
		{
			type: "if.admin",
			device: id,
			ifName: UPLINK,
			up: true
		},
		{
			type: "if.ipv4",
			device: id,
			ifName: SVI,
			address,
			prefix: 24
		},
		{
			type: "if.admin",
			device: id,
			ifName: SVI,
			up: true
		}
	];
}
var sw1Goals = switchGoals("sw1", "192.168.10.2");
var sw2Goals = switchGoals("sw2", "192.168.10.3");
var ciscoTwoSwitchSviScenario = {
	id: "cisco-two-switch-management-svi",
	title: "С нуля: два Cisco, VLAN и IP управления",
	description: "Два L2-коммутатора SW1 и SW2 соединены через Fa0/24. Настройте VLAN 10, клиентские Fa0/1, trunk и IP управления на interface Vlan10: SW1 — 192.168.10.2/24, SW2 — 192.168.10.3/24. Проверьте конфигурационный L2-путь и сохраните настройки на обоих устройствах. Команда ping проверяет ограниченную модель IP-связности SVI; ARP и настоящие ICMP-пакеты не эмулируются, локальный autostate SVI оценивается по поднятому порту его VLAN; сквозной путь проверяется отдельно (учитывается устойчивое состояние CST).",
	vendor: "cisco-ios",
	concepts: [
		"cisco-ios-modes",
		"vlan",
		"trunk",
		"access-port",
		"svi",
		"ipv4",
		"multi-device",
		"l2-path",
		"config-persistence"
	],
	difficulty: 2,
	modesAllowed: [
		"learn",
		"drill",
		"task"
	],
	initialState: initialState$2,
	steps: [
		{
			id: "sw1-layer2",
			instruction: "На SW1 создайте VLAN 10. Настройте Fa0/1 как access VLAN 10, Fa0/24 как trunk только с VLAN 10; включите оба порта.",
			hint: "Порядок: privileged → global config → vlan → interface access → interface trunk. Проверяйте show vlan brief и show interfaces trunk.",
			explanation: "Созданы VLAN и оба типа портов. Линия станет операционно up только когда настроен и включён её второй конец.",
			accept: sw1Goals.slice(0, 5)
		},
		{
			id: "sw1-svi",
			instruction: "На SW1 создайте IP-интерфейс управления Vlan10 с адресом 192.168.10.2/24 и административно включите его.",
			hint: "В global config выберите interface vlan 10. Затем задайте адрес с маской 255.255.255.0; снимите shutdown. Посмотрите show ip interface brief.",
			explanation: "SVI — виртуальный интерфейс VLAN. На L2-коммутаторе IP SVI нужен для управления и не включает межвлановую маршрутизацию.",
			accept: sw1Goals.slice(5)
		},
		{
			id: "sw2-layer2",
			instruction: "Перейдите в консоль SW2, создайте VLAN 10 и настройте access Fa0/1, trunk Fa0/24 и no shutdown для обоих портов.",
			hint: "Поменяйте выбранную консоль, получите privileged-доступ; повторите настройку двух типов портов, затем проверьте show interfaces trunk.",
			explanation: "Два конца trunk настроены независимо; совпадение VLAN и allowed list позволяет проверить сквозной L2-путь.",
			accept: sw2Goals.slice(0, 5)
		},
		{
			id: "sw2-svi",
			instruction: "На SW2 назначьте Vlan10 адрес 192.168.10.3/24 и выполните no shutdown.",
			hint: "Используйте interface vlan 10, затем ip address и no shutdown. IP должен отличаться от адреса SW1.",
			explanation: "У каждого коммутатора свой IP управления в одной подсети; это ещё не подтверждает связность без работающего trunk.",
			accept: sw2Goals.slice(5)
		},
		{
			id: "l2-verify",
			instruction: "Проверьте VLAN, trunk, IP и выполните ping 192.168.10.3 с SW1 (и ping 192.168.10.2 с SW2). Подтвердите IP-связность SVI через проверку целей стенда.",
			hint: "Используйте show vlan brief, show interfaces trunk, show ip interface brief и ping <IP соседа>. Результат ping — модель конфигурации SVI/IPv4, не настоящие ICMP-пакеты.",
			explanation: "Критерий — сквозной L2-путь и двусторонняя IPv4-связность SVI по реальным настройкам VLAN, trunk, масок и линков в модели.",
			accept: [
				l2Path,
				{
					type: "ipv4.sviReachable",
					device: "sw1",
					destination: "192.168.10.3"
				},
				{
					type: "ipv4.sviReachable",
					device: "sw2",
					destination: "192.168.10.2"
				}
			]
		},
		{
			id: "save-both",
			instruction: "Сохраните running-config на SW1 и SW2 в startup-config.",
			hint: "В privileged-режиме каждого коммутатора выполните copy running-config startup-config или write memory; проверьте show startup-config.",
			explanation: "После изменения конфигурации её нужно сохранять отдельно на каждом устройстве.",
			accept: [{
				type: "config.saved",
				device: "sw1"
			}, {
				type: "config.saved",
				device: "sw2"
			}]
		}
	],
	goals: [
		...sw1Goals,
		...sw2Goals,
		l2Path,
		{
			type: "ipv4.sviReachable",
			device: "sw1",
			destination: "192.168.10.3"
		},
		{
			type: "ipv4.sviReachable",
			device: "sw2",
			destination: "192.168.10.2"
		},
		{
			type: "config.saved",
			device: "sw1"
		},
		{
			type: "config.saved",
			device: "sw2"
		}
	],
	successMessage: "SW1 и SW2 настроены: VLAN 10, trunk и оба SVI IP записаны; конфигурационный L2-путь проверен, startup-config обоих сохранены. Ping подтверждён моделью конфигурации SVI/IPv4; реальный ICMP не эмулируется, а локальный SVI autostate учитывает CST forwarding."
};
// src/cli-lab/scenarios/cisco-three-switch-missing-vlan.ts
var A$1 = "FastEthernet0/1";
var LEFT$1 = "FastEthernet0/23";
var RIGHT$1 = "FastEthernet0/24";
function makeSwitch$1(id, hasAccess) {
	const ports = hasAccess ? [A$1] : [];
	if (id !== "sw1") ports.push(LEFT$1);
	if (id !== "sw3") ports.push(RIGHT$1);
	const interfaces = {};
	for (const name of ports) interfaces[name] = {
		name,
		adminUp: true,
		operUp: true,
		switchport: name === A$1 ? {
			mode: "access",
			accessVlan: 10
		} : {
			mode: "trunk",
			trunkAllowed: [10]
		}
	};
	const vlans = { 1: {
		id: 1,
		name: "default",
		active: true
	} };
	if (id !== "sw2") vlans[10] = {
		id: 10,
		name: "USERS",
		active: true
	};
	return {
		id,
		hostname: id.toUpperCase(),
		vendor: "cisco-ios",
		privilege: 0,
		modeCtx: { mode: "exec" },
		interfaces,
		vlans,
		routes: []
	};
}
var initialState$1 = {
	activeDeviceId: "sw1",
	devices: {
		sw1: makeSwitch$1("sw1", true),
		sw2: makeSwitch$1("sw2", false),
		sw3: makeSwitch$1("sw3", true)
	},
	links: [{
		a: "sw1",
		aIf: RIGHT$1,
		b: "sw2",
		bIf: LEFT$1,
		up: true
	}, {
		a: "sw2",
		aIf: RIGHT$1,
		b: "sw3",
		bIf: LEFT$1,
		up: true
	}]
};
var pathGoal = {
	type: "l2.vlanReachable",
	vlanId: 10,
	fromDevice: "sw1",
	fromIf: A$1,
	toDevice: "sw3",
	toIf: A$1
};
var ciscoThreeSwitchMissingVlanScenario = {
	id: "cisco-three-switch-l2-diagnostics",
	title: "Три коммутатора · нет связи",
	description: "SW1 Fa0/24 ↔ SW2 Fa0/23, SW2 Fa0/24 ↔ SW3 Fa0/23. Устройства в VLAN 10 на краях сети потеряли L2-связность. Проверьте конфигурацию и состояние всех трёх коммутаторов, определите причину и восстановите путь. Проверяется модель L2-конфигурации, не ICMP.",
	diagnostic: true,
	publicGoalLabels: ["Восстановить L2-путь VLAN 10 между крайними устройствами", "Сохранить исправленную конфигурацию"],
	vendor: "cisco-ios",
	concepts: [
		"vlan",
		"trunk",
		"diagnostics",
		"multi-device",
		"l2-path"
	],
	difficulty: 2,
	modesAllowed: [
		"learn",
		"drill",
		"task"
	],
	initialState: initialState$1,
	steps: [{
		id: "investigate-and-fix",
		instruction: "Определите, на каком участке нарушена связность VLAN 10. Сравните состояние интерфейсов, VLAN и trunk на SW1, SW2 и SW3; затем устраните найденную причину.",
		explanation: "Allowed VLAN на trunk ещё не означает, что VLAN существует и активен на промежуточном коммутаторе.",
		hint: "Алгоритм: 1) Проверьте show interfaces status на каждом узле. 2) Сравните show vlan brief и show interfaces trunk. 3) Найдите расхождение на пути SW1 → SW3. 4) Исправьте только то, что подтверждено диагностикой.",
		accept: [pathGoal]
	}, {
		id: "save-repair",
		instruction: "Путь восстановлен. Сохраните конфигурацию на устройстве, где выполняли исправление.",
		hint: "На устройстве с изменениями: end → copy running-config startup-config (или write memory). Проверить можно через show startup-config.",
		explanation: "Оперативная конфигурация работает сразу, но сохранение — отдельное действие.",
		accept: [{
			type: "config.saved",
			device: "sw2"
		}]
	}],
	goals: [pathGoal, {
		type: "config.saved",
		device: "sw2"
	}],
	successMessage: "VLAN 10 проходит через SW1 → SW2 → SW3 по модели L2-конфигурации; исправление SW2 сохранено в startup-config. Ping не эмулируется."
};
// src/cli-lab/scenarios/cisco-four-switch-host-ring.ts
var A = "FastEthernet0/1";
var B = "FastEthernet0/2";
var LEFT = "FastEthernet0/23";
var RIGHT = "FastEthernet0/24";
var mask = "255.255.255.0";
function makeSwitch(index) {
	const n = index + 1;
	return {
		id: `sw${n}`,
		hostname: `Switch${n}`,
		vendor: "cisco-ios",
		privilege: 0,
		modeCtx: { mode: "exec" },
		stp: { priority: 32768 },
		interfaces: {
			[A]: {
				name: A,
				adminUp: true,
				switchport: {
					mode: "access",
					accessVlan: 10
				}
			},
			[B]: {
				name: B,
				adminUp: true,
				switchport: {
					mode: "access",
					accessVlan: 20
				}
			},
			[LEFT]: {
				name: LEFT,
				adminUp: true,
				switchport: {
					mode: "trunk",
					trunkAllowed: [10, 20]
				}
			},
			[RIGHT]: {
				name: RIGHT,
				adminUp: true,
				switchport: {
					mode: "trunk",
					trunkAllowed: [10, 20]
				}
			},
			Vlan10: {
				name: "Vlan10",
				adminUp: true,
				ipv4: {
					address: `192.168.10.${n}`,
					prefix: 24,
					mask
				}
			},
			Vlan20: {
				name: "Vlan20",
				adminUp: true,
				ipv4: {
					address: `192.168.20.${n}`,
					prefix: 24,
					mask
				}
			}
		},
		vlans: {
			1: {
				id: 1,
				name: "default",
				active: true
			},
			10: {
				id: 10,
				name: "USERS10",
				active: true
			},
			20: {
				id: 20,
				name: "USERS20",
				active: true
			}
		},
		routes: []
	};
}
function makePc(sw, vlan) {
	const n = sw + 10;
	const name = `PC${sw}-V${vlan}`;
	return {
		id: `pc${sw}v${vlan}`,
		hostname: name,
		vendor: "linux-host",
		privilege: 0,
		modeCtx: { mode: "exec" },
		interfaces: { Ethernet0: {
			name: "Ethernet0",
			adminUp: true,
			ipv4: {
				address: `192.168.${vlan}.${n}`,
				prefix: 24,
				mask
			}
		} },
		vlans: {},
		routes: []
	};
}
var devices = {};
for (let n = 1; n <= 4; n++) {
	devices[`sw${n}`] = makeSwitch(n - 1);
	devices[`pc${n}v10`] = makePc(n, 10);
	devices[`pc${n}v20`] = makePc(n, 20);
}
var links = [
	{
		a: "sw1",
		aIf: RIGHT,
		b: "sw2",
		bIf: LEFT,
		up: true
	},
	{
		a: "sw2",
		aIf: RIGHT,
		b: "sw3",
		bIf: LEFT,
		up: true
	},
	{
		a: "sw3",
		aIf: RIGHT,
		b: "sw4",
		bIf: LEFT,
		up: true
	},
	{
		a: "sw4",
		aIf: RIGHT,
		b: "sw1",
		bIf: LEFT,
		up: true
	}
];
for (let n = 1; n <= 4; n++) for (const [vlan, port] of [[10, A], [20, B]]) links.push({
	a: `sw${n}`,
	aIf: port,
	b: `pc${n}v${vlan}`,
	bIf: "Ethernet0",
	up: true
});
var initialState = {
	activeDeviceId: "sw1",
	devices,
	links
};
var hostGoals = [
	{
		type: "ipv4.hostReachable",
		fromHost: "pc1v10",
		toHost: "pc3v10"
	},
	{
		type: "ipv4.hostReachable",
		fromHost: "pc2v10",
		toHost: "pc4v10"
	},
	{
		type: "ipv4.hostReachable",
		fromHost: "pc1v20",
		toHost: "pc3v20"
	},
	{
		type: "ipv4.hostReachable",
		fromHost: "pc2v20",
		toHost: "pc4v20"
	}
];
var ciscoFourSwitchHostRingScenario = {
	id: "cisco-four-switch-host-ring",
	title: "Кольцо: 4 Cisco, 8 ПК, VLAN 10/20 и STP",
	description: "Четыре коммутатора образуют физическое кольцо, к каждому подключены два ПК (VLAN 10 и 20). IP, VLAN, trunk и SVI уже настроены. В CLI выберите Root Bridge, проверьте CST и сетевую доступность ПК. Можно отключить один межкоммутаторный кабель на схеме и проверить перестроение дерева. ПК — фиксированные хосты с IP, не CLI Cisco. IPv4 и L2 проверяются моделью конфигурации/forwarding, без ARP, FDB и настоящих ICMP.",
	vendor: "cisco-ios",
	concepts: [
		"stp",
		"vlan",
		"trunk",
		"svi",
		"ipv4",
		"l2-path",
		"multi-device"
	],
	difficulty: 3,
	modesAllowed: [
		"learn",
		"drill",
		"task"
	],
	allowLinkToggle: true,
	initialState,
	steps: [
		{
			id: "root",
			instruction: "Сделайте Switch1 корнем единого CST, установив spanning-tree vlan 1 priority 4096. Убедитесь в результате через show spanning-tree.",
			hint: "Выбери Switch1 → enable → configure terminal → spanning-tree vlan 1 priority 4096 → end → show spanning-tree",
			explanation: "Устойчивое дерево CST рассчитало роли портов при новом приоритете Bridge ID.",
			accept: [{
				type: "stp.bridgePriority",
				device: "sw1",
				priority: 4096
			}]
		},
		{
			id: "hosts",
			instruction: "По данным схемы и CLI убедитесь, что ПК в каждой VLAN связаны через кольцо; VLAN 10 и VLAN 20 друг с другом напрямую не маршрутизируются.",
			hint: "Сравни show spanning-tree, show interfaces trunk, show vlan brief и подсветку линий. Для теста обрыва используйте кнопки линии на схеме.",
			explanation: "В обеих VLAN есть сквозные пути по интерфейсам Forwarding; Blocking предотвращает петлю.",
			accept: hostGoals
		},
		{
			id: "save",
			instruction: "Сохраните изменённую конфигурацию Switch1, чтобы назначение корня сохранилось после reload.",
			hint: "На Switch1: copy running-config startup-config или write memory.",
			explanation: "Приоритет CST зафиксирован в startup-config, L2-путь остаётся работоспособным.",
			accept: [{
				type: "config.saved",
				device: "sw1"
			}]
		}
	],
	goals: [
		{
			type: "stp.bridgePriority",
			device: "sw1",
			priority: 4096
		},
		...hostGoals,
		{
			type: "config.saved",
			device: "sw1"
		}
	],
	successMessage: "Switch1 стал корнем CST, обе VLAN связны по модели IP/L2/STP, конфигурация сохранена. Это модель без настоящих ICMP/ARP."
};
// src/labs-workbench/engines/ciscoBridge.ts
/**
* Adapter bridging the REAL 39-command Cisco IOS simulator from legacy NetOps
* (`src/cli-lab/engine/*`, `src/cli-lab/vendors/cisco-ios/*`, `src/cli-lab/scenarios/*`)
* into the NetOps Academy Lab Core lifecycle & Unified Topology projection.
*/
function buildFreeSandboxScenario() {
	const base = structuredClone(ciscoFourSwitchHostRingScenario.initialState);
	for (const swId of [
		"sw1",
		"sw2",
		"sw3",
		"sw4"
	]) {
		const sw = base.devices[swId];
		if (!sw) continue;
		sw.privilege = 15;
		sw.modeCtx = { mode: "privileged" };
		sw.vlans[10] = {
			id: 10,
			name: "OFFICE",
			active: true
		};
		sw.vlans[20] = {
			id: 20,
			name: "SERVERS",
			active: true
		};
		sw.interfaces["Vlan10"] = {
			name: "Vlan10",
			adminUp: true,
			ipv4: {
				address: `10.10.10.${swId === "sw1" ? 1 : swId === "sw2" ? 2 : swId === "sw3" ? 3 : 4}`,
				prefix: 24,
				mask: "255.255.255.0"
			}
		};
	}
	return {
		id: "netops-sandbox-four-switch-ring",
		title: "Свободный полигон: 4 коммутатора, 8 Linux-хостов и STP",
		description: "Полноценная свободная практика без ограничений по шагам: управляйте всеми 4 Cisco-коммутаторами, подключайтесь к Linux-хостам PC1–PC8, рвите физические линки на топологии и наблюдайте пересчёт CST Spanning Tree и пути пакетов.",
		vendor: "cisco-ios",
		concepts: [
			"vlan",
			"trunk",
			"stp",
			"svi",
			"linux-host",
			"free-practice"
		],
		difficulty: 2,
		modesAllowed: [
			"learn",
			"drill",
			"task"
		],
		initialState: base,
		steps: [{
			id: "sandbox-explore",
			instruction: "Свободная практика: настройте STP priority, VLAN или протестируйте отказ линка прямо на схеме.",
			hint: "Попробуйте: show spanning-tree, show vlan brief, ping 10.10.10.2, или кликните по ПК PC1 для открытия Linux-консоли.",
			explanation: "Все изменения немедленно отражаются в модели STP, таблице портов и трассировке пакетов.",
			accept: []
		}],
		goals: [],
		successMessage: "Свободный полигон активен."
	};
}
var CLI_SCENARIO_CATALOG = [
	{
		scenario: ciscoFourSwitchHostRingScenario,
		category: "STP и отказоустойчивость",
		legacyFile: "src/cli-lab/scenarios/cisco-four-switch-host-ring.ts",
		revision: 1
	},
	{
		scenario: ciscoTwoSwitchSviScenario,
		category: "L3 и SVI",
		legacyFile: "src/cli-lab/scenarios/cisco-two-switch-svi.ts",
		revision: 1
	},
	{
		scenario: ciscoThreeSwitchMissingVlanScenario,
		category: "L2 VLAN и Trunk",
		legacyFile: "src/cli-lab/scenarios/cisco-three-switch-missing-vlan.ts",
		revision: 1
	},
	{
		scenario: ciscoTwoSwitchTrunkDiagnosticScenario,
		category: "L2 VLAN и Trunk",
		legacyFile: "src/cli-lab/scenarios/cisco-two-switch-trunk-diagnostics.ts",
		revision: 1
	},
	{
		scenario: ciscoTwoSwitchVlanScenario,
		category: "L2 VLAN и Trunk",
		legacyFile: "src/cli-lab/scenarios/cisco-two-switch-vlan.ts",
		revision: 1
	},
	{
		scenario: ciscoTrunkScenario,
		category: "L2 VLAN и Trunk",
		legacyFile: "src/cli-lab/scenarios/cisco-trunk.ts",
		revision: 1
	},
	{
		scenario: ciscoVlanAccessScenario,
		category: "L2 VLAN и Trunk",
		legacyFile: "src/cli-lab/scenarios/cisco-vlan-access.ts",
		revision: 1
	},
	{
		scenario: ciscoAccessSviFollowupScenario,
		category: "L3 и SVI",
		legacyFile: "src/cli-lab/scenarios/cisco-access-svi-followup.ts",
		revision: 1
	},
	{
		scenario: ciscoL3GatewayScenario,
		category: "L3 и SVI",
		legacyFile: "src/cli-lab/scenarios/cisco-l3-gateway.ts",
		revision: 1
	},
	{
		scenario: ciscoShowDiagnosticScenario,
		category: "Основы IOS",
		legacyFile: "src/cli-lab/scenarios/cisco-show-diagnostic.ts",
		revision: 1
	},
	{
		scenario: ciscoIosModesScenario,
		category: "Основы IOS",
		legacyFile: "src/cli-lab/scenarios/cisco-ios-modes.ts",
		revision: 1
	},
	{
		scenario: buildFreeSandboxScenario(),
		category: "Свободная практика",
		legacyFile: "sandbox (derived from cisco-four-switch-host-ring)",
		revision: 1,
		isSandbox: true
	}
];
var CISCO_LAB_ADAPTER_REF = {
	id: "legacy-cisco-ios-engine-adapter",
	revision: 2
};
function createCiscoLabEngine(scenario) {
	return new LabEngine(ciscoIosProfile, ciscoIosCommands, structuredClone(scenario.initialState));
}
/** Compact canonical Lab Core v1 snapshot (excludes ephemeral terminal scrollback & UI layout). */
function buildCompactCliSnapshot(scenario, state, attemptId, resetIndex) {
	const compactDevices = {};
	for (const [id, dev] of Object.entries(state.devices)) compactDevices[id] = {
		hostname: dev.hostname,
		vendor: dev.vendor,
		mode: dev.modeCtx.mode,
		privilege: dev.privilege,
		stpPriority: dev.stp?.priority ?? 32768,
		vlans: Object.keys(dev.vlans).map(Number),
		saved: !hasUnsavedChanges(dev),
		interfaces: Object.fromEntries(Object.entries(dev.interfaces).map(([name, iface]) => [name, {
			up: iface.adminUp,
			mode: iface.switchport?.mode,
			vlan: iface.switchport?.accessVlan,
			trunk: iface.switchport?.trunkAllowed,
			ip: iface.ipv4 ? `${iface.ipv4.address}/${iface.ipv4.prefix}` : void 0
		}])),
		routes: dev.routes.map((r) => `${r.prefix}/${r.prefixLen}>${r.nextHop}`)
	};
	return {
		schema: 1,
		attemptId,
		resetIndex,
		scenarioRef: {
			id: scenario.id,
			revision: 1
		},
		adapterRef: CISCO_LAB_ADAPTER_REF,
		topologyRef: {
			id: `topology-${scenario.id}`,
			revision: 1
		},
		state: {
			activeDeviceId: state.activeDeviceId,
			devices: compactDevices,
			linksUp: state.links.map((l) => l.up)
		}
	};
}
function buildCliObservation(scenario, state, attemptId, resetIndex) {
	const { allPassed, results } = evaluateGoals(state, scenario.goals);
	const goalIds = results.map((r, idx) => r.passed ? `goal-${idx + 1}-${r.predicate.type.replace(/[^a-z0-9]/gi, "-")}` : null).filter((id) => id !== null);
	return {
		results,
		observation: {
			kind: "lab-observation",
			execution: "simulation",
			credit: "none",
			attemptId,
			resetIndex,
			scenarioRef: {
				id: scenario.id,
				revision: 1
			},
			adapterRef: CISCO_LAB_ADAPTER_REF,
			topologyRef: {
				id: `topology-${scenario.id}`,
				revision: 1
			},
			practiceRef: {
				id: `practice-${scenario.id}`,
				revision: 1
			},
			passed: scenario.goals.length > 0 && allPassed,
			goalIds
		}
	};
}
/**
* Computes the exact L2/STP forwarding hop list between two hosts or switches
* for live visual animation on the TopologyCanvas.
*/
function traceNetworkPath(state, fromId, toId) {
	const srcDev = state.devices[fromId];
	const dstDev = state.devices[toId];
	if (!srcDev || !dstDev) return {
		fromId,
		toId,
		reachable: false,
		hops: [],
		summary: "Узел не найден в топологии."
	};
	if (srcDev.vendor === "linux-host" && dstDev.vendor === "linux-host") {
		const check = checkHostIpv4Reachability(state, fromId, toId);
		const vlanId = check.vlanId;
		const tree = deriveSpanningTree(state);
		const findAttachment = (hostId) => {
			const idx = state.links.findIndex((l) => l.a === hostId || l.b === hostId);
			if (idx === -1) return null;
			const link = state.links[idx];
			return {
				linkIndex: idx,
				swId: link.a === hostId ? link.b : link.a,
				up: link.up
			};
		};
		const attA = findAttachment(fromId);
		const attB = findAttachment(toId);
		if (!attA || !attB) return {
			fromId,
			toId,
			reachable: false,
			vlanId,
			hops: [],
			summary: check.detail
		};
		if (!vlanId) return {
			fromId,
			toId,
			reachable: false,
			hops: [{
				fromId,
				toId: attA.swId,
				linkIndex: attA.linkIndex,
				status: "blocked",
				note: check.detail
			}],
			summary: check.detail
		};
		const parent = /* @__PURE__ */ new Map();
		const visited = /* @__PURE__ */ new Set([attA.swId]);
		const queue = [attA.swId];
		let found = attA.swId === attB.swId;
		while (queue.length && !found) {
			const cur = queue.shift();
			for (let i = 0; i < state.links.length; i += 1) {
				const link = state.links[i];
				const peer = link.a === cur ? link.b : link.b === cur ? link.a : null;
				if (!peer || visited.has(peer)) continue;
				if (state.devices[peer]?.vendor !== "cisco-ios") continue;
				if (isStpLinkForwarding(state, tree, link, vlanId)) {
					visited.add(peer);
					parent.set(peer, {
						prev: cur,
						linkIndex: i
					});
					if (peer === attB.swId) {
						found = true;
						break;
					}
					queue.push(peer);
				}
			}
		}
		const hops = [{
			fromId,
			toId: attA.swId,
			linkIndex: attA.linkIndex,
			vlanId,
			status: attA.up ? "forwarded" : "blocked",
			note: `Access VLAN ${vlanId} ingress`
		}];
		if (found) {
			const swPath = [];
			let curr = attB.swId;
			while (curr !== attA.swId) {
				const p = parent.get(curr);
				swPath.unshift({
					fromId: p.prev,
					toId: curr,
					linkIndex: p.linkIndex,
					vlanId,
					status: "forwarded",
					note: `802.1Q Trunk · VLAN ${vlanId} · STP FWD`
				});
				curr = p.prev;
			}
			hops.push(...swPath);
			hops.push({
				fromId: attB.swId,
				toId,
				linkIndex: attB.linkIndex,
				vlanId,
				status: check.reachable ? "forwarded" : "blocked",
				note: check.reachable ? `Access VLAN ${vlanId} egress` : check.detail
			});
		} else {
			const blockingIdx = state.links.findIndex((l) => visited.has(l.a) && !visited.has(l.b) && state.devices[l.b]?.vendor === "cisco-ios" || visited.has(l.b) && !visited.has(l.a) && state.devices[l.a]?.vendor === "cisco-ios");
			if (blockingIdx >= 0) {
				const l = state.links[blockingIdx];
				const fromSw = visited.has(l.a) ? l.a : l.b;
				const toSw = visited.has(l.a) ? l.b : l.a;
				hops.push({
					fromId: fromSw,
					toId: toSw,
					linkIndex: blockingIdx,
					vlanId,
					status: "blocked",
					note: !l.up ? "Линк физически down (L1)" : `Сброс на trunk/STP для VLAN ${vlanId}`
				});
			}
		}
		return {
			fromId,
			toId,
			reachable: check.reachable,
			vlanId,
			hops,
			summary: check.detail
		};
	}
	const dstSvi = Object.values(dstDev.interfaces).find((i) => /^Vlan\d+$/i.test(i.name) && i.ipv4);
	if (dstSvi?.ipv4) {
		const vlanId = Number(dstSvi.name.slice(4));
		const sviCheck = checkSviIpv4Reachability(state, fromId, dstSvi.ipv4.address);
		const tree = deriveSpanningTree(state);
		const hops = [];
		const visited = /* @__PURE__ */ new Set([fromId]);
		const parent = /* @__PURE__ */ new Map();
		const queue = [fromId];
		let found = false;
		while (queue.length && !found) {
			const cur = queue.shift();
			for (let i = 0; i < state.links.length; i += 1) {
				const link = state.links[i];
				const peer = link.a === cur ? link.b : link.b === cur ? link.a : null;
				if (!peer || visited.has(peer)) continue;
				if (isStpLinkForwarding(state, tree, link, vlanId)) {
					visited.add(peer);
					parent.set(peer, {
						prev: cur,
						linkIndex: i
					});
					if (peer === toId) {
						found = true;
						break;
					}
					queue.push(peer);
				}
			}
		}
		if (found) {
			let curr = toId;
			while (curr !== fromId) {
				const p = parent.get(curr);
				hops.unshift({
					fromId: p.prev,
					toId: curr,
					linkIndex: p.linkIndex,
					vlanId,
					status: "forwarded",
					note: `SVI Vlan${vlanId} L2/STP forwarding`
				});
				curr = p.prev;
			}
		}
		return {
			fromId,
			toId,
			reachable: sviCheck.reachable,
			vlanId,
			hops,
			summary: sviCheck.detail
		};
	}
	return {
		fromId,
		toId,
		reachable: false,
		hops: [],
		summary: "Выберите два хоста или коммутатора с настроенными SVI IP."
	};
}
function getDeviceRunningConfig(device) {
	return formatRunningConfig(device);
}
function getSpanningTreeSnapshot(state) {
	return deriveSpanningTree(state);
}
// src/labs-workbench/engines/linuxEngine.ts
var LINUX_LAB_ADAPTER_REF = {
	id: "netops-posix-vfs-net-adapter",
	revision: 2
};
function normalizePath(cwd, rawPath) {
	const input = rawPath.trim();
	if (!input || input === ".") return cwd;
	const full = input.startsWith("/") ? input : `${cwd === "/" ? "" : cwd}/${input}`;
	const parts = [];
	for (const segment of full.split("/")) {
		if (!segment || segment === ".") continue;
		if (segment === "..") parts.pop();
		else parts.push(segment);
	}
	return "/" + parts.join("/");
}
function parentPath(absPath) {
	if (absPath === "/") return "/";
	const idx = absPath.lastIndexOf("/");
	return idx <= 0 ? "/" : absPath.slice(0, idx);
}
function baseName(absPath) {
	if (absPath === "/") return "/";
	return absPath.slice(absPath.lastIndexOf("/") + 1);
}
function modeBits(modeStr) {
	const clean = modeStr.replace(/^0+/, "").padStart(3, "0").slice(-3);
	return {
		u: parseInt(clean[0], 8) || 0,
		g: parseInt(clean[1], 8) || 0,
		o: parseInt(clean[2], 8) || 0
	};
}
function formatModeSymbolic(node) {
	const bits = modeBits(node.mode);
	const triplet = (n) => `${n & 4 ? "r" : "-"}${n & 2 ? "w" : "-"}${n & 1 ? "x" : "-"}`;
	return `${node.kind === "dir" ? "d" : "-"}${triplet(bits.u)}${triplet(bits.g)}${triplet(bits.o)}`;
}
function hasPerm(state, node, permBit) {
	if (state.user === "root") return true;
	const bits = modeBits(node.mode);
	if (node.owner === state.user) return Boolean(bits.u & permBit);
	if (state.groups.includes(node.group)) return Boolean(bits.g & permBit);
	return Boolean(bits.o & permBit);
}
function checkTraversal(state, absPath) {
	if (absPath === "/") return null;
	const segments = absPath.split("/").filter(Boolean);
	let current = "";
	for (let i = 0; i < segments.length - 1; i += 1) {
		current += "/" + segments[i];
		const dir = state.vfs[current];
		if (!dir) return `No such file or directory: ${current}`;
		if (dir.kind !== "dir") return `Not a directory: ${current}`;
		if (!hasPerm(state, dir, 1)) return `Permission denied (нет бита прохода +x на каталоге ${current}, режим ${dir.mode})`;
	}
	return null;
}
function applySymbolicChmod(currentMode, spec) {
	const m = spec.match(/^([ugoa]*)([+-=])([rwx]+)$/);
	if (!m) return null;
	const who = m[1] || "u";
	const op = m[2];
	const perms = m[3];
	let mask = 0;
	if (perms.includes("r")) mask |= 4;
	if (perms.includes("w")) mask |= 2;
	if (perms.includes("x")) mask |= 1;
	const bits = modeBits(currentMode);
	const targets = [];
	if (who.includes("a")) targets.push("u", "g", "o");
	else {
		if (who.includes("u")) targets.push("u");
		if (who.includes("g")) targets.push("g");
		if (who.includes("o")) targets.push("o");
	}
	for (const t of targets) if (op === "+") bits[t] |= mask;
	else if (op === "-") bits[t] &= ~mask;
	else bits[t] = mask;
	return `0${bits.u.toString(8)}${bits.g.toString(8)}${bits.o.toString(8)}`;
}
function ipToInt(ip) {
	const parts = ip.split(".").map(Number);
	if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return NaN;
	return parts.reduce((acc, oct) => (acc << 8 | oct) >>> 0, 0);
}
function inSubnet(ip, cidr) {
	const [net, prefStr] = cidr.split("/");
	const prefix = Number(prefStr);
	if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
	const a = ipToInt(ip);
	const b = ipToInt(net);
	if (Number.isNaN(a) || Number.isNaN(b)) return false;
	const mask = prefix === 0 ? 0 : 4294967295 << 32 - prefix >>> 0;
	return (a & mask) === (b & mask);
}
var LINUX_COMMANDS_CATALOG = [
	"pwd",
	"cd",
	"ls",
	"stat",
	"cat",
	"head",
	"tail",
	"grep",
	"find",
	"chmod",
	"chown",
	"touch",
	"mkdir",
	"echo",
	"ip",
	"ping",
	"ss",
	"ps",
	"systemctl",
	"id",
	"whoami",
	"hostname",
	"uname",
	"clear",
	"help"
];
function completeLinuxInput(state, line) {
	const trimmedStart = line.trimStart();
	if (!trimmedStart) return {
		line,
		options: [...LINUX_COMMANDS_CATALOG]
	};
	const parts = trimmedStart.split(/\s+/);
	if (parts.length === 1 && !line.endsWith(" ")) {
		const matches = LINUX_COMMANDS_CATALOG.filter((c) => c.startsWith(parts[0]));
		if (matches.length === 1) return {
			line: matches[0] + " ",
			options: matches
		};
		return {
			line,
			options: matches
		};
	}
	const last = line.endsWith(" ") ? "" : parts[parts.length - 1];
	const baseDir = last.includes("/") ? normalizePath(state.cwd, last.slice(0, last.lastIndexOf("/") + 1)) : state.cwd;
	const prefix = last.includes("/") ? last.slice(last.lastIndexOf("/") + 1) : last;
	const candidates = Object.keys(state.vfs).filter((p) => p !== "/" && parentPath(p) === baseDir).map((p) => baseName(p)).filter((name) => name.startsWith(prefix)).sort();
	if (candidates.length === 1) {
		const replaced = last.includes("/") ? last.slice(0, last.lastIndexOf("/") + 1) + candidates[0] : candidates[0];
		return {
			line: (line.endsWith(" ") ? line : line.slice(0, line.length - last.length)) + replaced,
			options: candidates
		};
	}
	return {
		line,
		options: candidates
	};
}
function executeLinuxCommand(state, rawLine, options) {
	const trimmed = rawLine.trim();
	if (!trimmed) return {
		nextState: state,
		result: {
			stdout: [],
			stderr: [],
			exitCode: 0,
			mutated: false
		}
	};
	const pipeParts = trimmed.split("|").map((s) => s.trim());
	const primaryCmd = pipeParts[0];
	const next = structuredClone(state);
	const tokens = primaryCmd.match(/"[^"]*"|'[^']*'|\S+/g)?.map((t) => t.replace(/^['"]|['"]$/g, "")) ?? [];
	const cmd = tokens[0];
	const args = tokens.slice(1);
	let stdout = [];
	let stderr = [];
	let exitCode = 0;
	let mutated = false;
	let pingTarget;
	let pingOk;
	const fail = (msg, code = 1) => {
		stderr.push(msg);
		exitCode = code;
	};
	switch (cmd) {
		case "clear": return {
			nextState: state,
			result: {
				stdout: [],
				stderr: [],
				exitCode: 0,
				cleared: true,
				mutated: false
			}
		};
		case "help":
			stdout = [
				"Доступные команды учебного Linux-хоста (детерминированная VFS + сетевой стек):",
				"  Файлы и права:  pwd, cd <dir>, ls [-la] [path], stat <path>, cat <file>, grep <pat> <file>, find [path]",
				"                  chmod <0740|u+x> <path>, chown <user[:group]> <path>, touch <file>, mkdir <dir>, echo \"...\" > <file>",
				"  Сеть и сервисы: ip addr | ip a | ip link set <if> up|down | ip addr add <cidr> dev <if>",
				"                  ip route | ip r | ip route add default via <gw> dev <if> | ping <ip>",
				"                  ss -tulpn | ps aux | systemctl status|start|restart <service>",
				"  Прочее:         id, whoami, hostname, uname -a, clear, поддержка конвейера `| grep <text>`"
			];
			break;
		case "pwd":
			stdout = [next.cwd];
			break;
		case "whoami":
			stdout = [next.user];
			break;
		case "hostname":
			stdout = [next.hostname];
			break;
		case "uname":
			stdout = [`Linux ${next.hostname} 6.8.0-netops #1 SMP x86_64 GNU/Linux`];
			break;
		case "id":
			stdout = [`uid=1000(${next.user}) gid=1000(${next.groups[0] ?? next.user}) groups=${next.groups.join(",")}`];
			break;
		case "cd": {
			const target = normalizePath(next.cwd, args[0] ?? "/lab");
			const travErr = checkTraversal(next, target);
			if (travErr) {
				fail(`cd: ${travErr}`);
				break;
			}
			const node = next.vfs[target];
			if (!node) fail(`cd: ${args[0] ?? target}: No such file or directory`);
			else if (node.kind !== "dir") fail(`cd: ${args[0]}: Not a directory`);
			else if (!hasPerm(next, node, 1)) fail(`cd: ${args[0]}: Permission denied (каталог ${target} требует бит +x, текущий режим ${node.mode})`);
			else {
				next.cwd = target;
				mutated = true;
			}
			break;
		}
		case "ls": {
			const longMode = args.some((a) => a.startsWith("-") && (a.includes("l") || a.includes("a")));
			const pathArg = args.find((a) => !a.startsWith("-"));
			const target = normalizePath(next.cwd, pathArg ?? ".");
			const travErr = checkTraversal(next, target);
			if (travErr) {
				fail(`ls: ${travErr}`);
				break;
			}
			const node = next.vfs[target];
			if (!node) {
				fail(`ls: cannot access '${pathArg ?? target}': No such file or directory`);
				break;
			}
			if (node.kind === "file") {
				stdout = [longMode ? `${formatModeSymbolic(node)} 1 ${node.owner.padEnd(8)} ${node.group.padEnd(8)} ${String(node.content?.length ?? 0).padStart(5)} ${baseName(target)}` : baseName(target)];
				break;
			}
			if (!hasPerm(next, node, 4)) {
				fail(`ls: cannot open directory '${pathArg ?? target}': Permission denied (нет бита +r)`);
				break;
			}
			const children = Object.keys(next.vfs).filter((p) => p !== "/" && parentPath(p) === target).sort();
			if (!children.length) stdout = ["(пустой каталог)"];
			else if (longMode) stdout = [`total ${children.length * 4}`, ...children.map((childPath) => {
				const c = next.vfs[childPath];
				const size = c.kind === "dir" ? 4096 : c.content?.length ?? 0;
				return `${formatModeSymbolic(c)}  1 ${c.owner.padEnd(8)} ${c.group.padEnd(8)} ${String(size).padStart(5)}  ${baseName(childPath)}`;
			})];
			else stdout = [children.map((p) => baseName(p)).join("  ")];
			break;
		}
		case "stat": {
			if (!args[0]) {
				fail("stat: укажите путь к файлу или каталогу");
				break;
			}
			const target = normalizePath(next.cwd, args[0]);
			const travErr = checkTraversal(next, target);
			if (travErr) {
				fail(`stat: ${travErr}`);
				break;
			}
			const node = next.vfs[target];
			if (!node) {
				fail(`stat: cannot stat '${args[0]}': No such file or directory`);
				break;
			}
			stdout = [
				`  File: ${target}`,
				`  Type: ${node.kind === "dir" ? "directory" : "regular file"}`,
				`Access: (${node.mode}/${formatModeSymbolic(node)})  Uid: (${node.owner})   Gid: (${node.group})`
			];
			break;
		}
		case "cat":
		case "head":
		case "tail": {
			const pathArg = args.find((a) => !a.startsWith("-"));
			if (!pathArg) {
				fail(`${cmd}: укажите путь к файлу`);
				break;
			}
			const target = normalizePath(next.cwd, pathArg);
			const travErr = checkTraversal(next, target);
			if (travErr) {
				fail(`${cmd}: ${args[0]}: ${travErr}`);
				break;
			}
			const node = next.vfs[target];
			if (!node) {
				fail(`${cmd}: ${pathArg}: No such file or directory`);
				break;
			}
			if (node.kind === "dir") {
				fail(`${cmd}: ${pathArg}: Is a directory`);
				break;
			}
			if (!hasPerm(next, node, 4)) {
				fail(`${cmd}: ${pathArg}: Permission denied (режим ${node.mode})`);
				break;
			}
			const lines = (node.content ?? "").split("\n");
			stdout = cmd === "head" ? lines.slice(0, 10) : cmd === "tail" ? lines.slice(-10) : lines;
			if (!next.flags.readFiles.includes(target)) {
				next.flags.readFiles.push(target);
				mutated = true;
			}
			break;
		}
		case "grep": {
			if (args.length < 2) {
				fail("grep: использование: grep <строка> <файл>");
				break;
			}
			const pattern = args[0].toLowerCase();
			const target = normalizePath(next.cwd, args[1]);
			const travErr = checkTraversal(next, target);
			if (travErr) {
				fail(`grep: ${travErr}`);
				break;
			}
			const node = next.vfs[target];
			if (!node || node.kind !== "file") {
				fail(`grep: ${args[1]}: файл не найден`);
				break;
			}
			if (!hasPerm(next, node, 4)) {
				fail(`grep: ${args[1]}: Permission denied`);
				break;
			}
			const matched = (node.content ?? "").split("\n").filter((l) => l.toLowerCase().includes(pattern));
			if (!matched.length) exitCode = 1;
			stdout = matched;
			break;
		}
		case "find": {
			const target = normalizePath(next.cwd, args[0] ?? ".");
			if (!next.vfs[target]) {
				fail(`find: '${args[0]}': No such file or directory`);
				break;
			}
			stdout = Object.keys(next.vfs).filter((p) => p === target || p.startsWith(target === "/" ? "/" : target + "/")).sort();
			break;
		}
		case "chmod": {
			if (args.length < 2) {
				fail("chmod: использование: chmod <режим, напр. 0740 или u+x> <путь>");
				break;
			}
			const modeArg = args[0];
			const target = normalizePath(next.cwd, args[1]);
			const travErr = checkTraversal(next, target);
			if (travErr) {
				fail(`chmod: ${travErr}`);
				break;
			}
			const node = next.vfs[target];
			if (!node) {
				fail(`chmod: cannot access '${args[1]}': No such file or directory`);
				break;
			}
			if (next.user !== "root" && node.owner !== next.user) {
				fail(`chmod: changing permissions of '${args[1]}': Operation not permitted (владелец: ${node.owner})`);
				break;
			}
			let nextMode = null;
			if (/^0?[0-7]{3}$/.test(modeArg)) nextMode = modeArg.length === 3 ? "0" + modeArg : modeArg;
			else nextMode = applySymbolicChmod(node.mode, modeArg);
			if (!nextMode) {
				fail(`chmod: некорректный режим '${modeArg}' (ожидается 0740/750 или u+x/g-w)`);
				break;
			}
			node.mode = nextMode;
			mutated = true;
			stdout = [`Права ${target} изменены: ${node.mode} (${formatModeSymbolic(node)})`];
			break;
		}
		case "chown": {
			if (args.length < 2) {
				fail("chown: использование: chown <user[:group]> <путь>");
				break;
			}
			const [newOwner, newGroup] = args[0].split(":");
			const target = normalizePath(next.cwd, args[1]);
			const node = next.vfs[target];
			if (!node) {
				fail(`chown: cannot access '${args[1]}': No such file or directory`);
				break;
			}
			if (newOwner) node.owner = newOwner;
			if (newGroup) node.group = newGroup;
			mutated = true;
			stdout = [`Владелец ${target}: ${node.owner}:${node.group}`];
			break;
		}
		case "mkdir": {
			if (!args[0]) {
				fail("mkdir: укажите имя каталога");
				break;
			}
			const target = normalizePath(next.cwd, args[0]);
			if (next.vfs[target]) {
				fail(`mkdir: cannot create directory '${args[0]}': File exists`);
				break;
			}
			next.vfs[target] = {
				kind: "dir",
				owner: next.user,
				group: next.groups[0] ?? next.user,
				mode: "0755"
			};
			mutated = true;
			break;
		}
		case "touch": {
			if (!args[0]) {
				fail("touch: укажите имя файла");
				break;
			}
			const target = normalizePath(next.cwd, args[0]);
			if (!next.vfs[target]) {
				next.vfs[target] = {
					kind: "file",
					owner: next.user,
					group: next.groups[0] ?? next.user,
					mode: "0644",
					content: ""
				};
				mutated = true;
			}
			break;
		}
		case "echo": {
			const redirIdx = args.findIndex((a) => a === ">" || a === ">>");
			if (redirIdx >= 0 && args[redirIdx + 1]) {
				const text = args.slice(0, redirIdx).join(" ");
				const target = normalizePath(next.cwd, args[redirIdx + 1]);
				const existing = next.vfs[target];
				if (existing && existing.kind === "dir") {
					fail(`echo: ${args[redirIdx + 1]}: Is a directory`);
					break;
				}
				next.vfs[target] = {
					kind: "file",
					owner: existing?.owner ?? next.user,
					group: existing?.group ?? next.groups[0] ?? next.user,
					mode: existing?.mode ?? "0644",
					content: args[redirIdx] === ">>" && existing?.content ? `${existing.content}\n${text}` : text
				};
				mutated = true;
			} else stdout = [args.join(" ")];
			break;
		}
		case "ip": {
			const sub = args[0] ?? "";
			if (sub === "a" || sub === "addr" || sub === "address" || sub === "-br") {
				const effectiveSub = sub === "-br" ? args[1] ?? "a" : sub;
				if (args[1] === "add" && args[2] && args[3] === "dev" && args[4]) {
					const [address, prefStr] = args[2].split("/");
					const prefix = Number(prefStr);
					const iface = next.interfaces.find((i) => i.name === args[4]);
					if (!iface) {
						fail(`Cannot find device "${args[4]}"`);
						break;
					}
					if (Number.isNaN(ipToInt(address)) || !Number.isInteger(prefix) || prefix < 1 || prefix > 32) {
						fail(`Некорректный IPv4/CIDR: ${args[2]}`);
						break;
					}
					iface.ipv4 = {
						address,
						prefix
					};
					const netInt = ipToInt(address) & 4294967295 << 32 - prefix >>> 0;
					const netIp = [
						netInt >>> 24 & 255,
						netInt >>> 16 & 255,
						netInt >>> 8 & 255,
						netInt & 255
					].join(".");
					next.routes = next.routes.filter((r) => !(r.dev === iface.name && r.scope === "link"));
					next.routes.push({
						destination: `${netIp}/${prefix}`,
						dev: iface.name,
						scope: "link"
					});
					mutated = true;
					stdout = [`Назначен адрес ${address}/${prefix} на ${iface.name}`];
					break;
				}
				if (args[1] === "del" && args[2] && args[3] === "dev" && args[4]) {
					const iface = next.interfaces.find((i) => i.name === args[4]);
					if (!iface) {
						fail(`Cannot find device "${args[4]}"`);
						break;
					}
					iface.ipv4 = void 0;
					next.routes = next.routes.filter((r) => !(r.dev === iface.name && r.scope === "link"));
					mutated = true;
					stdout = [`Адрес удалён с ${iface.name}`];
					break;
				}
				if (sub === "-br" && (effectiveSub === "a" || effectiveSub === "addr")) {
					stdout = next.interfaces.map((i) => `${i.name.padEnd(10)} ${(i.adminUp ? "UP" : "DOWN").padEnd(8)} ${i.ipv4 ? `${i.ipv4.address}/${i.ipv4.prefix}` : ""}`);
					break;
				}
				stdout = next.interfaces.flatMap((i, idx) => [
					`${idx + 1}: ${i.name}: <${i.adminUp ? "BROADCAST,MULTICAST,UP,LOWER_UP" : "BROADCAST,MULTICAST"}> mtu ${i.mtu} state ${i.adminUp ? "UP" : "DOWN"}`,
					`    link/ether ${i.mac} brd ff:ff:ff:ff:ff:ff`,
					...i.ipv4 ? [`    inet ${i.ipv4.address}/${i.ipv4.prefix} scope global ${i.name}`] : []
				]);
			} else if (sub === "link") {
				if (args[1] === "set" && args[2] && (args[3] === "up" || args[3] === "down")) {
					const iface = next.interfaces.find((i) => i.name === args[2]);
					if (!iface) {
						fail(`Cannot find device "${args[2]}"`);
						break;
					}
					iface.adminUp = args[3] === "up";
					mutated = true;
					stdout = [`Интерфейс ${iface.name} переведён в состояние ${iface.adminUp ? "UP" : "DOWN"}`];
				} else stdout = next.interfaces.map((i, idx) => `${idx + 1}: ${i.name}: state ${i.adminUp ? "UP" : "DOWN"} mtu ${i.mtu} mac ${i.mac}`);
			} else if (sub === "r" || sub === "route") {
				if (args[1] === "add" && args[2] === "default" && args[3] === "via" && args[4]) {
					const gw = args[4];
					const devName = args[5] === "dev" && args[6] ? args[6] : next.interfaces.find((i) => i.name !== "lo")?.name ?? "eth0";
					if (Number.isNaN(ipToInt(gw))) {
						fail(`Некорректный IP шлюза: ${gw}`);
						break;
					}
					next.routes = next.routes.filter((r) => r.destination !== "default");
					next.routes.unshift({
						destination: "default",
						gateway: gw,
						dev: devName
					});
					mutated = true;
					stdout = [`Добавлен маршрут по умолчанию: default via ${gw} dev ${devName}`];
				} else if (args[1] === "del" && args[2] === "default") {
					next.routes = next.routes.filter((r) => r.destination !== "default");
					mutated = true;
					stdout = ["Маршрут по умолчанию удалён"];
				} else stdout = next.routes.length ? next.routes.map((r) => r.destination === "default" ? `default via ${r.gateway} dev ${r.dev}` : `${r.destination} dev ${r.dev} proto kernel scope ${r.scope ?? "link"}`) : ["(таблица маршрутизации пуста)"];
			} else fail("ip: используйте ip addr | ip link set eth0 up | ip addr add <ip/mask> dev eth0 | ip route");
			break;
		}
		case "ping": {
			const targetIp = args.find((a) => !a.startsWith("-"));
			if (!targetIp) {
				fail("ping: укажите целевой IP-адрес");
				break;
			}
			pingTarget = targetIp;
			if (targetIp === "127.0.0.1") {
				pingOk = true;
				stdout = [
					`PING 127.0.0.1 (127.0.0.1) 56(84) bytes of data.`,
					`64 bytes from 127.0.0.1: icmp_seq=1 ttl=64 time=0.04 ms`,
					`1 packets transmitted, 1 received, 0% packet loss`
				];
				break;
			}
			const primaryNic = next.interfaces.find((i) => i.name !== "lo");
			if (!primaryNic || !primaryNic.adminUp || !primaryNic.ipv4) {
				pingOk = false;
				fail(`ping: connect: Network is unreachable (интерфейс ${primaryNic?.name ?? "eth0"} ${primaryNic?.adminUp ? "без IP" : "DOWN"})`);
				break;
			}
			if (options?.externalPing) {
				const res = options.externalPing(targetIp);
				pingOk = res.ok;
				if (res.ok) {
					stdout = [
						`PING ${targetIp} (${targetIp}) from ${primaryNic.ipv4.address}: 56 data bytes`,
						`64 bytes from ${targetIp}: icmp_seq=1 ttl=64 time=1.2 ms`,
						`64 bytes from ${targetIp}: icmp_seq=2 ttl=64 time=1.1 ms`,
						`--- ${targetIp} ping statistics ---`,
						`2 packets transmitted, 2 received, 0% packet loss · ${res.detail}`
					];
					if (!next.flags.successfulPings.includes(targetIp)) {
						next.flags.successfulPings.push(targetIp);
						mutated = true;
					}
				} else fail(`PING ${targetIp}: 100% packet loss — ${res.detail}`);
				break;
			}
			const peer = options?.peerTargets?.[targetIp];
			const localCidr = `${primaryNic.ipv4.address}/${primaryNic.ipv4.prefix}`;
			if (peer) {
				const sameLocalSubnet = inSubnet(targetIp, localCidr) && inSubnet(primaryNic.ipv4.address, peer.subnet);
				const defaultRoute = next.routes.find((r) => r.destination === "default");
				const gwIp = defaultRoute?.gateway;
				const gwOk = !peer.requiresGateway || Boolean(gwIp) && gwIp === peer.gatewayIp && inSubnet(gwIp, localCidr);
				if (peer.requiresGateway) {
					if (gwOk && inSubnet(primaryNic.ipv4.address, peer.subnet)) pingOk = true;
					else {
						pingOk = false;
						fail(!defaultRoute ? `ping: connect: Network is unreachable (нет default route для ${targetIp})` : !inSubnet(defaultRoute.gateway ?? "", localCidr) ? `ping: шлюз ${defaultRoute.gateway} недостижим из локальной подсети ${localCidr} — проверьте маску!` : `ping: ${targetIp} недоступен через шлюз ${defaultRoute.gateway} (ожидался ${peer.gatewayIp})`);
					}
				} else if (sameLocalSubnet) pingOk = true;
				else {
					pingOk = false;
					fail(`ping: ${targetIp} вне локальной подсети ${localCidr} (несовпадение маски/префикса)`);
				}
				if (pingOk) {
					stdout = [
						`PING ${targetIp} (${targetIp}) 56(84) bytes of data.`,
						`64 bytes from ${targetIp}: icmp_seq=1 ttl=64 time=0.84 ms`,
						`64 bytes from ${targetIp}: icmp_seq=2 ttl=64 time=0.79 ms`,
						`--- ${targetIp} ping statistics ---`,
						`2 packets transmitted, 2 received, 0% packet loss (модель сетевого стека)`
					];
					if (!next.flags.successfulPings.includes(targetIp)) {
						next.flags.successfulPings.push(targetIp);
						mutated = true;
					}
				}
			} else {
				pingOk = false;
				fail(`PING ${targetIp}: Destination Host Unreachable (узел не найден в учебной топологии)`);
			}
			break;
		}
		case "ss": {
			const listening = next.services.filter((s) => s.status === "active" && s.port);
			stdout = ["Netid  State   Recv-Q Send-Q  Local Address:Port   Peer Address:Port  Process", ...listening.map((s) => `${(s.proto ?? "tcp").padEnd(6)} LISTEN  0      128     0.0.0.0:${String(s.port).padEnd(12)} 0.0.0.0:*          users:(("${s.name}"))`)];
			if (!listening.length) stdout.push("(нет активных прослушивающих сокетов)");
			break;
		}
		case "ps":
			stdout = [
				"USER       PID %CPU %MEM STAT COMMAND",
				"root         1  0.0  0.2 Ss   /sbin/init",
				...next.services.filter((s) => s.status === "active").map((s, i) => `netops    ${1040 + i * 17}  0.1  0.6 Ssl  /usr/bin/${s.name}`)
			];
			break;
		case "systemctl": {
			const action = args[0];
			const svcName = args[1]?.replace(/\.service$/, "");
			if (!action) {
				stdout = next.services.map((s) => `${s.name.padEnd(18)} ${s.status.padEnd(10)} ${s.description}`);
				break;
			}
			const svc = next.services.find((s) => s.name === svcName);
			if (!svc) {
				fail(`Unit ${svcName ?? "(empty)"}.service could not be found.`);
				break;
			}
			if (action === "status") stdout = [
				`● ${svc.name}.service - ${svc.description}`,
				`   Active: ${svc.status === "active" ? "active (running)" : svc.status === "failed" ? "failed (Result: exit-code)" : "inactive (dead)"}`,
				...svc.port ? [`   Socket: ${svc.proto ?? "tcp"}:${svc.port}`] : [],
				...svc.status !== "active" && svc.errorHint ? [`   Hint: ${svc.errorHint}`] : []
			];
			else if (action === "start" || action === "restart") {
				if (svc.configPath && svc.requiredConfigMode) {
					const cfg = next.vfs[svc.configPath];
					if (!cfg || cfg.mode !== svc.requiredConfigMode) {
						svc.status = "failed";
						fail(`Job for ${svc.name}.service failed: небезопасные или неверные права на ${svc.configPath} (сейчас ${cfg?.mode ?? "нет"}, требуется ${svc.requiredConfigMode}).`);
						break;
					}
				}
				svc.status = "active";
				mutated = true;
				stdout = [`Сервис ${svc.name}.service успешно запущен (${svc.port ? `слушает :${svc.port}` : "active"}).`];
			} else if (action === "stop") {
				svc.status = "inactive";
				mutated = true;
				stdout = [`Сервис ${svc.name}.service остановлен.`];
			} else fail(`systemctl: неизвестное действие '${action}' (доступно: status, start, restart, stop)`);
			break;
		}
		default: fail(`${cmd}: command not found (введите help для списка команд)`);
	}
	if (pipeParts.length > 1 && exitCode === 0) for (let i = 1; i < pipeParts.length; i += 1) {
		const pTokens = pipeParts[i].split(/\s+/);
		if (pTokens[0] === "grep" && pTokens[1]) {
			const q = pTokens[1].replace(/^['"]|['"]$/g, "").toLowerCase();
			stdout = stdout.filter((l) => l.toLowerCase().includes(q));
		} else if (pTokens[0] === "head") stdout = stdout.slice(0, 8);
		else if (pTokens[0] === "tail") stdout = stdout.slice(-8);
	}
	return {
		nextState: next,
		result: {
			stdout,
			stderr,
			exitCode,
			mutated,
			pingTarget,
			pingOk
		}
	};
}
var LINUX_SCENARIO_CATALOG = [
	{
		id: "linux-lab-report-console",
		revision: 1,
		title: "Права доступа и бит прохода каталога (+x)",
		subtitle: "Совместим с PR #19 · POSIX VFS",
		difficulty: 1,
		compatNote: "Сохраняет канонический scenario.id = linux-lab-report-console из PR #19, но работает поверх полноценной VFS.",
		description: "Из каталога /lab попробуйте прочитать файл reports/daily.txt. Каталог reports имеет режим 0640 (нет бита +x для прохода). Добавьте только право прохода владельцу (0740), не меняя права группы и остальных, затем прочитайте отчёт.",
		hint: "Проверьте ls -la и stat reports. Выполните chmod 0740 reports (или chmod u+x reports), затем cat reports/daily.txt.",
		suggestedCommands: [
			"ls -la",
			"stat reports",
			"cat reports/daily.txt",
			"chmod 0740 reports"
		],
		initialState: () => ({
			hostname: "lab-host",
			user: "learner",
			groups: ["training"],
			cwd: "/lab",
			vfs: {
				"/": {
					kind: "dir",
					owner: "root",
					group: "root",
					mode: "0755"
				},
				"/lab": {
					kind: "dir",
					owner: "learner",
					group: "training",
					mode: "0750"
				},
				"/lab/README.txt": {
					kind: "file",
					owner: "learner",
					group: "training",
					mode: "0640",
					content: "Задача: проверьте права на /lab/reports и прочитайте reports/daily.txt.\nНе выдавайте лишние права группе или остальным."
				},
				"/lab/reports": {
					kind: "dir",
					owner: "learner",
					group: "training",
					mode: "0640"
				},
				"/lab/reports/daily.txt": {
					kind: "file",
					owner: "learner",
					group: "training",
					mode: "0640",
					content: "NETOPS DAILY REPORT · OK\nSwitch uplink utilization: 18%\nPacket drops: 0\nTraversal permission verified."
				}
			},
			interfaces: [{
				name: "lo",
				mac: "00:00:00:00:00:00",
				adminUp: true,
				ipv4: {
					address: "127.0.0.1",
					prefix: 8
				},
				mtu: 65536
			}, {
				name: "eth0",
				mac: "02:42:ac:11:00:10",
				adminUp: true,
				ipv4: {
					address: "10.20.0.10",
					prefix: 24
				},
				mtu: 1500
			}],
			routes: [{
				destination: "10.20.0.0/24",
				dev: "eth0",
				scope: "link"
			}],
			services: [{
				name: "sshd",
				description: "OpenSSH Daemon",
				status: "active",
				port: 22,
				proto: "tcp"
			}],
			logs: ["kernel: eth0 link up 1000Mbps full-duplex"],
			flags: {
				readFiles: [],
				successfulPings: []
			}
		}),
		goals: [{
			id: "owner-search-only",
			label: "Каталог /lab/reports имеет режим 0740 (добавлен только +x владельцу)",
			check: (s) => s.vfs["/lab/reports"]?.mode === "0740"
		}, {
			id: "report-read-after-fix",
			label: "Отчёт /lab/reports/daily.txt успешно прочитан после исправления прав",
			check: (s) => s.vfs["/lab/reports"]?.mode === "0740" && s.flags.readFiles.includes("/lab/reports/daily.txt")
		}]
	},
	{
		id: "linux-net-interface-routing",
		revision: 1,
		title: "Восстановление сетевого стека: интерфейс, маска и шлюз",
		subtitle: "ip link · ip addr · ip route · ping",
		difficulty: 2,
		description: "Сервер app-01 потерял связь со шлюзом 10.10.20.1 и внешним мониторингом 10.99.0.5. Интерфейс eth0 выключен и имеет неверную маску /28 вместо /24, а маршрут по умолчанию отсутствует. Поднимите интерфейс, назначьте 10.10.20.15/24, добавьте default gateway и проверьте ping.",
		hint: "Выполните: ip link set eth0 up → ip addr add 10.10.20.15/24 dev eth0 → ip route add default via 10.10.20.1 dev eth0 → ping 10.99.0.5",
		suggestedCommands: [
			"ip -br a",
			"ip r",
			"ip link set eth0 up",
			"ip addr add 10.10.20.15/24 dev eth0",
			"ip route add default via 10.10.20.1 dev eth0",
			"ping 10.99.0.5"
		],
		peerTargets: {
			"10.10.20.1": {
				label: "Gateway GW-20",
				subnet: "10.10.20.0/24"
			},
			"10.99.0.5": {
				label: "Zabbix Collector",
				subnet: "10.10.20.0/24",
				requiresGateway: true,
				gatewayIp: "10.10.20.1"
			}
		},
		initialState: () => ({
			hostname: "app-01",
			user: "root",
			groups: ["root"],
			cwd: "/etc/network",
			vfs: {
				"/": {
					kind: "dir",
					owner: "root",
					group: "root",
					mode: "0755"
				},
				"/etc": {
					kind: "dir",
					owner: "root",
					group: "root",
					mode: "0755"
				},
				"/etc/network": {
					kind: "dir",
					owner: "root",
					group: "root",
					mode: "0755"
				},
				"/etc/network/target.txt": {
					kind: "file",
					owner: "root",
					group: "root",
					mode: "0644",
					content: "Целевая схема VLAN 20:\n  IP хоста: 10.10.20.15/24\n  Шлюз:     10.10.20.1\n  Мониторинг: 10.99.0.5"
				}
			},
			interfaces: [{
				name: "lo",
				mac: "00:00:00:00:00:00",
				adminUp: true,
				ipv4: {
					address: "127.0.0.1",
					prefix: 8
				},
				mtu: 65536
			}, {
				name: "eth0",
				mac: "02:42:0a:0a:14:0f",
				adminUp: false,
				ipv4: {
					address: "10.10.20.15",
					prefix: 28
				},
				mtu: 1500
			}],
			routes: [{
				destination: "10.10.20.0/28",
				dev: "eth0",
				scope: "link"
			}],
			services: [{
				name: "sshd",
				description: "OpenSSH Daemon",
				status: "active",
				port: 22,
				proto: "tcp"
			}],
			logs: ["eth0: link administratively down"],
			flags: {
				readFiles: [],
				successfulPings: []
			}
		}),
		goals: [
			{
				id: "eth0-up",
				label: "Интерфейс eth0 переведён в состояние UP",
				check: (s) => Boolean(s.interfaces.find((i) => i.name === "eth0")?.adminUp)
			},
			{
				id: "eth0-cidr-24",
				label: "Назначен адрес 10.10.20.15/24 на eth0",
				check: (s) => {
					const i = s.interfaces.find((x) => x.name === "eth0");
					return i?.ipv4?.address === "10.10.20.15" && i?.ipv4?.prefix === 24;
				}
			},
			{
				id: "default-route",
				label: "Добавлен default route через 10.10.20.1",
				check: (s) => s.routes.some((r) => r.destination === "default" && r.gateway === "10.10.20.1")
			},
			{
				id: "ping-monitoring",
				label: "Подтверждена связность ping 10.99.0.5",
				check: (s) => s.flags.successfulPings.includes("10.99.0.5")
			}
		]
	},
	{
		id: "linux-systemd-service-incident",
		revision: 1,
		title: "Инцидент сервиса: systemd, права конфига и сокет :8080",
		subtitle: "systemctl · ss -tulpn · chmod · логи",
		difficulty: 2,
		description: "API-сервис netops-api упал после обновления: порт 8080 не слушается. Проверьте статус через systemctl и сокеты через ss -tulpn, найдите причину в правах файла /etc/netops/api.conf (слишком открытые права 0666 вместо 0640), исправьте права и запустите сервис.",
		hint: "systemctl status netops-api → ls -la /etc/netops → chmod 0640 /etc/netops/api.conf → systemctl start netops-api → ss -tulpn",
		suggestedCommands: [
			"ss -tulpn",
			"systemctl status netops-api",
			"ls -la /etc/netops",
			"chmod 0640 /etc/netops/api.conf",
			"systemctl start netops-api"
		],
		initialState: () => ({
			hostname: "api-edge-02",
			user: "root",
			groups: ["root", "netops"],
			cwd: "/etc/netops",
			vfs: {
				"/": {
					kind: "dir",
					owner: "root",
					group: "root",
					mode: "0755"
				},
				"/etc": {
					kind: "dir",
					owner: "root",
					group: "root",
					mode: "0755"
				},
				"/etc/netops": {
					kind: "dir",
					owner: "root",
					group: "netops",
					mode: "0750"
				},
				"/etc/netops/api.conf": {
					kind: "file",
					owner: "root",
					group: "netops",
					mode: "0666",
					content: "LISTEN_ADDR=0.0.0.0:8080\nMETRICS_ENABLED=true\nSECRET_POLICY=require_mode_0640"
				},
				"/var": {
					kind: "dir",
					owner: "root",
					group: "root",
					mode: "0755"
				},
				"/var/log": {
					kind: "dir",
					owner: "root",
					group: "root",
					mode: "0755"
				},
				"/var/log/netops-api.log": {
					kind: "file",
					owner: "root",
					group: "netops",
					mode: "0640",
					content: "[ERROR] Refusing to start: /etc/netops/api.conf is world-writable (0666). Expected 0640."
				}
			},
			interfaces: [{
				name: "lo",
				mac: "00:00:00:00:00:00",
				adminUp: true,
				ipv4: {
					address: "127.0.0.1",
					prefix: 8
				},
				mtu: 65536
			}, {
				name: "eth0",
				mac: "02:42:ac:12:00:22",
				adminUp: true,
				ipv4: {
					address: "172.18.0.22",
					prefix: 24
				},
				mtu: 1500
			}],
			routes: [{
				destination: "default",
				gateway: "172.18.0.1",
				dev: "eth0"
			}, {
				destination: "172.18.0.0/24",
				dev: "eth0",
				scope: "link"
			}],
			services: [{
				name: "sshd",
				description: "OpenSSH Daemon",
				status: "active",
				port: 22,
				proto: "tcp"
			}, {
				name: "netops-api",
				description: "NetOps Inventory API",
				status: "failed",
				port: 8080,
				proto: "tcp",
				configPath: "/etc/netops/api.conf",
				requiredConfigMode: "0640",
				errorHint: "См. /var/log/netops-api.log — проверьте права файла конфигурации"
			}],
			logs: ["systemd: netops-api.service entered failed state."],
			flags: {
				readFiles: [],
				successfulPings: []
			}
		}),
		goals: [{
			id: "api-conf-mode-0640",
			label: "Права /etc/netops/api.conf приведены к 0640",
			check: (s) => s.vfs["/etc/netops/api.conf"]?.mode === "0640"
		}, {
			id: "netops-api-active",
			label: "Сервис netops-api запущен и слушает TCP :8080",
			check: (s) => s.services.find((svc) => svc.name === "netops-api")?.status === "active"
		}]
	},
	{
		id: "linux-cross-topology-vlan",
		revision: 1,
		title: "Сквозная диагностика: Linux-хост + Cisco SW1 в общей топологии",
		subtitle: "Межлабораторный мост · Linux + Switch L2",
		difficulty: 3,
		linkedSwitchScenario: true,
		description: "Два Linux-хоста (app-01 и db-01) подключены к Cisco-коммутатору SW1. На app-01 интерфейс eth0 выключен, а на SW1 порт Fa0/1 находится в VLAN 1 вместо VLAN 10. Исправьте Linux-хост в терминале И переключитесь на вкладку SW1 (CLI), чтобы поднять VLAN 10 — затем проверьте сквозной ping 10.10.10.20!",
		hint: "1) На app-01: ip link set eth0 up. 2) Нажмите «Консоль SW1 (Cisco IOS)»: en → conf t → vlan 10 → int fa0/1 → switchport mode access → switchport access vlan 10 → no sh. 3) Вернитесь на app-01: ping 10.10.10.20.",
		suggestedCommands: [
			"ip -br a",
			"ip link set eth0 up",
			"ping 10.10.10.20"
		],
		initialState: () => ({
			hostname: "app-01",
			user: "root",
			groups: ["root"],
			cwd: "/root",
			vfs: {
				"/": {
					kind: "dir",
					owner: "root",
					group: "root",
					mode: "0755"
				},
				"/root": {
					kind: "dir",
					owner: "root",
					group: "root",
					mode: "0700"
				},
				"/root/runbook.txt": {
					kind: "file",
					owner: "root",
					group: "root",
					mode: "0600",
					content: "Топология:\n  app-01 (10.10.10.10/24) --- SW1 Fa0/1\n  db-01  (10.10.10.20/24) --- SW1 Fa0/2 (VLAN 10)\nПроверьте и Linux eth0, и порт SW1 Fa0/1!"
				}
			},
			interfaces: [{
				name: "lo",
				mac: "00:00:00:00:00:00",
				adminUp: true,
				ipv4: {
					address: "127.0.0.1",
					prefix: 8
				},
				mtu: 65536
			}, {
				name: "eth0",
				mac: "02:42:0a:0a:0a:0a",
				adminUp: false,
				ipv4: {
					address: "10.10.10.10",
					prefix: 24
				},
				mtu: 1500
			}],
			routes: [{
				destination: "10.10.10.0/24",
				dev: "eth0",
				scope: "link"
			}],
			services: [{
				name: "sshd",
				description: "OpenSSH Daemon",
				status: "active",
				port: 22,
				proto: "tcp"
			}],
			logs: ["app-01: eth0 down, awaiting link activation"],
			flags: {
				readFiles: [],
				successfulPings: []
			}
		}),
		goals: [{
			id: "app01-eth0-up",
			label: "На Linux-хосте app-01 поднят интерфейс eth0",
			check: (s) => Boolean(s.interfaces.find((i) => i.name === "eth0")?.adminUp)
		}, {
			id: "cross-vlan-ping-ok",
			label: "Сквозной ping 10.10.10.20 (app-01 → SW1 VLAN 10 → db-01) успешен",
			check: (s) => s.flags.successfulPings.includes("10.10.10.20")
		}]
	}
];
function buildLinuxObservation(scenario, state, attemptId, resetIndex) {
	const goalResults = scenario.goals.map((g) => ({
		id: g.id,
		label: g.label,
		passed: g.check(state)
	}));
	const goalIds = goalResults.filter((g) => g.passed).map((g) => g.id);
	return {
		goalResults,
		observation: {
			kind: "lab-observation",
			execution: "simulation",
			credit: "none",
			attemptId,
			resetIndex,
			scenarioRef: {
				id: scenario.id,
				revision: scenario.revision
			},
			adapterRef: LINUX_LAB_ADAPTER_REF,
			topologyRef: {
				id: `topology-${scenario.id}`,
				revision: 1
			},
			practiceRef: {
				id: `practice-${scenario.id}`,
				revision: 1
			},
			passed: goalResults.length > 0 && goalIds.length === goalResults.length,
			goalIds
		}
	};
}
function buildLinuxSnapshot(scenario, state, attemptId, resetIndex) {
	return {
		schema: 1,
		attemptId,
		resetIndex,
		scenarioRef: {
			id: scenario.id,
			revision: scenario.revision
		},
		adapterRef: LINUX_LAB_ADAPTER_REF,
		topologyRef: {
			id: `topology-${scenario.id}`,
			revision: 1
		},
		state: {
			hostname: state.hostname,
			cwd: state.cwd,
			modes: Object.fromEntries(Object.entries(state.vfs).map(([k, v]) => [k, v.mode])),
			interfaces: state.interfaces.map((i) => ({
				name: i.name,
				up: i.adminUp,
				ip: i.ipv4
			})),
			routes: state.routes,
			services: state.services.map((s) => ({
				name: s.name,
				status: s.status
			}))
		}
	};
}
// src/labs-workbench/components/TopologyCanvas.tsx
var import_jsx_runtime = require_jsx_runtime();
function computeLayout(state) {
	const devices = Object.values(state.devices);
	const switches = devices.filter((d) => d.vendor === "cisco-ios");
	const hosts = devices.filter((d) => d.vendor === "linux-host");
	const tree = deriveSpanningTree(state);
	const positions = /* @__PURE__ */ new Map();
	if (switches.length === 1) positions.set(switches[0].id, {
		x: 400,
		y: 170
	});
	else if (switches.length === 2) {
		positions.set(switches[0].id, {
			x: 240,
			y: 175
		});
		positions.set(switches[1].id, {
			x: 560,
			y: 175
		});
	} else if (switches.length === 3) {
		positions.set(switches[0].id, {
			x: 185,
			y: 195
		});
		positions.set(switches[1].id, {
			x: 400,
			y: 105
		});
		positions.set(switches[2].id, {
			x: 615,
			y: 195
		});
	} else {
		const ringCoords = [
			{
				x: 255,
				y: 118
			},
			{
				x: 545,
				y: 118
			},
			{
				x: 545,
				y: 262
			},
			{
				x: 255,
				y: 262
			}
		];
		switches.forEach((sw, i) => {
			if (i < ringCoords.length) positions.set(sw.id, ringCoords[i]);
			else {
				const angle = i / switches.length * Math.PI * 2 - Math.PI / 2;
				positions.set(sw.id, {
					x: Math.round(400 + Math.cos(angle) * 210),
					y: Math.round(190 + Math.sin(angle) * 115)
				});
			}
		});
	}
	const hostsPerSwitch = /* @__PURE__ */ new Map();
	for (const h of hosts) {
		const link = state.links.find((l) => l.a === h.id || l.b === h.id);
		const swId = link ? link.a === h.id ? link.b : link.a : switches[0]?.id ?? "";
		const arr = hostsPerSwitch.get(swId) ?? [];
		arr.push(h.id);
		hostsPerSwitch.set(swId, arr);
	}
	for (const [swId, hIds] of hostsPerSwitch.entries()) {
		const swPos = positions.get(swId) ?? {
			x: 400,
			y: 180
		};
		const isLeft = swPos.x < 400;
		const isTop = swPos.y < 190;
		hIds.forEach((hId, idx) => {
			if (switches.length === 1) {
				const spread = (idx - (hIds.length - 1) / 2) * 170;
				positions.set(hId, {
					x: Math.max(95, Math.min(705, swPos.x + spread)),
					y: 300
				});
			} else {
				const dx = isLeft ? -155 : 155;
				const dy = hIds.length > 1 ? idx === 0 ? -42 : 42 : isTop ? -36 : 36;
				positions.set(hId, {
					x: Math.max(82, Math.min(718, swPos.x + dx)),
					y: Math.max(54, Math.min(326, swPos.y + dy))
				});
			}
		});
	}
	return devices.map((dev) => {
		const pos = positions.get(dev.id) ?? {
			x: 400,
			y: 180
		};
		const isRouter = dev.hostname.toUpperCase().startsWith("R") && Object.values(dev.interfaces).some((i) => !i.switchport && i.ipv4);
		const kind = dev.vendor === "linux-host" ? "host" : isRouter ? "router" : "switch";
		const ipIface = Object.values(dev.interfaces).find((i) => i.ipv4);
		const ipLabel = ipIface?.ipv4 ? `${ipIface.ipv4.address}/${ipIface.ipv4.prefix}` : void 0;
		const vlans = Object.keys(dev.vlans).map(Number).filter((v) => v !== 1).sort((a, b) => a - b);
		const stpBridge = tree.bridges[dev.id];
		const stpRoot = stpBridge ? stpBridge.rootDevice === dev.id && switches.length > 1 : false;
		return {
			id: dev.id,
			x: pos.x,
			y: pos.y,
			kind,
			hostname: dev.hostname,
			ipLabel,
			stpRoot,
			vlanSummary: vlans.length ? `VLAN ${vlans.join(",")}` : void 0
		};
	});
}
function shortPort(name) {
	return name.replace("FastEthernet", "Fa").replace("GigabitEthernet", "Gi");
}
var TopologyCanvas = ({ state, activeDeviceId, overlay, selectedLinkIndex, activeTrace, onSelectDevice, onSelectLink }) => {
	const nodes = (0, import_react.useMemo)(() => computeLayout(state), [state]);
	const nodeMap = (0, import_react.useMemo)(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
	const stpTree = (0, import_react.useMemo)(() => deriveSpanningTree(state), [state]);
	const traceLinkMap = (0, import_react.useMemo)(() => {
		const map = /* @__PURE__ */ new Map();
		if (activeTrace) for (const hop of activeTrace.hops) map.set(hop.linkIndex, hop.status);
		return map;
	}, [activeTrace]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "relative w-full h-full min-h-[300px] select-none bg-slate-50/70 dark:bg-[#08101d] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("svg", {
			viewBox: "0 0 800 380",
			className: "w-full h-full block",
			role: "img",
			"aria-label": "Интерактивная сетевая топология стенда",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("defs", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pattern", {
					id: "topo-grid",
					width: "24",
					height: "24",
					patternUnits: "userSpaceOnUse",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", {
						cx: "1",
						cy: "1",
						r: "1",
						className: "fill-slate-300/70 dark:fill-slate-700/50"
					})
				}) }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("rect", {
					width: "800",
					height: "380",
					fill: "url(#topo-grid)"
				}),
				state.links.map((link, idx) => {
					const a = nodeMap.get(link.a);
					const b = nodeMap.get(link.b);
					if (!a || !b) return null;
					const devA = state.devices[link.a];
					const devB = state.devices[link.b];
					const ifA = devA?.interfaces[link.aIf];
					const ifB = devB?.interfaces[link.bIf];
					const adminBothUp = Boolean(ifA?.adminUp && ifB?.adminUp);
					const linkOperUp = link.up && adminBothUp;
					const stpA = stpTree.bridges[link.a]?.ports[link.aIf];
					const stpB = stpTree.bridges[link.b]?.ports[link.bIf];
					const isStpBlocked = stpA?.portState === "blocking" || stpB?.portState === "blocking";
					const isTrunk = ifA?.switchport?.mode === "trunk" || ifB?.switchport?.mode === "trunk";
					const traceStatus = traceLinkMap.get(idx);
					const isSelected = selectedLinkIndex === idx;
					let strokeClass = "stroke-slate-400 dark:stroke-slate-600";
					let strokeDash;
					let strokeWidth = isSelected ? 3.2 : 2;
					if (!link.up) {
						strokeClass = "stroke-rose-500 dark:stroke-rose-500";
						strokeDash = "6 5";
					} else if (!adminBothUp) {
						strokeClass = "stroke-amber-500/80 dark:stroke-amber-400/70";
						strokeDash = "4 4";
					} else if (overlay === "stp" && isStpBlocked) {
						strokeClass = "stroke-amber-500 dark:stroke-amber-400";
						strokeDash = "6 4";
					} else if (traceStatus === "forwarded") {
						strokeClass = "stroke-emerald-500 dark:stroke-emerald-400";
						strokeWidth = 3.5;
					} else if (traceStatus === "blocked") {
						strokeClass = "stroke-rose-500 dark:stroke-rose-400";
						strokeDash = "5 4";
						strokeWidth = 3;
					} else if (isTrunk && linkOperUp) {
						strokeClass = "stroke-sky-600 dark:stroke-sky-400";
						strokeWidth = isSelected ? 3.2 : 2.5;
					} else if (linkOperUp) strokeClass = "stroke-emerald-600/80 dark:stroke-emerald-400/75";
					const mx = (a.x + b.x) / 2;
					const my = (a.y + b.y) / 2;
					const ax = a.x + (b.x - a.x) * .25;
					const ay = a.y + (b.y - a.y) * .25;
					const bx = b.x + (a.x - b.x) * .25;
					const by = b.y + (a.y - b.y) * .25;
					const midLabel = !link.up ? "DOWN (L1)" : !adminBothUp ? "ADMIN DOWN" : overlay === "stp" && isStpBlocked ? "STP BLK" : overlay === "vlan" && isTrunk ? `TRUNK ${(ifA?.switchport?.trunkAllowed ?? ifB?.switchport?.trunkAllowed ?? []).join(",") || "none"}` : overlay === "vlan" && !isTrunk ? `V${ifA?.switchport?.accessVlan ?? ifB?.switchport?.accessVlan ?? "1"}` : isTrunk ? "802.1Q" : "";
					const fwdVlan10 = isStpLinkForwarding(state, stpTree, link, 10);
					return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("g", {
						className: "cursor-pointer group",
						onClick: () => onSelectLink(idx),
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("line", {
								x1: a.x,
								y1: a.y,
								x2: b.x,
								y2: b.y,
								stroke: "transparent",
								strokeWidth: 18
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("line", {
								x1: a.x,
								y1: a.y,
								x2: b.x,
								y2: b.y,
								className: `${strokeClass} transition-colors duration-150`,
								strokeWidth,
								strokeDasharray: strokeDash
							}),
							traceStatus === "forwarded" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", {
								r: "4.5",
								className: "fill-emerald-500 dark:fill-emerald-300",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("animateMotion", {
									dur: "1.3s",
									repeatCount: "indefinite",
									path: `M${a.x},${a.y} L${b.x},${b.y}`
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("text", {
								x: ax,
								y: ay - 6,
								textAnchor: "middle",
								className: "fill-slate-500 dark:fill-slate-400 text-[9.5px] font-mono pointer-events-none",
								children: [shortPort(link.aIf), overlay === "stp" && stpA ? ` · ${stpA.portRole === "root" ? "R" : stpA.portRole === "designated" ? "D" : stpA.portState === "blocking" ? "BLK" : "—"}` : ""]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("text", {
								x: bx,
								y: by - 6,
								textAnchor: "middle",
								className: "fill-slate-500 dark:fill-slate-400 text-[9.5px] font-mono pointer-events-none",
								children: [shortPort(link.bIf), overlay === "stp" && stpB ? ` · ${stpB.portRole === "root" ? "R" : stpB.portRole === "designated" ? "D" : stpB.portState === "blocking" ? "BLK" : "—"}` : ""]
							}),
							(midLabel || isSelected) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("g", {
								transform: `translate(${mx}, ${my})`,
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("rect", {
									x: -40,
									y: -10,
									width: 80,
									height: 19,
									rx: 4,
									className: !link.up || traceStatus === "blocked" ? "fill-rose-50 dark:fill-rose-950/90 stroke-rose-400 dark:stroke-rose-700" : isStpBlocked ? "fill-amber-50 dark:fill-amber-950/90 stroke-amber-400 dark:stroke-amber-700" : isSelected ? "fill-sky-50 dark:fill-sky-950/90 stroke-sky-500" : "fill-white/95 dark:fill-slate-900/95 stroke-slate-200 dark:stroke-slate-700",
									strokeWidth: 1
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("text", {
									y: 3,
									textAnchor: "middle",
									className: !link.up || traceStatus === "blocked" ? "fill-rose-700 dark:fill-rose-300 text-[9px] font-mono font-semibold" : isStpBlocked ? "fill-amber-800 dark:fill-amber-300 text-[9px] font-mono font-semibold" : "fill-slate-700 dark:fill-slate-200 text-[9px] font-mono font-medium",
									children: midLabel || (fwdVlan10 ? "UP · FWD" : "UP")
								})]
							})
						]
					}, `${link.a}-${link.aIf}-${link.b}-${link.bIf}-${idx}`);
				}),
				nodes.map((node) => {
					const isActive = node.id === activeDeviceId;
					const isHost = node.kind === "host";
					const width = isHost ? 104 : 118;
					const height = isHost ? 46 : 54;
					return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("g", {
						transform: `translate(${node.x - width / 2}, ${node.y - height / 2})`,
						className: "cursor-pointer",
						onClick: () => onSelectDevice(node.id),
						role: "button",
						tabIndex: 0,
						"aria-label": `Выбрать узел ${node.hostname}`,
						onKeyDown: (e) => {
							if (e.key === "Enter" || e.key === " ") {
								e.preventDefault();
								onSelectDevice(node.id);
							}
						},
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("rect", {
								width,
								height,
								rx: isHost ? 8 : 6,
								className: isActive ? "fill-white dark:fill-slate-900 stroke-sky-600 dark:stroke-sky-400" : isHost ? "fill-slate-100/95 dark:fill-slate-900/85 stroke-slate-300 dark:stroke-slate-700 hover:stroke-slate-500" : "fill-white dark:fill-slate-900/95 stroke-slate-300 dark:stroke-slate-700 hover:stroke-sky-500",
								strokeWidth: isActive ? 2.2 : 1.2
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("text", {
								x: 10,
								y: 16,
								className: isActive ? "fill-sky-700 dark:fill-sky-300 text-[9px] font-mono font-semibold" : "fill-slate-500 dark:fill-slate-400 text-[9px] font-mono",
								children: [isHost ? "LINUX HOST" : node.kind === "router" ? "IOS ROUTER" : "CISCO L2", node.stpRoot ? " · ROOT" : ""]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("text", {
								x: 10,
								y: 33,
								className: "fill-slate-900 dark:fill-slate-100 text-[13px] font-semibold",
								children: node.hostname
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("text", {
								x: 10,
								y: height - 7,
								className: "fill-slate-500 dark:fill-slate-400 text-[9.5px] font-mono",
								children: overlay === "l3" || isHost ? node.ipLabel ?? "no ipv4" : node.vlanSummary ?? node.ipLabel ?? "VLAN 1"
							})
						]
					}, node.id);
				})
			]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "absolute bottom-2.5 left-3 pointer-events-none text-[11px] text-slate-500 dark:text-slate-400 bg-white/85 dark:bg-slate-900/85 px-2.5 py-1 rounded border border-slate-200/80 dark:border-slate-800/80",
			children: "Клик по узлу — переключить консоль (Cisco IOS / Linux) · Клик по линку — инспектор и отказ L1"
		})]
	});
};
// src/labs-workbench/components/NetworkCliWorkbench.tsx
function buildVirtualLinuxForHost(state, hostId) {
	const dev = state.devices[hostId];
	const nic = dev ? Object.values(dev.interfaces)[0] : void 0;
	return {
		hostname: dev?.hostname.toLowerCase() ?? hostId,
		user: "root",
		groups: ["root"],
		cwd: "/root",
		vfs: {
			"/": {
				kind: "dir",
				owner: "root",
				group: "root",
				mode: "0755"
			},
			"/root": {
				kind: "dir",
				owner: "root",
				group: "root",
				mode: "0700"
			},
			"/etc": {
				kind: "dir",
				owner: "root",
				group: "root",
				mode: "0755"
			},
			"/etc/hosts": {
				kind: "file",
				owner: "root",
				group: "root",
				mode: "0644",
				content: Object.values(state.devices).filter((d) => d.vendor === "linux-host").map((d) => {
					return `${(Object.values(d.interfaces)[0]?.ipv4?.address ?? "127.0.0.1").padEnd(16)} ${d.hostname.toLowerCase()}`;
				}).join("\n")
			}
		},
		interfaces: [{
			name: "lo",
			mac: "00:00:00:00:00:00",
			adminUp: true,
			ipv4: {
				address: "127.0.0.1",
				prefix: 8
			},
			mtu: 65536
		}, {
			name: nic?.name ?? "eth0",
			mac: `02:42:ac:10:00:${hostId.slice(-2).padStart(2, "0")}`,
			adminUp: nic?.adminUp ?? true,
			ipv4: nic?.ipv4 ? { ...nic.ipv4 } : void 0,
			mtu: 1500
		}],
		routes: nic?.ipv4 ? [{
			destination: `${nic.ipv4.address.split(".").slice(0, 3).join(".")}.0/${nic.ipv4.prefix}`,
			dev: nic.name,
			scope: "link"
		}] : [],
		services: [{
			name: "sshd",
			description: "OpenSSH Daemon",
			status: "active",
			port: 22,
			proto: "tcp"
		}],
		logs: [],
		flags: {
			readFiles: [],
			successfulPings: []
		}
	};
}
var NetworkCliWorkbench = ({ customScenario, onReceiptSaved }) => {
	const scenarios = (0, import_react.useMemo)(() => {
		if (!customScenario) return CLI_SCENARIO_CATALOG;
		return [{
			scenario: customScenario,
			category: "Свободная практика",
			legacyFile: "Network Builder export",
			revision: 1,
			isSandbox: true
		}, ...CLI_SCENARIO_CATALOG];
	}, [customScenario]);
	const [selectedId, setSelectedId] = (0, import_react.useState)(scenarios[0].scenario.id);
	const activeBundle = (0, import_react.useMemo)(() => scenarios.find((s) => s.scenario.id === selectedId) ?? scenarios[0], [scenarios, selectedId]);
	(0, import_react.useEffect)(() => {
		if (customScenario) setSelectedId(customScenario.id);
	}, [customScenario]);
	const engineRef = (0, import_react.useRef)(createCiscoLabEngine(activeBundle.scenario));
	const [netState, setNetState] = (0, import_react.useState)(() => engineRef.current.getState());
	const [selectedNodeId, setSelectedNodeId] = (0, import_react.useState)(() => activeBundle.scenario.initialState.activeDeviceId);
	const [attemptId, setAttemptId] = (0, import_react.useState)(() => createAttemptId("cli"));
	const [resetIndex, setResetIndex] = (0, import_react.useState)(0);
	const [overlay, setOverlay] = (0, import_react.useState)("stp");
	const [selectedLinkIndex, setSelectedLinkIndex] = (0, import_react.useState)(null);
	const [activeTrace, setActiveTrace] = (0, import_react.useState)(null);
	const [inspectorTab, setInspectorTab] = (0, import_react.useState)("goals");
	const [showHints, setShowHints] = (0, import_react.useState)(false);
	const [practiceMode, setPracticeMode] = (0, import_react.useState)("guided");
	const [receiptStatus, setReceiptStatus] = (0, import_react.useState)(null);
	const [hostShells, setHostShells] = (0, import_react.useState)({});
	const [input, setInput] = (0, import_react.useState)("");
	const [history, setHistory] = (0, import_react.useState)([]);
	const [historyIdx, setHistoryIdx] = (0, import_react.useState)(-1);
	const lineIdRef = (0, import_react.useRef)(1);
	const [lines, setLines] = (0, import_react.useState)([{
		id: 0,
		kind: "info",
		text: "NetOps Cisco IOS + Linux Host Engine · Введите ? для контекстной справки или Tab для автодополнения."
	}]);
	const outputEndRef = (0, import_react.useRef)(null);
	const inputRef = (0, import_react.useRef)(null);
	(0, import_react.useEffect)(() => {
		const fresh = createCiscoLabEngine(activeBundle.scenario);
		engineRef.current = fresh;
		const st = fresh.getState();
		setNetState(st);
		setSelectedNodeId(st.activeDeviceId);
		setAttemptId(createAttemptId("cli"));
		setResetIndex(0);
		setSelectedLinkIndex(null);
		setActiveTrace(null);
		setReceiptStatus(null);
		setHostShells({});
		setHistory([]);
		setHistoryIdx(-1);
		setLines([{
			id: ++lineIdRef.current,
			kind: "info",
			text: `Стенд загружен: ${activeBundle.scenario.title} (ID: ${activeBundle.scenario.id})`
		}]);
	}, [activeBundle]);
	(0, import_react.useEffect)(() => {
		outputEndRef.current?.scrollIntoView({
			behavior: "smooth",
			block: "nearest"
		});
	}, [lines]);
	const selectedDevice = netState.devices[selectedNodeId] ?? netState.devices[netState.activeDeviceId];
	const isLinuxNode = selectedDevice?.vendor === "linux-host";
	const currentLinuxState = (0, import_react.useMemo)(() => {
		if (!isLinuxNode || !selectedDevice) return null;
		return hostShells[selectedDevice.id] ?? buildVirtualLinuxForHost(netState, selectedDevice.id);
	}, [
		hostShells,
		isLinuxNode,
		netState,
		selectedDevice
	]);
	const currentPrompt = isLinuxNode ? `root@${selectedDevice.hostname.toLowerCase()}:${currentLinuxState?.cwd ?? "/root"}#` : engineRef.current.getPrompt();
	const { observation, results: goalResults } = (0, import_react.useMemo)(() => buildCliObservation(activeBundle.scenario, netState, attemptId, resetIndex), [
		activeBundle.scenario,
		netState,
		attemptId,
		resetIndex
	]);
	const compactSnapshot = (0, import_react.useMemo)(() => buildCompactCliSnapshot(activeBundle.scenario, netState, attemptId, resetIndex), [
		activeBundle.scenario,
		netState,
		attemptId,
		resetIndex
	]);
	const budgetMetrics = (0, import_react.useMemo)(() => measureJsonStateBudget(compactSnapshot.state), [compactSnapshot]);
	const stpSnapshot = (0, import_react.useMemo)(() => getSpanningTreeSnapshot(netState), [netState]);
	const allCiscoDevices = (0, import_react.useMemo)(() => Object.values(netState.devices).filter((d) => d.vendor === "cisco-ios"), [netState]);
	const allLinuxHosts = (0, import_react.useMemo)(() => Object.values(netState.devices).filter((d) => d.vendor === "linux-host"), [netState]);
	function appendLines(newItems) {
		setLines((prev) => [...prev.slice(-140), ...newItems.map((item) => ({
			...item,
			id: ++lineIdRef.current
		}))]);
	}
	function handleSelectNode(nodeId) {
		const dev = netState.devices[nodeId];
		if (!dev) return;
		setSelectedNodeId(nodeId);
		if (dev.vendor === "cisco-ios") {
			engineRef.current.selectDevice(nodeId);
			setNetState(engineRef.current.getState());
			appendLines([{
				kind: "info",
				text: `Консоль переключена → ${dev.hostname} (Cisco IOS)`
			}]);
		} else appendLines([{
			kind: "info",
			text: `Открыт Linux-терминал узла ${dev.hostname} (${Object.values(dev.interfaces)[0]?.ipv4?.address ?? "без IP"}) — попробуйте ip -br a, ping <ip>, cat /etc/hosts`
		}]);
		inputRef.current?.focus();
	}
	function handleReset() {
		const fresh = createCiscoLabEngine(activeBundle.scenario);
		engineRef.current = fresh;
		const st = fresh.getState();
		setNetState(st);
		setSelectedNodeId(st.activeDeviceId);
		setResetIndex((r) => r + 1);
		setActiveTrace(null);
		setReceiptStatus(null);
		setHostShells({});
		appendLines([{
			kind: "info",
			text: "Стенд сброшен к исходному состоянию (resetIndex увеличен)."
		}]);
	}
	function handleToggleLink(linkIndex) {
		const link = netState.links[linkIndex];
		if (!link) return;
		engineRef.current.setLinkState(linkIndex, !link.up);
		const updated = engineRef.current.getState();
		setNetState(updated);
		appendLines([{
			kind: "info",
			text: `L1-инъекция: линк ${link.a} (${link.aIf}) ↔ ${link.b} (${link.bIf}) переведён в ${!link.up ? "UP" : "DOWN"}. CST Spanning Tree пересчитан.`
		}]);
	}
	function maybeRecordReceipt(updatedState) {
		const check = buildCliObservation(activeBundle.scenario, updatedState, attemptId, resetIndex);
		if (check.observation.passed && !receiptStatus) {
			if (savePracticeReceipt(check.observation).ok) {
				setReceiptStatus("Локальная квитанция записана (credit: none · netops-academy-workbench20-receipts-v1:)");
				onReceiptSaved();
			}
		}
	}
	function runCommandLine(raw) {
		const trimmed = raw.trim();
		if (!trimmed) return;
		setHistory((prev) => [trimmed, ...prev.filter((h) => h !== trimmed)].slice(0, 40));
		setHistoryIdx(-1);
		if (isLinuxNode && currentLinuxState && selectedDevice) {
			const { nextState, result } = executeLinuxCommand(currentLinuxState, trimmed, { externalPing: (targetIp) => {
				const targetHost = Object.values(netState.devices).find((d) => d.vendor === "linux-host" && Object.values(d.interfaces).some((i) => i.ipv4?.address === targetIp));
				if (!targetHost) return {
					ok: false,
					detail: `Узел с IP ${targetIp} не найден в топологии стенда`
				};
				const trace = traceNetworkPath(netState, selectedDevice.id, targetHost.id);
				setActiveTrace(trace);
				return {
					ok: trace.reachable,
					detail: trace.summary
				};
			} });
			if (result.cleared) setLines([]);
			else {
				const out = [{
					kind: "cmd",
					prompt: currentPrompt,
					command: trimmed,
					text: ""
				}];
				if (result.stdout.length) out.push({
					kind: "output",
					text: result.stdout.join("\n")
				});
				if (result.stderr.length) out.push({
					kind: "error",
					text: result.stderr.join("\n")
				});
				appendLines(out);
			}
			setHostShells((prev) => ({
				...prev,
				[selectedDevice.id]: nextState
			}));
			setInput("");
			return;
		}
		const promptBefore = engineRef.current.getPrompt();
		const res = engineRef.current.execute(trimmed);
		const updated = engineRef.current.getState();
		setNetState(updated);
		const out = [{
			kind: "cmd",
			prompt: promptBefore,
			command: trimmed,
			text: ""
		}];
		if (res.output) out.push({
			kind: res.error ? "error" : "output",
			text: res.output
		});
		appendLines(out);
		const pingMatch = trimmed.match(/^ping\s+(\d+\.\d+\.\d+\.\d+)/i);
		if (pingMatch) {
			const targetIp = pingMatch[1];
			const peerDev = Object.values(updated.devices).find((d) => Object.values(d.interfaces).some((i) => i.ipv4?.address === targetIp));
			if (peerDev && peerDev.id !== updated.activeDeviceId) setActiveTrace(traceNetworkPath(updated, updated.activeDeviceId, peerDev.id));
		}
		maybeRecordReceipt(updated);
		setInput("");
	}
	function handleKeyDown(e) {
		if (e.key === "?" && !isLinuxNode) {
			e.preventDefault();
			const promptNow = engineRef.current.getPrompt();
			const helpText = engineRef.current.help(input);
			appendLines([{
				kind: "cmd",
				prompt: promptNow,
				command: `${input}?`,
				text: ""
			}, {
				kind: "output",
				text: helpText
			}]);
			return;
		}
		if (e.key === "Tab") {
			e.preventDefault();
			if (isLinuxNode && currentLinuxState) {
				const comp = completeLinuxInput(currentLinuxState, input);
				if (comp.line !== input) setInput(comp.line);
				else if (comp.options.length > 1) appendLines([{
					kind: "info",
					text: `Варианты: ${comp.options.join("  ")}`
				}]);
			} else {
				const comp = engineRef.current.complete(input);
				if (comp.completed && comp.completed !== input) setInput(comp.completed);
				else if (comp.candidates.length > 1) appendLines([{
					kind: "info",
					text: `Варианты: ${comp.candidates.join("  ")}`
				}]);
			}
			return;
		}
		if (e.key === "ArrowUp") {
			e.preventDefault();
			if (!history.length) return;
			const nextIdx = Math.min(historyIdx + 1, history.length - 1);
			setHistoryIdx(nextIdx);
			setInput(history[nextIdx]);
		} else if (e.key === "ArrowDown") {
			e.preventDefault();
			if (historyIdx <= 0) {
				setHistoryIdx(-1);
				setInput("");
			} else {
				const nextIdx = historyIdx - 1;
				setHistoryIdx(nextIdx);
				setInput(history[nextIdx]);
			}
		}
	}
	function runQuickHostPing(fromId, toId) {
		const trace = traceNetworkPath(netState, fromId, toId);
		setActiveTrace(trace);
		appendLines([{
			kind: trace.reachable ? "output" : "error",
			text: `[Трасса ${netState.devices[fromId]?.hostname} → ${netState.devices[toId]?.hostname}] ${trace.summary}`
		}]);
	}
	const quickCommands = isLinuxNode ? [
		"ip -br a",
		"ip r",
		"cat /etc/hosts",
		`ping ${allLinuxHosts.find((h) => h.id !== selectedDevice?.id)?.interfaces.eth0?.ipv4?.address ?? "10.10.10.11"}`
	] : [
		"show vlan brief",
		"show interfaces trunk",
		"show ip interface brief",
		"show spanning-tree",
		"enable",
		"conf t"
	];
	const passedCount = goalResults.filter((g) => g.passed).length;
	const selectedLink = selectedLinkIndex !== null ? netState.links[selectedLinkIndex] : null;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center gap-3 min-w-0",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
					className: "flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "font-medium whitespace-nowrap",
						children: "Сценарий"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
						value: selectedId,
						onChange: (e) => setSelectedId(e.target.value),
						className: "max-w-[340px] sm:max-w-[440px] truncate rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500",
						children: scenarios.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", {
							value: item.scenario.id,
							children: [
								"[",
								item.category,
								"] ",
								item.scenario.title
							]
						}, item.scenario.id))
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
							"Сложность ",
							activeBundle.scenario.difficulty,
							"/3"
						] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							"aria-hidden": "true",
							children: "·"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "font-mono",
							children: [
								allCiscoDevices.length,
								" SW / ",
								allLinuxHosts.length,
								" Host"
							]
						}),
						activeBundle.scenario.goals.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							"aria-hidden": "true",
							children: "·"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200",
							children: [
								"Цели ",
								passedCount,
								"/",
								goalResults.length
							]
						})] })
					]
				})]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center gap-2 shrink-0",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => setPracticeMode("guided"),
						className: `px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${practiceMode === "guided" ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"}`,
						children: "Сценарий"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => setPracticeMode("free"),
						className: `px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${practiceMode === "free" ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"}`,
						children: "Свободная диагностика"
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: handleReset,
					className: "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap transition-colors",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RotateCcw, { className: "w-3.5 h-3.5" }), "Сброс"]
				})]
			})]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "grid grid-cols-1 xl:grid-cols-12 gap-4 items-start",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "xl:col-span-7 space-y-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Layers, { className: "w-3.5 h-3.5 text-sky-600 dark:text-sky-400" }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Слой схемы" }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "flex items-center gap-1 ml-1 p-0.5 rounded-md bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700",
									children: [
										["l1", "L1 Линки"],
										["vlan", "L2 VLAN"],
										["stp", "STP"],
										["l3", "L3 IP"]
									].map(([id, label]) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: () => setOverlay(id),
										className: `px-2 py-1 text-xs rounded whitespace-nowrap transition-colors ${overlay === id ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"}`,
										children: label
									}, id))
								})
							]
						}), allLinuxHosts.length >= 2 && (() => {
							const first = allLinuxHosts[0];
							const firstSubnet = Object.values(first.interfaces)[0]?.ipv4?.address?.split(".").slice(0, 3).join(".");
							const peer = [...allLinuxHosts].reverse().find((h) => h.id !== first.id && Object.values(h.interfaces)[0]?.ipv4?.address?.startsWith(`${firstSubnet}.`)) ?? allLinuxHosts[allLinuxHosts.length - 1];
							return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "flex items-center gap-1.5",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => runQuickHostPing(first.id, peer.id),
									className: "inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wifi, { className: "w-3.5 h-3.5 text-sky-600 dark:text-sky-400" }),
										"Трасса ",
										first.hostname,
										" → ",
										peer.hostname
									]
								})
							});
						})()]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "h-[340px] sm:h-[370px]",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TopologyCanvas, {
							state: netState,
							activeDeviceId: selectedNodeId,
							overlay,
							selectedLinkIndex,
							activeTrace,
							onSelectDevice: handleSelectNode,
							onSelectLink: (idx) => setSelectedLinkIndex(idx === selectedLinkIndex ? null : idx)
						})
					}),
					selectedLink && selectedLinkIndex !== null && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-0.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "font-medium text-slate-900 dark:text-slate-100 font-mono",
								children: [
									selectedLink.a,
									" (",
									selectedLink.aIf,
									") ↔ ",
									selectedLink.b,
									" (",
									selectedLink.bIf,
									")"
								]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-slate-500 dark:text-slate-400",
								children: [
									"Физический статус: ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
										className: selectedLink.up ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400",
										children: selectedLink.up ? "UP" : "DOWN (обрыв)"
									}),
									" · ",
									"Клик по кнопке имитирует физический обрыв/восстановление кабеля с мгновенным пересчётом CST STP."
								]
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => handleToggleLink(selectedLinkIndex),
							className: "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium whitespace-nowrap border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Unplug, { className: "w-3.5 h-3.5" }), selectedLink.up ? "Разорвать линк (L1 Down)" : "Восстановить линк (L1 Up)"]
						})]
					}),
					activeTrace && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "px-4 py-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "font-semibold text-slate-900 dark:text-slate-100",
									children: [
										"Трассировка пути: ",
										netState.devices[activeTrace.fromId]?.hostname,
										" → ",
										netState.devices[activeTrace.toId]?.hostname,
										" ",
										"· ",
										activeTrace.reachable ? "ДОСТИЖИМ" : "СБРОС / НЕДОСТИЖИМ"
									]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									onClick: () => setActiveTrace(null),
									className: "text-slate-500 hover:text-slate-900 dark:hover:text-slate-100",
									children: "Скрыть"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-slate-600 dark:text-slate-300",
								children: activeTrace.summary
							}),
							activeTrace.hops.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-slate-500 dark:text-slate-400",
								children: activeTrace.hops.map((hop, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [i > 0 && " → ", /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: hop.status === "blocked" ? "text-rose-600 dark:text-rose-400 font-semibold" : "text-emerald-700 dark:text-emerald-400",
									children: [
										hop.fromId,
										"→",
										hop.toId,
										" (",
										hop.note,
										")"
									]
								})] }, i))
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "flex items-center gap-1 px-3 pt-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto",
							children: [
								["goals", `Задачи и цели${goalResults.length ? ` (${passedCount}/${goalResults.length})` : ""}`],
								["ports", `Порты ${selectedDevice?.hostname ?? ""}`],
								["stp", "CST Spanning Tree"],
								["config", "Running-Config"],
								["core", "Lab Core & Snapshot"]
							].map(([tabId, label]) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setInspectorTab(tabId),
								className: `px-3 py-2 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${inspectorTab === tabId ? "border-sky-600 dark:border-sky-400 text-slate-900 dark:text-slate-100" : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"}`,
								children: label
							}, tabId))
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "p-4 text-xs space-y-3 max-h-[290px] overflow-y-auto",
							children: [
								inspectorTab === "goals" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "text-slate-600 dark:text-slate-300 leading-relaxed",
										children: activeBundle.scenario.description
									}),
									receiptStatus && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "px-3 py-2 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-medium",
										children: [
											activeBundle.scenario.successMessage,
											" · ",
											receiptStatus
										]
									}),
									practiceMode === "guided" && (activeBundle.scenario.steps?.length ?? 0) > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-2",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex items-center justify-between",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
												className: "font-semibold text-slate-800 dark:text-slate-200",
												children: [
													"Пошаговый маршрут (",
													activeBundle.scenario.steps?.length ?? 0,
													")"
												]
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
												type: "button",
												onClick: () => setShowHints((v) => !v),
												className: "inline-flex items-center gap-1 text-sky-700 dark:text-sky-400 hover:underline",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleQuestionMark, { className: "w-3.5 h-3.5" }), showHints ? "Скрыть подсказки" : "Показать подсказки"]
											})]
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ol", {
											className: "space-y-2",
											children: (activeBundle.scenario.steps ?? []).map((step, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
												className: "pb-2 border-b border-slate-100 dark:border-slate-800/80 last:border-0",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
													className: "text-slate-800 dark:text-slate-200",
													children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
														className: "font-mono text-slate-400 mr-1.5",
														children: [
															"0",
															idx + 1,
															"."
														]
													}), step.instruction]
												}), showHints && step.hint && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
													className: "mt-1 text-slate-500 dark:text-slate-400 pl-6",
													children: ["Подсказка: ", step.hint]
												})]
											}, step.id))
										})]
									}),
									goalResults.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1.5 pt-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "font-semibold text-slate-800 dark:text-slate-200",
											children: "Автоматическая проверка целей (GoalEvaluator)"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
											className: "space-y-1",
											children: goalResults.map((g, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
												className: "flex items-start gap-2",
												children: [g.passed ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Circle, { className: "w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0 mt-0.5" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: g.passed ? "text-emerald-800 dark:text-emerald-300" : "text-slate-600 dark:text-slate-400",
													children: g.detail
												})]
											}, i))
										})]
									})
								] }),
								inspectorTab === "ports" && selectedDevice && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "overflow-x-auto",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
										className: "w-full text-left border-collapse font-mono text-[11px]",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
											className: "border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
													className: "py-1.5 pr-3",
													children: "Интерфейс"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
													className: "py-1.5 pr-3",
													children: "Admin"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
													className: "py-1.5 pr-3",
													children: "Режим"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
													className: "py-1.5 pr-3",
													children: "VLAN / Allowed"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
													className: "py-1.5",
													children: "IPv4"
												})
											]
										}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: Object.values(selectedDevice.interfaces).map((iface) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
											className: "border-b border-slate-100 dark:border-slate-800/60 text-slate-800 dark:text-slate-200",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "py-1.5 pr-3 font-medium",
													children: iface.name
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "py-1.5 pr-3",
													children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
														className: iface.adminUp ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400",
														children: iface.adminUp ? "UP" : "DOWN"
													})
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "py-1.5 pr-3",
													children: iface.switchport?.mode ?? "routed/l3"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "py-1.5 pr-3",
													children: iface.switchport?.mode === "access" ? `VLAN ${iface.switchport.accessVlan ?? 1}` : iface.switchport?.mode === "trunk" ? (iface.switchport.trunkAllowed ?? []).join(",") || "none" : "—"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "py-1.5 tabular-nums",
													children: iface.ipv4 ? `${iface.ipv4.address}/${iface.ipv4.prefix}` : "—"
												})
											]
										}, iface.name)) })]
									})
								}),
								inspectorTab === "stp" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "space-y-2 font-mono text-[11px]",
									children: Object.entries(stpSnapshot.bridges).map(([id, bridge]) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "pb-2 border-b border-slate-100 dark:border-slate-800 last:border-0",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "font-semibold text-slate-900 dark:text-slate-100",
											children: [
												netState.devices[id]?.hostname ?? id,
												" · Priority ",
												bridge.bridgeId.priority,
												" · MAC ",
												bridge.bridgeId.mac,
												" ",
												bridge.rootDevice === id ? "· [ROOT BRIDGE]" : `· Root=${bridge.rootDevice} (cost ${bridge.rootPathCost})`
											]
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "mt-1 flex flex-wrap gap-x-4 gap-y-1 text-slate-600 dark:text-slate-400",
											children: Object.entries(bridge.ports).map(([pName, p]) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
												pName.replace("FastEthernet", "Fa"),
												":",
												" ",
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("strong", {
													className: p.portState === "blocking" ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400",
													children: [
														p.portRole.toUpperCase(),
														" (",
														p.portState.toUpperCase(),
														")"
													]
												})
											] }, pName))
										})]
									}, id))
								}),
								inspectorTab === "config" && selectedDevice && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-center justify-between text-slate-500 dark:text-slate-400",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: selectedDevice.vendor === "cisco-ios" ? `running-config · ${selectedDevice.hostname}` : `Linux Host · ${selectedDevice.hostname}` }), selectedDevice.vendor === "cisco-ios" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: hasUnsavedChanges(selectedDevice) ? "text-amber-700 dark:text-amber-400 font-medium" : "text-emerald-700 dark:text-emerald-400 font-medium",
											children: hasUnsavedChanges(selectedDevice) ? "Есть несохранённые изменения (выполните wr)" : "Синхронизировано со startup-config"
										})]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", {
										className: "p-3 rounded-md bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto",
										children: selectedDevice.vendor === "cisco-ios" ? getDeviceRunningConfig(selectedDevice) : `# Linux host ${selectedDevice.hostname}\n# Интерфейсы: ${Object.values(selectedDevice.interfaces).map((i) => `${i.name}=${i.ipv4 ? `${i.ipv4.address}/${i.ipv4.prefix}` : "unassigned"}`).join(", ")}`
									})]
								}),
								inspectorTab === "core" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-2 font-mono text-[11px]",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "grid grid-cols-2 sm:grid-cols-3 gap-2 text-slate-700 dark:text-slate-300",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
													className: "text-slate-400",
													children: "scenarioRef"
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
													compactSnapshot.scenarioRef.id,
													"@",
													compactSnapshot.scenarioRef.revision
												] })] }),
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
													className: "text-slate-400",
													children: "adapterRef"
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
													compactSnapshot.adapterRef.id,
													"@",
													compactSnapshot.adapterRef.revision
												] })] }),
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
													className: "text-slate-400",
													children: "JSON Budget (Core ≤ 4096)"
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
													className: budgetMetrics.withinCoreLimit ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600",
													children: [
														budgetMetrics.nodes,
														" узлов · depth ",
														budgetMetrics.maxDepth,
														" · ",
														budgetMetrics.withinCoreLimit ? "OK" : "LIMIT"
													]
												})] })
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "text-slate-500 dark:text-slate-400 font-sans",
											children: [
												"Наследует исходный файл: ",
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
													className: "font-mono",
													children: activeBundle.legacyFile
												}),
												". История терминала и анимации вынесены в эфемерный UI-канал и не раздувают ",
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
													className: "font-mono",
													children: "LabSnapshot.state"
												}),
												"."
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", {
											className: "p-2.5 rounded bg-slate-950 text-slate-200 overflow-x-auto max-h-[140px]",
											children: JSON.stringify({
												observation,
												snapshotMeta: {
													schema: compactSnapshot.schema,
													resetIndex: compactSnapshot.resetIndex
												}
											}, null, 2)
										})
									]
								})
							]
						})]
					})
				]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "xl:col-span-5 flex flex-col rounded-lg border border-slate-300 dark:border-slate-700 bg-[#0b1220] text-slate-100 overflow-hidden shadow-xs",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#10192b] border-b border-slate-800",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2 min-w-0",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Terminal, { className: "w-4 h-4 text-sky-400 shrink-0" }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-xs font-mono font-semibold text-slate-100 truncate",
									children: selectedDevice?.hostname ?? "SW1"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "text-[11px] text-slate-400 whitespace-nowrap",
									children: ["· ", isLinuxNode ? "Linux Shell (VFS + IP)" : `Cisco IOS (${selectedDevice?.modeCtx.mode})`]
								})
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-1 flex-wrap",
							children: [allCiscoDevices.map((sw) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => handleSelectNode(sw.id),
								className: `px-2 py-0.5 text-[11px] font-mono rounded transition-colors ${selectedNodeId === sw.id ? "bg-sky-600 text-white" : "bg-slate-800 text-slate-300 hover:bg-slate-700"}`,
								children: sw.hostname
							}, sw.id)), allLinuxHosts.slice(0, 4).map((h) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => handleSelectNode(h.id),
								className: `px-2 py-0.5 text-[11px] font-mono rounded transition-colors ${selectedNodeId === h.id ? "bg-emerald-600 text-white" : "bg-slate-800/80 text-emerald-300 hover:bg-slate-700"}`,
								children: h.hostname
							}, h.id))]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-3.5 font-mono text-[12.5px] leading-relaxed h-[390px] xl:h-[470px] overflow-y-auto space-y-1.5 cursor-text",
						onClick: () => inputRef.current?.focus(),
						role: "log",
						"aria-label": "Вывод терминала NetOps",
						"aria-live": "polite",
						children: [lines.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "whitespace-pre-wrap break-words",
							children: [
								entry.kind === "cmd" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "text-sky-400 select-none",
									children: [entry.prompt, " "]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-white font-medium",
									children: entry.command
								})] }),
								entry.kind === "output" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-slate-200",
									children: entry.text
								}),
								entry.kind === "error" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-rose-300 flex items-start gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TriangleAlert, { className: "w-3.5 h-3.5 shrink-0 mt-0.5" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: entry.text })]
								}),
								entry.kind === "info" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-slate-400 text-[11.5px]",
									children: entry.text
								})
							]
						}, entry.id)), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { ref: outputEndRef })]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "px-3 py-2 bg-[#0f1727] border-t border-slate-800/90 flex items-center gap-1.5 overflow-x-auto",
						children: quickCommands.map((cmd) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => runCommandLine(cmd),
							className: "px-2 py-1 text-[11px] font-mono rounded bg-slate-800/90 text-slate-300 hover:text-white hover:bg-slate-700 whitespace-nowrap shrink-0 transition-colors",
							children: cmd
						}, cmd))
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
						onSubmit: (e) => {
							e.preventDefault();
							runCommandLine(input);
						},
						className: "flex items-center gap-2 px-3.5 py-2.5 bg-[#080e1a] border-t border-slate-800",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "font-mono text-xs text-sky-400 whitespace-nowrap select-none",
								children: currentPrompt
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								ref: inputRef,
								type: "text",
								value: input,
								onChange: (e) => setInput(e.target.value),
								onKeyDown: handleKeyDown,
								placeholder: isLinuxNode ? "ip -br a, ping 10.10.10.12, help" : "show vlan brief, conf t, ? или Tab",
								autoComplete: "off",
								autoCapitalize: "none",
								spellCheck: false,
								"aria-label": "Строка ввода команды терминала",
								className: "flex-1 min-w-0 bg-transparent text-white font-mono text-xs sm:text-[13px] placeholder:text-slate-500 focus:outline-none"
							}),
							!isLinuxNode && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => {
									const helpText = engineRef.current.help(input);
									appendLines([{
										kind: "cmd",
										prompt: currentPrompt,
										command: `${input}?`,
										text: ""
									}, {
										kind: "output",
										text: helpText
									}]);
									inputRef.current?.focus();
								},
								title: "Контекстная справка Cisco ?",
								className: "px-2 py-1 text-xs font-mono rounded bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 shrink-0",
								children: "?"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "submit",
								className: "inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-sky-600 text-white hover:bg-sky-500 whitespace-nowrap shrink-0",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Play, { className: "w-3 h-3" }), "Enter"]
							})
						]
					})
				]
			})]
		})]
	});
};
// src/labs-workbench/components/LinuxLabWorkbench.tsx
function createCrossTopologySwitchEngine() {
	return new LabEngine(ciscoIosProfile, ciscoIosCommands, {
		activeDeviceId: "sw1",
		devices: { sw1: {
			id: "sw1",
			hostname: "SW1",
			vendor: "cisco-ios",
			privilege: 0,
			modeCtx: { mode: "exec" },
			interfaces: {
				"FastEthernet0/1": {
					name: "FastEthernet0/1",
					adminUp: true,
					switchport: {
						mode: "access",
						accessVlan: 1
					}
				},
				"FastEthernet0/2": {
					name: "FastEthernet0/2",
					adminUp: true,
					switchport: {
						mode: "access",
						accessVlan: 10
					}
				}
			},
			vlans: {
				1: {
					id: 1,
					name: "default",
					active: true
				},
				10: {
					id: 10,
					name: "APP_VLAN",
					active: true
				}
			},
			routes: []
		} },
		links: []
	});
}
var LinuxLabWorkbench = ({ onReceiptSaved }) => {
	const [scenarioId, setScenarioId] = (0, import_react.useState)(LINUX_SCENARIO_CATALOG[0].id);
	const scenario = (0, import_react.useMemo)(() => LINUX_SCENARIO_CATALOG.find((s) => s.id === scenarioId) ?? LINUX_SCENARIO_CATALOG[0], [scenarioId]);
	const [hostState, setHostState] = (0, import_react.useState)(() => scenario.initialState());
	const [attemptId, setAttemptId] = (0, import_react.useState)(() => createAttemptId("linux"));
	const [resetIndex, setResetIndex] = (0, import_react.useState)(0);
	const [receiptMsg, setReceiptMsg] = (0, import_react.useState)(null);
	const [inspectorTab, setInspectorTab] = (0, import_react.useState)("vfs");
	const switchEngineRef = (0, import_react.useRef)(createCrossTopologySwitchEngine());
	const [switchState, setSwitchState] = (0, import_react.useState)(() => switchEngineRef.current.getState());
	const [activeConsole, setActiveConsole] = (0, import_react.useState)("linux");
	const [input, setInput] = (0, import_react.useState)("");
	const [history, setHistory] = (0, import_react.useState)([]);
	const [histIdx, setHistIdx] = (0, import_react.useState)(-1);
	const seqRef = (0, import_react.useRef)(1);
	const [entries, setEntries] = (0, import_react.useState)([]);
	const endRef = (0, import_react.useRef)(null);
	const inputRef = (0, import_react.useRef)(null);
	(0, import_react.useEffect)(() => {
		setHostState(scenario.initialState());
		switchEngineRef.current = createCrossTopologySwitchEngine();
		setSwitchState(switchEngineRef.current.getState());
		setActiveConsole("linux");
		setAttemptId(createAttemptId("linux"));
		setResetIndex(0);
		setReceiptMsg(null);
		setHistory([]);
		setHistIdx(-1);
		setEntries([{
			id: ++seqRef.current,
			kind: "info",
			text: `Linux Lab · ${scenario.title} · Введите help для списка команд, Tab для дополнения.`
		}]);
	}, [scenario]);
	(0, import_react.useEffect)(() => {
		endRef.current?.scrollIntoView({
			behavior: "smooth",
			block: "nearest"
		});
	}, [entries]);
	const { observation, goalResults } = (0, import_react.useMemo)(() => buildLinuxObservation(scenario, hostState, attemptId, resetIndex), [
		scenario,
		hostState,
		attemptId,
		resetIndex
	]);
	const snapshot = (0, import_react.useMemo)(() => buildLinuxSnapshot(scenario, hostState, attemptId, resetIndex), [
		scenario,
		hostState,
		attemptId,
		resetIndex
	]);
	const budget = (0, import_react.useMemo)(() => measureJsonStateBudget(snapshot.state), [snapshot]);
	const prompt = activeConsole === "switch" ? switchEngineRef.current.getPrompt() : `${hostState.user}@${hostState.hostname}:${hostState.cwd}${hostState.user === "root" ? "#" : "$"}`;
	function pushEntries(items) {
		setEntries((prev) => [...prev.slice(-120), ...items.map((x) => ({
			...x,
			id: ++seqRef.current
		}))]);
	}
	function handleReset() {
		setHostState(scenario.initialState());
		switchEngineRef.current = createCrossTopologySwitchEngine();
		setSwitchState(switchEngineRef.current.getState());
		setResetIndex((r) => r + 1);
		setReceiptMsg(null);
		pushEntries([{
			kind: "info",
			text: "Хост сброшен в начальное состояние."
		}]);
	}
	function evaluateCrossPing(targetIp) {
		if (targetIp !== "10.10.10.20") return {
			ok: false,
			detail: `Узел ${targetIp} отсутствует в сегменте (целевой сервер db-01: 10.10.10.20)`
		};
		const sw = switchEngineRef.current.getState().devices.sw1;
		const fa1 = sw?.interfaces["FastEthernet0/1"];
		const fa2 = sw?.interfaces["FastEthernet0/2"];
		if (!fa1?.adminUp) return {
			ok: false,
			detail: "Порт SW1 FastEthernet0/1 выключен (admin down)"
		};
		if (fa1.switchport?.mode !== "access" || fa1.switchport.accessVlan !== 10) return {
			ok: false,
			detail: `Изоляция L2: SW1 Fa0/1 сейчас в VLAN ${fa1.switchport?.accessVlan ?? 1}, а db-01 на Fa0/2 в VLAN 10. Переключитесь на консоль SW1!`
		};
		if (!fa2?.adminUp || fa2.switchport?.accessVlan !== 10) return {
			ok: false,
			detail: "Порт db-01 на SW1 Fa0/2 не готов в VLAN 10"
		};
		return {
			ok: true,
			detail: "app-01 (eth0 UP) → SW1 Fa0/1 (VLAN 10) → SW1 Fa0/2 (VLAN 10) → db-01"
		};
	}
	function runLine(raw) {
		const trimmed = raw.trim();
		if (!trimmed) return;
		setHistory((prev) => [trimmed, ...prev.filter((h) => h !== trimmed)].slice(0, 40));
		setHistIdx(-1);
		if (activeConsole === "switch") {
			const pBefore = switchEngineRef.current.getPrompt();
			const res = switchEngineRef.current.execute(trimmed);
			setSwitchState(switchEngineRef.current.getState());
			const out = [{
				kind: "cmd",
				prompt: pBefore,
				cmd: trimmed,
				text: ""
			}];
			if (res.output) out.push({
				kind: res.error ? "stderr" : "stdout",
				text: res.output
			});
			pushEntries(out);
			setInput("");
			return;
		}
		const { nextState, result } = executeLinuxCommand(hostState, trimmed, {
			peerTargets: scenario.peerTargets,
			externalPing: scenario.linkedSwitchScenario ? evaluateCrossPing : void 0
		});
		setHostState(nextState);
		if (result.cleared) setEntries([]);
		else {
			const out = [{
				kind: "cmd",
				prompt,
				cmd: trimmed,
				text: ""
			}];
			if (result.stdout.length) out.push({
				kind: "stdout",
				text: result.stdout.join("\n")
			});
			if (result.stderr.length) out.push({
				kind: "stderr",
				text: result.stderr.join("\n")
			});
			pushEntries(out);
		}
		const check = buildLinuxObservation(scenario, nextState, attemptId, resetIndex);
		if (check.observation.passed && !receiptMsg) {
			if (savePracticeReceipt(check.observation).ok) {
				setReceiptMsg("Все цели выполнены · локальная квитанция записана (credit: none)");
				onReceiptSaved();
			}
		}
		setInput("");
	}
	function handleKeyDown(e) {
		if (e.key === "Tab") {
			e.preventDefault();
			if (activeConsole === "switch") {
				const comp = switchEngineRef.current.complete(input);
				if (comp.completed && comp.completed !== input) setInput(comp.completed);
			} else {
				const comp = completeLinuxInput(hostState, input);
				if (comp.line !== input) setInput(comp.line);
				else if (comp.options.length > 1) pushEntries([{
					kind: "info",
					text: `Дополнения: ${comp.options.join("  ")}`
				}]);
			}
		} else if (e.key === "ArrowUp") {
			e.preventDefault();
			if (!history.length) return;
			const idx = Math.min(histIdx + 1, history.length - 1);
			setHistIdx(idx);
			setInput(history[idx]);
		} else if (e.key === "ArrowDown") {
			e.preventDefault();
			if (histIdx <= 0) {
				setHistIdx(-1);
				setInput("");
			} else {
				const idx = histIdx - 1;
				setHistIdx(idx);
				setInput(history[idx]);
			}
		}
	}
	const passedCount = goalResults.filter((g) => g.passed).length;
	const swFa1 = switchState.devices.sw1?.interfaces["FastEthernet0/1"];
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-center gap-3 min-w-0",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: "flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "font-medium whitespace-nowrap",
							children: "Сценарий Linux"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
							value: scenarioId,
							onChange: (e) => setScenarioId(e.target.value),
							className: "max-w-[340px] sm:max-w-[460px] truncate rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500",
							children: LINUX_SCENARIO_CATALOG.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
								value: item.id,
								children: item.title
							}, item.id))
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: scenario.subtitle }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								"aria-hidden": "true",
								children: "·"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200",
								children: [
									"Цели ",
									passedCount,
									"/",
									goalResults.length
								]
							})
						]
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: handleReset,
					className: "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RotateCcw, { className: "w-3.5 h-3.5" }), "Сбросить хост"]
				})]
			}),
			scenario.linkedSwitchScenario && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-center gap-2 font-mono",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: hostState.interfaces.find((i) => i.name === "eth0")?.adminUp ? "text-emerald-700 dark:text-emerald-400 font-semibold" : "text-rose-600 dark:text-rose-400 font-semibold",
							children: [
								"app-01 (eth0: ",
								hostState.interfaces.find((i) => i.name === "eth0")?.adminUp ? "UP" : "DOWN",
								")"
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-slate-400",
							children: "───"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: swFa1?.switchport?.accessVlan === 10 ? "text-emerald-700 dark:text-emerald-400 font-semibold" : "text-amber-700 dark:text-amber-400 font-semibold",
							children: [
								"SW1 Fa0/1 (VLAN ",
								swFa1?.switchport?.accessVlan ?? 1,
								")"
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-slate-400",
							children: "───"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-emerald-700 dark:text-emerald-400",
							children: "SW1 Fa0/2 (VLAN 10)"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-slate-400",
							children: "───"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-slate-800 dark:text-slate-200",
							children: "db-01 (10.10.10.20)"
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => {
							setActiveConsole("linux");
							inputRef.current?.focus();
						},
						className: `px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${activeConsole === "linux" ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs" : "text-slate-600 dark:text-slate-400"}`,
						children: "Терминал app-01 (Linux)"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => {
							setActiveConsole("switch");
							inputRef.current?.focus();
						},
						className: `px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${activeConsole === "switch" ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs" : "text-slate-600 dark:text-slate-400"}`,
						children: "Консоль SW1 (Cisco IOS)"
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 xl:grid-cols-12 gap-4 items-start",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "xl:col-span-7 flex flex-col rounded-lg border border-slate-300 dark:border-slate-700 bg-[#0b1220] text-slate-100 overflow-hidden",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between px-4 py-2.5 bg-[#10192b] border-b border-slate-800",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center gap-2 text-xs font-mono",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Terminal, { className: "w-4 h-4 text-emerald-400" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-semibold text-white",
										children: activeConsole === "switch" ? "SW1 · Cisco IOS" : `${hostState.user}@${hostState.hostname}`
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "text-slate-400",
										children: ["· ", activeConsole === "switch" ? "switchport / vlan" : `cwd: ${hostState.cwd}`]
									})
								]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-[11px] font-mono text-slate-400",
								children: "Deterministic POSIX · No Host Exec"
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "p-4 font-mono text-[12.5px] leading-relaxed h-[390px] xl:h-[440px] overflow-y-auto space-y-1.5 cursor-text",
							onClick: () => inputRef.current?.focus(),
							role: "log",
							"aria-label": "Вывод Linux терминала",
							children: [entries.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "whitespace-pre-wrap break-words",
								children: [
									entry.kind === "cmd" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: activeConsole === "switch" ? "text-sky-400" : "text-emerald-400",
										children: [entry.prompt, " "]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-white font-medium",
										children: entry.cmd
									})] }),
									entry.kind === "stdout" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-slate-200",
										children: entry.text
									}),
									entry.kind === "stderr" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-rose-300",
										children: entry.text
									}),
									entry.kind === "info" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-slate-400 text-[11.5px]",
										children: entry.text
									})
								]
							}, entry.id)), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { ref: endRef })]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "px-3 py-2 bg-[#0f1727] border-t border-slate-800 flex items-center gap-1.5 overflow-x-auto",
							children: (activeConsole === "switch" ? [
								"enable",
								"conf t",
								"int fa0/1",
								"switchport access vlan 10",
								"show vlan brief"
							] : scenario.suggestedCommands).map((cmd) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => runLine(cmd),
								className: "px-2 py-1 text-[11px] font-mono rounded bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white whitespace-nowrap shrink-0",
								children: cmd
							}, cmd))
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
							onSubmit: (e) => {
								e.preventDefault();
								runLine(input);
							},
							className: "flex items-center gap-2 px-3.5 py-2.5 bg-[#080e1a] border-t border-slate-800",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: `font-mono text-xs whitespace-nowrap select-none ${activeConsole === "switch" ? "text-sky-400" : "text-emerald-400"}`,
									children: prompt
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									ref: inputRef,
									type: "text",
									value: input,
									onChange: (e) => setInput(e.target.value),
									onKeyDown: handleKeyDown,
									placeholder: activeConsole === "switch" ? "enable, conf t, show vlan brief..." : "ls -la, chmod 0740 reports, ip -br a, help",
									autoComplete: "off",
									autoCapitalize: "none",
									spellCheck: false,
									"aria-label": "Команда Linux терминала",
									className: "flex-1 min-w-0 bg-transparent text-white font-mono text-xs sm:text-[13px] placeholder:text-slate-500 focus:outline-none"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "submit",
									className: "inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-emerald-600 text-white hover:bg-emerald-500 whitespace-nowrap shrink-0",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Play, { className: "w-3 h-3" }), "Enter"]
								})
							]
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "xl:col-span-5 space-y-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "font-semibold text-sm text-slate-900 dark:text-slate-100",
								children: scenario.title
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-slate-600 dark:text-slate-300 leading-relaxed",
								children: scenario.description
							}),
							scenario.compatNote && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-[11px] text-slate-500 dark:text-slate-400",
								children: scenario.compatNote
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800",
								children: ["Подсказка: ", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "font-mono text-slate-700 dark:text-slate-300",
									children: scenario.hint
								})]
							}),
							receiptMsg && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "px-3 py-2 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-medium",
								children: receiptMsg
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
								className: "space-y-1.5 pt-1",
								children: goalResults.map((g) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
									className: "flex items-start gap-2",
									children: [g.passed ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Circle, { className: "w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0 mt-0.5" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: g.passed ? "text-emerald-800 dark:text-emerald-300 font-medium" : "text-slate-600 dark:text-slate-300",
										children: g.label
									})]
								}, g.id))
							})
						]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "flex items-center gap-1 px-3 pt-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto",
							children: [
								[
									"vfs",
									"Файлы и права",
									FolderTree
								],
								[
									"net",
									"Сеть и маршруты",
									Network
								],
								[
									"services",
									"Сервисы",
									Server
								],
								[
									"core",
									"Lab Core",
									Terminal
								]
							].map(([id, label, Icon]) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								onClick: () => setInspectorTab(id),
								className: `inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium border-b-2 whitespace-nowrap ${inspectorTab === id ? "border-emerald-600 dark:border-emerald-400 text-slate-900 dark:text-slate-100" : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"}`,
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, { className: "w-3.5 h-3.5" }), label]
							}, id))
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "p-4 text-xs max-h-[260px] overflow-y-auto",
							children: [
								inspectorTab === "vfs" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
									className: "w-full text-left border-collapse font-mono text-[11px]",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
										className: "border-b border-slate-200 dark:border-slate-800 text-slate-500",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "py-1 pr-2",
												children: "Путь"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "py-1 pr-2",
												children: "Права"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "py-1 pr-2",
												children: "Octal"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "py-1",
												children: "Владелец"
											})
										]
									}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: Object.entries(hostState.vfs).sort(([a], [b]) => a.localeCompare(b)).map(([path, node]) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
										className: "border-b border-slate-100 dark:border-slate-800/60",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
												className: "py-1.5 pr-2 font-medium text-slate-900 dark:text-slate-100",
												children: path
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
												className: "py-1.5 pr-2 text-sky-700 dark:text-sky-400",
												children: formatModeSymbolic(node)
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
												className: "py-1.5 pr-2 tabular-nums text-slate-700 dark:text-slate-300",
												children: node.mode
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
												className: "py-1.5 text-slate-500 dark:text-slate-400",
												children: [
													node.owner,
													":",
													node.group
												]
											})
										]
									}, path)) })]
								}),
								inspectorTab === "net" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-3 font-mono text-[11px]",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-slate-500 mb-1",
										children: "Интерфейсы"
									}), hostState.interfaces.map((i) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800/60",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "font-semibold text-slate-900 dark:text-slate-100",
												children: i.name
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: i.adminUp ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400",
												children: i.adminUp ? "UP" : "DOWN"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "tabular-nums text-slate-700 dark:text-slate-300",
												children: i.ipv4 ? `${i.ipv4.address}/${i.ipv4.prefix}` : "no ip"
											})
										]
									}, i.name))] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-slate-500 mb-1",
										children: "Таблица маршрутизации"
									}), hostState.routes.map((r, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "py-0.5 text-slate-700 dark:text-slate-300",
										children: r.destination === "default" ? `default via ${r.gateway} dev ${r.dev}` : `${r.destination} dev ${r.dev}`
									}, idx))] })]
								}),
								inspectorTab === "services" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "space-y-2 font-mono text-[11px]",
									children: hostState.services.map((s) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/60",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "font-semibold text-slate-900 dark:text-slate-100",
											children: [s.name, ".service"]
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "text-slate-500 font-sans",
											children: s.description
										})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "text-right",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
												className: s.status === "active" ? "text-emerald-700 dark:text-emerald-400 font-semibold" : "text-rose-600 dark:text-rose-400 font-semibold",
												children: s.status.toUpperCase()
											}), s.port && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "text-slate-500",
												children: [
													":",
													s.port,
													"/",
													s.proto
												]
											})]
										})]
									}, s.name))
								}),
								inspectorTab === "core" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-2 font-mono text-[11px] text-slate-700 dark:text-slate-300",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
											"scenarioRef: ",
											snapshot.scenarioRef.id,
											"@",
											snapshot.scenarioRef.revision
										] }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
											"adapterRef: ",
											snapshot.adapterRef.id,
											"@",
											snapshot.adapterRef.revision
										] }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
											"JSON state budget: ",
											budget.nodes,
											"/4096 · depth ",
											budget.maxDepth,
											"/12 · ",
											budget.withinCoreLimit ? "OK" : "LIMIT"
										] }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
											"credit: ",
											observation.credit,
											" · passed: ",
											String(observation.passed)
										] })
									]
								})
							]
						})]
					})]
				})]
			})
		]
	});
};
// src/labs-workbench/engines/otherLabsEngine.ts
var PACKET_LAB_SCENARIOS = [{
	id: "pkt-l3-mac-rewrite-trunk",
	title: "Маршрутизация L3 + 802.1Q Trunk: что меняется на каждом хопе",
	summary: "ПК app-01 (10.10.10.10, VLAN 10) отправляет ICMP Echo Request к серверу db-01 (10.10.20.20, VLAN 20) через L2-коммутатор SW1 и L3-шлюз R1.",
	hops: [
		{
			id: "app-01",
			label: "app-01 (NIC)",
			role: "VLAN 10 · 10.10.10.10"
		},
		{
			id: "sw1-tr",
			label: "SW1 → R1 (Trunk)",
			role: "802.1Q Tag 10 / 20"
		},
		{
			id: "r1-gw",
			label: "R1 (L3 Gateway)",
			role: "ARP + MAC Rewrite, TTL-1"
		},
		{
			id: "db-01",
			label: "db-01 (NIC)",
			role: "VLAN 20 · 10.10.20.20"
		}
	],
	frames: [
		{
			id: 1,
			timeMs: "0.000",
			observationPoint: "app-01:eth0",
			hopNode: "app-01",
			direction: "egress",
			proto: "ARP",
			ethSrc: "02:00:00:10:00:10",
			ethDst: "ff:ff:ff:ff:ff:ff",
			ethType: "0x0806 (ARP)",
			info: "Who has 10.10.10.1? Tell 10.10.10.10 (шлюз по умолчанию)",
			verdict: "forwarded",
			explanation: "Перед отправкой IP-пакета в другую подсеть хост узнаёт MAC-адрес своего шлюза 10.10.10.1."
		},
		{
			id: 2,
			timeMs: "0.420",
			observationPoint: "app-01:eth0",
			hopNode: "app-01",
			direction: "ingress",
			proto: "ARP",
			ethSrc: "02:00:00:01:00:01",
			ethDst: "02:00:00:10:00:10",
			ethType: "0x0806 (ARP)",
			info: "10.10.10.1 is at 02:00:00:01:00:01",
			verdict: "forwarded",
			explanation: "Шлюз R1 отвечает своим MAC-адресом на subinterface VLAN 10."
		},
		{
			id: 3,
			timeMs: "0.610",
			observationPoint: "app-01:eth0",
			hopNode: "app-01",
			direction: "egress",
			proto: "ICMP",
			ethSrc: "02:00:00:10:00:10",
			ethDst: "02:00:00:01:00:01",
			ethType: "0x0800 (IPv4)",
			ipSrc: "10.10.10.10",
			ipDst: "10.10.20.20",
			ttl: 64,
			info: "Echo Request seq=1 (untagged access VLAN 10)",
			verdict: "forwarded",
			explanation: "IP назначения — конечный сервер 10.10.20.20, но MAC назначения — шлюз R1 (02:00:00:01:00:01)."
		},
		{
			id: 4,
			timeMs: "0.890",
			observationPoint: "sw1:Gi0/1",
			hopNode: "sw1-tr",
			direction: "egress",
			proto: "ICMP",
			vlanTag: 10,
			ethSrc: "02:00:00:10:00:10",
			ethDst: "02:00:00:01:00:01",
			ethType: "0x8100 (802.1Q → IPv4)",
			ipSrc: "10.10.10.10",
			ipDst: "10.10.20.20",
			ttl: 64,
			info: "802.1Q VID=10 · Echo Request seq=1",
			verdict: "forwarded",
			explanation: "SW1 добавляет тег 802.1Q VLAN 10 на trunk-порту; MAC и IP адреса на L2-коммутаторе не меняются."
		},
		{
			id: 5,
			timeMs: "1.310",
			observationPoint: "r1:Gi0/0.20",
			hopNode: "r1-gw",
			direction: "egress",
			proto: "ICMP",
			vlanTag: 20,
			ethSrc: "02:00:00:01:00:02",
			ethDst: "02:00:00:20:00:20",
			ethType: "0x8100 (802.1Q → IPv4)",
			ipSrc: "10.10.10.10",
			ipDst: "10.10.20.20",
			ttl: 63,
			info: "802.1Q VID=20 · L2 MAC rewritten, TTL 64→63",
			verdict: "rewritten",
			explanation: "Маршрутизатор R1 снимает L2-заголовок VLAN 10, уменьшает TTL на 1 и собирает новый Ethernet-кадр с MAC назначения db-01 и тегом VLAN 20. IP Src/Dst неизменны!"
		},
		{
			id: 6,
			timeMs: "1.650",
			observationPoint: "db-01:eth0",
			hopNode: "db-01",
			direction: "ingress",
			proto: "ICMP",
			ethSrc: "02:00:00:01:00:02",
			ethDst: "02:00:00:20:00:20",
			ethType: "0x0800 (IPv4)",
			ipSrc: "10.10.10.10",
			ipDst: "10.10.20.20",
			ttl: 63,
			info: "Echo Request seq=1 delivered (tag stripped on access port)",
			verdict: "forwarded",
			explanation: "На access-порту SW1 снимает тег 802.1Q VLAN 20; db-01 получает обычный Ethernet-кадр с TTL=63."
		}
	],
	question: "Что изменилось в кадре #5 после прохождения маршрутизатора R1?",
	options: [
		{
			id: "mac-ttl-vlan",
			label: "Изменились Src/Dst MAC, тег VLAN (10→20) и TTL (64→63); IPv4 Src/Dst остались прежними"
		},
		{
			id: "ip-rewritten",
			label: "Изменился IP-адрес источника на адрес R1, а MAC-адреса остались от app-01"
		},
		{
			id: "only-vlan",
			label: "Поменялся только тег 802.1Q VLAN, заголовки Ethernet и TTL не трогались"
		}
	],
	correctOptionId: "mac-ttl-vlan",
	solutionNote: "Верно! На границе L3 переписывается L2-инкапсуляция (MAC, VLAN tag) и декрементируется TTL, а end-to-end IPv4-адреса (без NAT) остаются неизменными."
}, {
	id: "pkt-trunk-vlan-drop",
	title: "Диагностика сброса кадра на асимметричном Trunk (VLAN 20)",
	summary: "Трафик VLAN 10 проходит между SW1 и SW2, а кадры VLAN 20 пропадают. Используйте фильтр (например `vlan == 20` или `drop`), чтобы локализовать точку сброса.",
	hops: [
		{
			id: "pc-v20",
			label: "PC-20 (Access)",
			role: "VLAN 20 · 10.10.20.11"
		},
		{
			id: "sw1-eg",
			label: "SW1 Gi0/1 (Trunk)",
			role: "allowed: 10, 20"
		},
		{
			id: "sw2-in",
			label: "SW2 Gi0/1 (Trunk)",
			role: "allowed: 10 ONLY!"
		},
		{
			id: "srv-20",
			label: "SRV-20 (Target)",
			role: "Недостижим"
		}
	],
	frames: [
		{
			id: 1,
			timeMs: "0.000",
			observationPoint: "sw1:Gi0/1",
			hopNode: "sw1-eg",
			direction: "egress",
			proto: "ICMP",
			vlanTag: 10,
			ethSrc: "02:00:00:10:00:11",
			ethDst: "02:00:00:10:00:22",
			ethType: "0x8100 (802.1Q → IPv4)",
			ipSrc: "10.10.10.11",
			ipDst: "10.10.10.22",
			ttl: 64,
			info: "VLAN 10 control probe — OK",
			verdict: "forwarded",
			explanation: "VLAN 10 разрешена на обоих концах trunk."
		},
		{
			id: 2,
			timeMs: "0.250",
			observationPoint: "sw2:Gi0/1",
			hopNode: "sw2-in",
			direction: "ingress",
			proto: "ICMP",
			vlanTag: 10,
			ethSrc: "02:00:00:10:00:11",
			ethDst: "02:00:00:10:00:22",
			ethType: "0x8100 (802.1Q → IPv4)",
			ipSrc: "10.10.10.11",
			ipDst: "10.10.10.22",
			ttl: 64,
			info: "VLAN 10 accepted on SW2 Gi0/1",
			verdict: "forwarded",
			explanation: "SW2 принимает кадр VLAN 10 и передаёт его в локальный access-порт."
		},
		{
			id: 3,
			timeMs: "1.000",
			observationPoint: "pc-v20:eth0",
			hopNode: "pc-v20",
			direction: "egress",
			proto: "ICMP",
			ethSrc: "02:00:00:20:00:11",
			ethDst: "02:00:00:20:00:99",
			ethType: "0x0800 (IPv4)",
			ipSrc: "10.10.20.11",
			ipDst: "10.10.20.99",
			ttl: 64,
			info: "Echo Request from PC-20 (untagged)",
			verdict: "forwarded",
			explanation: "Кадр поступает на access-порт VLAN 20 коммутатора SW1."
		},
		{
			id: 4,
			timeMs: "1.120",
			observationPoint: "sw1:Gi0/1",
			hopNode: "sw1-eg",
			direction: "egress",
			proto: "ICMP",
			vlanTag: 20,
			ethSrc: "02:00:00:20:00:11",
			ethDst: "02:00:00:20:00:99",
			ethType: "0x8100 (802.1Q → IPv4)",
			ipSrc: "10.10.20.11",
			ipDst: "10.10.20.99",
			ttl: 64,
			info: "802.1Q VID=20 transmitted by SW1",
			verdict: "forwarded",
			explanation: "На SW1 Gi0/1 VLAN 20 присутствует в allowed list, кадр уходит в линию."
		},
		{
			id: 5,
			timeMs: "1.210",
			observationPoint: "sw2:Gi0/1",
			hopNode: "sw2-in",
			direction: "drop",
			proto: "ICMP",
			vlanTag: 20,
			ethSrc: "02:00:00:20:00:11",
			ethDst: "02:00:00:20:00:99",
			ethType: "0x8100 (802.1Q → IPv4)",
			ipSrc: "10.10.20.11",
			ipDst: "10.10.20.99",
			ttl: 64,
			info: "DROPPED on ingress: VID 20 not in trunk allowed vlan list",
			verdict: "dropped",
			explanation: "SW2 Gi0/1 фильтрует входящий кадр с тегом VLAN 20, потому что в `switchport trunk allowed vlan` на SW2 разрешена только VLAN 10."
		}
	],
	question: "На каком устройстве и по какой причине отбрасывается кадр VLAN 20?",
	options: [
		{
			id: "sw2-trunk-filter",
			label: "На входе SW2 Gi0/1: VLAN 20 отсутствует в trunk allowed list"
		},
		{
			id: "sw1-access",
			label: "На access-порту SW1 из-за неверной IP-маски"
		},
		{
			id: "stp-loop",
			label: "Из-за петли STP BPDU на порту PC-20"
		}
	],
	correctOptionId: "sw2-trunk-filter",
	solutionNote: "Точно! На SW1 кадр #4 вышел с тегом VID=20, а на входе SW2 Gi0/1 (#5) был отброшен входным VLAN-фильтром trunk."
}];
function filterPacketFrames(frames, rawQuery) {
	const q = rawQuery.trim().toLowerCase();
	if (!q) return [...frames];
	return frames.filter((f) => {
		if (q === "drop" || q === "dropped") return f.verdict === "dropped";
		if (q.startsWith("vlan ==") || q.startsWith("vlan=")) {
			const val = Number(q.replace(/^vlan\s*==?\s*/, "").trim());
			return f.vlanTag === val;
		}
		if (q.startsWith("proto ==") || q.startsWith("proto=")) {
			const val = q.replace(/^proto\s*==?\s*/, "").trim();
			return f.proto.toLowerCase() === val;
		}
		if (q.startsWith("ip.dst ==") || q.startsWith("ip.dst=")) {
			const val = q.replace(/^ip\.dst\s*==?\s*/, "").trim();
			return (f.ipDst ?? "").toLowerCase() === val;
		}
		if (q.startsWith("eth.dst ==") || q.startsWith("eth.dst=")) {
			const val = q.replace(/^eth\.dst\s*==?\s*/, "").trim();
			return f.ethDst.toLowerCase().includes(val);
		}
		return f.proto.toLowerCase().includes(q) || f.observationPoint.toLowerCase().includes(q) || f.info.toLowerCase().includes(q) || (f.ipSrc ?? "").includes(q) || (f.ipDst ?? "").includes(q) || f.ethSrc.includes(q) || f.ethDst.includes(q) || f.vlanTag !== void 0 && `vlan ${f.vlanTag}`.includes(q);
	});
}
function createInitialBuilderTopology() {
	return {
		revision: 1,
		nodes: [
			{
				id: "sw1",
				hostname: "SW1",
				kind: "switch",
				x: 260,
				y: 110,
				stpPriority: 4096
			},
			{
				id: "sw2",
				hostname: "SW2",
				kind: "switch",
				x: 540,
				y: 110,
				stpPriority: 32768
			},
			{
				id: "sw3",
				hostname: "SW3",
				kind: "switch",
				x: 400,
				y: 265,
				stpPriority: 32768
			},
			{
				id: "pc1",
				hostname: "PC1",
				kind: "host",
				x: 110,
				y: 110,
				ip: "10.10.10.11"
			},
			{
				id: "pc2",
				hostname: "PC2",
				kind: "host",
				x: 690,
				y: 110,
				ip: "10.10.10.12"
			}
		],
		links: [
			{
				id: "l1",
				a: "sw1",
				aPort: "FastEthernet0/24",
				b: "sw2",
				bPort: "FastEthernet0/24",
				up: true
			},
			{
				id: "l2",
				a: "sw2",
				aPort: "FastEthernet0/23",
				b: "sw3",
				bPort: "FastEthernet0/24",
				up: true
			},
			{
				id: "l3",
				a: "sw1",
				aPort: "FastEthernet0/23",
				b: "sw3",
				bPort: "FastEthernet0/23",
				up: true
			},
			{
				id: "l4",
				a: "pc1",
				aPort: "eth0",
				b: "sw1",
				bPort: "FastEthernet0/1",
				up: true
			},
			{
				id: "l5",
				a: "pc2",
				aPort: "eth0",
				b: "sw2",
				bPort: "FastEthernet0/1",
				up: true
			}
		]
	};
}
/** Converts a user-built topology directly into a runnable Cisco CLI + STP NetworkState! */
function compileBuilderToNetworkState(topo) {
	const devices = {};
	const links = [];
	for (const node of topo.nodes) if (node.kind === "switch") devices[node.id] = {
		id: node.id,
		hostname: node.hostname,
		vendor: "cisco-ios",
		privilege: 15,
		modeCtx: { mode: "privileged" },
		stp: { priority: node.stpPriority ?? 32768 },
		interfaces: {
			"FastEthernet0/1": {
				name: "FastEthernet0/1",
				adminUp: true,
				switchport: {
					mode: "access",
					accessVlan: 10
				}
			},
			"FastEthernet0/2": {
				name: "FastEthernet0/2",
				adminUp: true,
				switchport: {
					mode: "access",
					accessVlan: 10
				}
			},
			"FastEthernet0/22": {
				name: "FastEthernet0/22",
				adminUp: true,
				switchport: {
					mode: "trunk",
					trunkAllowed: [10, 20]
				}
			},
			"FastEthernet0/23": {
				name: "FastEthernet0/23",
				adminUp: true,
				switchport: {
					mode: "trunk",
					trunkAllowed: [10, 20]
				}
			},
			"FastEthernet0/24": {
				name: "FastEthernet0/24",
				adminUp: true,
				switchport: {
					mode: "trunk",
					trunkAllowed: [10, 20]
				}
			},
			Vlan10: {
				name: "Vlan10",
				adminUp: true,
				ipv4: {
					address: `10.10.10.${Object.keys(devices).length + 1}`,
					prefix: 24,
					mask: "255.255.255.0"
				}
			}
		},
		vlans: {
			1: {
				id: 1,
				name: "default",
				active: true
			},
			10: {
				id: 10,
				name: "OFFICE",
				active: true
			},
			20: {
				id: 20,
				name: "SERVERS",
				active: true
			}
		},
		routes: []
	};
	else devices[node.id] = {
		id: node.id,
		hostname: node.hostname,
		vendor: "linux-host",
		privilege: 0,
		modeCtx: { mode: "exec" },
		interfaces: { eth0: {
			name: "eth0",
			adminUp: true,
			ipv4: {
				address: node.ip ?? "10.10.10.50",
				prefix: 24,
				mask: "255.255.255.0"
			}
		} },
		vlans: {},
		routes: []
	};
	for (const link of topo.links) if (devices[link.a] && devices[link.b]) links.push({
		a: link.a,
		aIf: link.aPort,
		b: link.b,
		bIf: link.bPort,
		up: link.up
	});
	return {
		activeDeviceId: topo.nodes.find((n) => n.kind === "switch")?.id ?? topo.nodes[0]?.id ?? "sw1",
		devices,
		links
	};
}
function compileBuilderToCliScenario(topo) {
	const initialState = compileBuilderToNetworkState(topo);
	return {
		id: `builder-custom-rev-${topo.revision}`,
		title: `Пользовательская топология (rev.${topo.revision})`,
		description: "Топология собрана вами в Network Builder и скомпилирована в реальный Cisco IOS + Linux стенд. Все команды CLI, STP и ping работают на ваших связях.",
		vendor: "cisco-ios",
		concepts: [
			"network-builder",
			"stp",
			"vlan",
			"trunk",
			"custom-topology"
		],
		difficulty: 2,
		modesAllowed: [
			"learn",
			"drill",
			"task"
		],
		initialState,
		steps: [{
			id: "custom-verify",
			instruction: "Проверьте show spanning-tree, show interfaces trunk или отправьте ping между хостами вашей схемы.",
			hint: "Кликайте по узлам на схеме для переключения между Cisco CLI и Linux-хостами.",
			explanation: "Топология передана через общий контракт UnifiedTopologyGraph без потери состояния.",
			accept: []
		}],
		goals: [],
		successMessage: "Схема активна."
	};
}
function evaluateBuilderStp(topo) {
	const tree = deriveSpanningTree(compileBuilderToNetworkState(topo));
	const switches = topo.nodes.filter((n) => n.kind === "switch");
	const firstBridge = switches.length ? tree.bridges[switches[0].id] : void 0;
	const blockedLinks = topo.links.filter((l) => {
		const bA = tree.bridges[l.a]?.ports[l.aPort];
		const bB = tree.bridges[l.b]?.ports[l.bPort];
		return bA?.portState === "blocking" || bB?.portState === "blocking";
	});
	return {
		rootDevice: firstBridge?.rootDevice ?? "—",
		blockedLinkIds: new Set(blockedLinks.map((l) => l.id)),
		tree
	};
}
var DEFAULT_INVENTORY_JSON = JSON.stringify({
	site: "msk-dc1",
	requiredVlans: [10, 20],
	ports: [
		{
			device: "SW1",
			port: "FastEthernet0/1",
			role: "access",
			vlan: 10,
			enabled: true
		},
		{
			device: "SW1",
			port: "FastEthernet0/2",
			role: "access",
			vlan: 20,
			enabled: "false"
		},
		{
			device: "SW1",
			port: "FastEthernet0/24",
			role: "trunk",
			vlan: [10, 20],
			enabled: true
		},
		{
			device: "SW2",
			port: "FastEthernet0/24",
			role: "trunk",
			vlan: [10],
			enabled: true
		}
	]
}, null, 2);
function evaluateDeclarativeInventory(rawJson, strictBooleanEnabled, enforceSymmetricTrunks) {
	try {
		const parsed = JSON.parse(rawJson);
		if (!Array.isArray(parsed.ports)) return {
			generatedCli: [],
			warnings: ["Ошибка схемы: ожидается массив \"ports\"."],
			activePortsCount: 0,
			passed: false
		};
		const cli = [];
		const warnings = [];
		let activeCount = 0;
		const required = Array.isArray(parsed.requiredVlans) ? parsed.requiredVlans : [10, 20];
		for (const item of parsed.ports) {
			const isEnabled = strictBooleanEnabled ? item.enabled === true : Boolean(item.enabled);
			if (typeof item.enabled !== "boolean") warnings.push(`${item.device} ${item.port}: поле enabled имеет тип ${typeof item.enabled} (${JSON.stringify(item.enabled)}) — ${strictBooleanEnabled ? "безопасно пропущено строгой проверкой === true" : "ОШИБКА: нестрогий Boolean() ошибочно включил порт!"}`);
			if (!isEnabled) continue;
			activeCount += 1;
			cli.push(`! ${item.device}`);
			cli.push(`interface ${item.port}`);
			if (item.role === "access") {
				cli.push(" switchport mode access");
				cli.push(` switchport access vlan ${item.vlan}`);
			} else {
				const list = Array.isArray(item.vlan) ? item.vlan : [item.vlan];
				cli.push(" switchport mode trunk");
				cli.push(` switchport trunk allowed vlan ${list.join(",")}`);
				if (enforceSymmetricTrunks) {
					const missing = required.filter((v) => !list.includes(v));
					if (missing.length) warnings.push(`${item.device} ${item.port}: на trunk не хватает обязательных VLAN: ${missing.join(", ")}`);
				}
			}
			cli.push(" no shutdown");
		}
		const trunkWarnings = warnings.filter((w) => w.includes("не хватает обязательных VLAN"));
		const hasBadEnabled = parsed.ports.some((p) => typeof p.enabled !== "boolean");
		const passed = strictBooleanEnabled && enforceSymmetricTrunks && trunkWarnings.length === 0 && !hasBadEnabled;
		return {
			generatedCli: cli,
			warnings,
			activePortsCount: activeCount,
			passed
		};
	} catch (err) {
		return {
			generatedCli: [],
			warnings: [`Ошибка парсинга JSON: ${err instanceof Error ? err.message : "некорректный синтаксис"}`],
			activePortsCount: 0,
			passed: false
		};
	}
}
function createInitialCloudState() {
	return {
		workloads: [
			{
				id: "ingress-gw",
				name: "Ingress LB",
				port: 443,
				segment: "edge",
				expectedSegment: "edge"
			},
			{
				id: "api-svc",
				name: "Orders API",
				port: 8080,
				segment: "edge",
				expectedSegment: "app"
			},
			{
				id: "pg-primary",
				name: "Postgres DB",
				port: 5432,
				segment: "app",
				expectedSegment: "data"
			}
		],
		rules: [
			{
				id: "r-edge-app",
				from: "edge",
				to: "app",
				port: 8080,
				label: "Edge → App :8080 (API)",
				action: "deny"
			},
			{
				id: "r-app-data",
				from: "app",
				to: "data",
				port: 5432,
				label: "App → Data :5432 (SQL)",
				action: "allow"
			},
			{
				id: "r-edge-data",
				from: "edge",
				to: "data",
				port: 5432,
				label: "Edge → Data :5432 (прямой доступ в БД)",
				action: "allow"
			},
			{
				id: "r-data-edge",
				from: "data",
				to: "edge",
				port: 443,
				label: "Data → Edge :443 (исходящий доступ)",
				action: "deny"
			}
		]
	};
}
function evaluateCloudArchitecture(state) {
	const placementOk = state.workloads.every((w) => w.segment === w.expectedSegment);
	const findRule = (from, to, port) => state.rules.find((r) => r.from === from && r.to === to && r.port === port);
	const apiSeg = state.workloads.find((w) => w.id === "api-svc")?.segment ?? "edge";
	const dbSeg = state.workloads.find((w) => w.id === "pg-primary")?.segment ?? "app";
	const r1 = findRule("edge", apiSeg, 8080);
	const edgeToApiAllowed = apiSeg === "edge" ? true : r1?.action === "allow";
	const r2 = findRule(apiSeg, dbSeg, 5432);
	const apiToDbAllowed = apiSeg === dbSeg ? true : r2?.action === "allow";
	const r3 = findRule("edge", "data", 5432);
	const edgeToDbDirectAllowed = dbSeg === "edge" ? true : r3?.action === "allow";
	const flows = [
		{
			label: "Ingress LB (edge) → Orders API :8080",
			allowed: edgeToApiAllowed,
			expectedAllowed: true,
			reason: apiSeg !== "app" ? "Orders API должен быть изолирован в сегменте Application, а не на Edge." : edgeToApiAllowed ? "Разрешено правилом Edge → App :8080." : "Заблокировано правилом Edge → App :8080."
		},
		{
			label: "Orders API (app) → Postgres DB :5432",
			allowed: apiToDbAllowed,
			expectedAllowed: true,
			reason: dbSeg !== "data" ? "Postgres DB должна находиться в приватном сегменте Data." : apiToDbAllowed ? "Разрешено правилом App → Data :5432." : "Заблокировано правилом App → Data :5432."
		},
		{
			label: "Прямой доступ Edge → Data :5432 (должен быть ЗАПРЕЩЁН)",
			allowed: edgeToDbDirectAllowed,
			expectedAllowed: false,
			reason: edgeToDbDirectAllowed ? "Уязвимость: внешний Edge имеет прямой доступ к порту БД :5432!" : "Безопасно: прямой доступ из Edge в Data закрыт."
		}
	];
	const flowsOk = flows.every((f) => f.allowed === f.expectedAllowed);
	return {
		placementOk,
		flows,
		allPassed: placementOk && flowsOk
	};
}
// src/labs-workbench/components/ExtendedLabsWorkbenches.tsx
var PacketLabWorkbench = () => {
	const [scenarioId, setScenarioId] = (0, import_react.useState)(PACKET_LAB_SCENARIOS[0].id);
	const scenario = (0, import_react.useMemo)(() => PACKET_LAB_SCENARIOS.find((s) => s.id === scenarioId) ?? PACKET_LAB_SCENARIOS[0], [scenarioId]);
	const [query, setQuery] = (0, import_react.useState)("");
	const [selectedFrameId, setSelectedFrameId] = (0, import_react.useState)(scenario.frames[0].id);
	const [pickedAnswer, setPickedAnswer] = (0, import_react.useState)(null);
	const visibleFrames = (0, import_react.useMemo)(() => filterPacketFrames(scenario.frames, query), [scenario.frames, query]);
	const activeFrame = visibleFrames.find((f) => f.id === selectedFrameId) ?? visibleFrames[0] ?? scenario.frames[0];
	function selectScenario(id) {
		setScenarioId(id);
		const next = PACKET_LAB_SCENARIOS.find((s) => s.id === id) ?? PACKET_LAB_SCENARIOS[0];
		setSelectedFrameId(next.frames[0].id);
		setQuery("");
		setPickedAnswer(null);
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
					className: "flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "font-medium whitespace-nowrap",
						children: "Захват трафика"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
						value: scenarioId,
						onChange: (e) => selectScenario(e.target.value),
						className: "max-w-[440px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-900 dark:text-slate-100",
						children: PACKET_LAB_SCENARIOS.map((s) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
							value: s.id,
							children: s.title
						}, s.id))
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "font-mono tabular-nums",
						children: [
							"Кадров: ",
							visibleFrames.length,
							"/",
							scenario.frames.length
						]
					})
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-xs text-slate-600 dark:text-slate-300",
					children: scenario.summary
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "grid grid-cols-2 md:grid-cols-4 gap-2",
					children: scenario.hops.map((hop, idx) => {
						const isActiveHop = activeFrame?.hopNode === hop.id;
						const isDropHere = isActiveHop && activeFrame?.verdict === "dropped";
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: `p-3 rounded-md border transition-colors ${isDropHere ? "border-rose-500 bg-rose-50/70 dark:bg-rose-950/40" : isActiveHop ? "border-sky-600 dark:border-sky-400 bg-sky-50/60 dark:bg-sky-950/40" : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40"}`,
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-[11px] font-mono text-slate-500 dark:text-slate-400",
									children: [
										"Hop 0",
										idx + 1,
										" ",
										isActiveHop ? isDropHere ? "· DROP" : "· ACTIVE" : ""
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5",
									children: hop.label
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5",
									children: hop.role
								})
							]
						}, hop.id);
					})
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex-1 min-w-[240px] flex items-center gap-2 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Funnel, { className: "w-3.5 h-3.5 text-slate-400 shrink-0" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "text",
							value: query,
							onChange: (e) => setQuery(e.target.value),
							placeholder: "Фильтр захвата: vlan == 10, vlan == 20, proto == arp, ip.dst == 10.10.20.20, drop...",
							className: "w-full bg-transparent text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
						}),
						query && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => setQuery(""),
							className: "text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100",
							children: "Сброс"
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "flex items-center gap-1.5 flex-wrap",
					children: [
						"vlan == 10",
						"vlan == 20",
						"proto == arp",
						"drop"
					].map((preset) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => setQuery(preset),
						className: "px-2.5 py-1.5 text-[11px] font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700",
						children: preset
					}, preset))
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 xl:grid-cols-12 gap-4 items-start",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "xl:col-span-7 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-left border-collapse font-mono text-[11.5px]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
							className: "border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50/80 dark:bg-slate-950/60",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-2 px-3",
									children: "#"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-2 px-2",
									children: "Точка"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-2 px-2",
									children: "Прот."
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-2 px-2",
									children: "VLAN"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-2 px-2",
									children: "Состояние"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-2 px-3",
									children: "Описание"
								})
							]
						}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tbody", { children: [visibleFrames.map((f) => {
							const isSelected = activeFrame?.id === f.id;
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
								onClick: () => setSelectedFrameId(f.id),
								className: `cursor-pointer border-b border-slate-100 dark:border-slate-800/70 transition-colors ${isSelected ? "bg-sky-50 dark:bg-sky-950/50 text-slate-950 dark:text-white" : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40"}`,
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "py-2 px-3 tabular-nums",
										children: f.id
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "py-2 px-2 whitespace-nowrap",
										children: f.observationPoint
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "py-2 px-2 font-semibold",
										children: f.proto
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "py-2 px-2 tabular-nums",
										children: f.vlanTag ?? "untagged"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "py-2 px-2",
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: f.verdict === "dropped" ? "text-rose-600 dark:text-rose-400 font-semibold" : f.verdict === "rewritten" ? "text-amber-700 dark:text-amber-400 font-semibold" : "text-emerald-700 dark:text-emerald-400",
											children: f.verdict === "dropped" ? "DROP" : f.verdict === "rewritten" ? "L3 REWRITE" : "FWD"
										})
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "py-2 px-3 font-sans text-xs",
										children: f.info
									})
								]
							}, f.id);
						}), !visibleFrames.length && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
							colSpan: 6,
							className: "py-6 text-center font-sans text-slate-500",
							children: [
								"По фильтру «",
								query,
								"» кадры не найдены."
							]
						}) })] })]
					})
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "xl:col-span-5 space-y-4",
					children: [activeFrame && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "font-semibold text-slate-900 dark:text-slate-100",
									children: [
										"Декодер кадра #",
										activeFrame.id,
										" · ",
										activeFrame.observationPoint
									]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "font-mono text-slate-500 tabular-nums",
									children: [activeFrame.timeMs, " ms"]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-2 font-mono text-[11.5px]",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "p-2.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "text-slate-500 mb-1",
											children: ["L2 · Ethernet II ", activeFrame.vlanTag ? "+ IEEE 802.1Q" : ""]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["Src MAC: ", activeFrame.ethSrc] }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["Dst MAC: ", activeFrame.ethDst] }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["EtherType: ", activeFrame.ethType] }),
										activeFrame.vlanTag !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "text-sky-700 dark:text-sky-400 font-semibold",
											children: ["802.1Q Tag: VID ", activeFrame.vlanTag]
										})
									]
								}), activeFrame.ipSrc && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "p-2.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "text-slate-500 mb-1",
											children: "L3 · IPv4 Header"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["Src IP: ", activeFrame.ipSrc] }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["Dst IP: ", activeFrame.ipDst] }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["TTL: ", activeFrame.ttl] })
									]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-slate-600 dark:text-slate-300 leading-relaxed",
								children: activeFrame.explanation
							})
						]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "font-semibold text-slate-900 dark:text-slate-100",
								children: scenario.question
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "space-y-1.5",
								children: scenario.options.map((opt) => {
									const selected = pickedAnswer === opt.id;
									const isCorrect = opt.id === scenario.correctOptionId;
									return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: () => setPickedAnswer(opt.id),
										className: `w-full text-left px-3 py-2 rounded-md border transition-colors ${selected ? isCorrect ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200" : "border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200" : "border-slate-200 dark:border-slate-800 hover:border-slate-400 text-slate-700 dark:text-slate-300"}`,
										children: opt.label
									}, opt.id);
								})
							}),
							pickedAnswer && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs pt-1 text-slate-600 dark:text-slate-300",
								children: pickedAnswer === scenario.correctOptionId ? scenario.solutionNote : "Проверьте заголовки кадра в декодере выше и попробуйте снова."
							})
						]
					})]
				})]
			})
		]
	});
};
var NetworkBuilderWorkbench = ({ onOpenInCli }) => {
	const [topo, setTopo] = (0, import_react.useState)(() => createInitialBuilderTopology());
	const [connectFrom, setConnectFrom] = (0, import_react.useState)(null);
	const [notice, setNotice] = (0, import_react.useState)("Кликните «Соединить узлы» и выберите два устройства, или измените STP Priority и откройте схему в реальном Network CLI.");
	const stpEval = (0, import_react.useMemo)(() => evaluateBuilderStp(topo), [topo]);
	function addNode(kind) {
		const count = topo.nodes.filter((n) => n.kind === kind).length + 1;
		const id = kind === "switch" ? `sw${count}` : `pc${count}`;
		if (topo.nodes.some((n) => n.id === id)) return;
		const x = kind === "switch" ? 180 + count * 130 % 460 : 120 + count * 150 % 560;
		const y = kind === "switch" ? 245 : 310;
		setTopo((prev) => ({
			...prev,
			revision: prev.revision + 1,
			nodes: [...prev.nodes, {
				id,
				hostname: id.toUpperCase(),
				kind,
				x,
				y,
				stpPriority: kind === "switch" ? 32768 : void 0,
				ip: kind === "host" ? `10.10.10.${10 + count}` : void 0
			}]
		}));
		setNotice(`Добавлен узел ${id.toUpperCase()} (топология rev.${topo.revision + 1}).`);
	}
	function handleNodeClick(id) {
		if (!connectFrom) {
			setConnectFrom(id);
			setNotice(`Выбран первый конец связи: ${id.toUpperCase()}. Кликните по второму узлу для подключения кабеля.`);
			return;
		}
		if (connectFrom === id) {
			setConnectFrom(null);
			return;
		}
		if (topo.links.some((l) => l.a === connectFrom && l.b === id || l.a === id && l.b === connectFrom)) {
			setNotice(`Связь между ${connectFrom.toUpperCase()} и ${id.toUpperCase()} уже существует.`);
			setConnectFrom(null);
			return;
		}
		const nodeA = topo.nodes.find((n) => n.id === connectFrom);
		const nodeB = topo.nodes.find((n) => n.id === id);
		if (!nodeA || !nodeB) return;
		const freePort = (nodeId, kind) => {
			if (kind === "host") return "eth0";
			const used = new Set(topo.links.flatMap((l) => l.a === nodeId ? [l.aPort] : l.b === nodeId ? [l.bPort] : []));
			return [
				"FastEthernet0/24",
				"FastEthernet0/23",
				"FastEthernet0/22",
				"FastEthernet0/1",
				"FastEthernet0/2"
			].find((p) => !used.has(p)) ?? "FastEthernet0/2";
		};
		setTopo((prev) => ({
			...prev,
			revision: prev.revision + 1,
			links: [...prev.links, {
				id: `l-${Date.now().toString(36)}`,
				a: connectFrom,
				aPort: freePort(connectFrom, nodeA.kind),
				b: id,
				bPort: freePort(id, nodeB.kind),
				up: true
			}]
		}));
		setNotice(`Создан линк ${nodeA.hostname} ↔ ${nodeB.hostname}. STP пересчитан автоматически.`);
		setConnectFrom(null);
	}
	function toggleLinkUp(linkId) {
		setTopo((prev) => ({
			...prev,
			revision: prev.revision + 1,
			links: prev.links.map((l) => l.id === linkId ? {
				...l,
				up: !l.up
			} : l)
		}));
	}
	function removeLink(linkId) {
		setTopo((prev) => ({
			...prev,
			revision: prev.revision + 1,
			links: prev.links.filter((l) => l.id !== linkId)
		}));
	}
	function makeRootSwitch(nodeId) {
		setTopo((prev) => ({
			...prev,
			revision: prev.revision + 1,
			nodes: prev.nodes.map((n) => n.kind === "switch" ? {
				...n,
				stpPriority: n.id === nodeId ? 4096 : 32768
			} : n)
		}));
		setNotice(`${nodeId.toUpperCase()} назначен STP priority 4096 → пересчитан Root Bridge.`);
	}
	const nodeMap = new Map(topo.nodes.map((n) => [n.id, n]));
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center gap-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => addNode("switch"),
						className: "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "w-3.5 h-3.5" }), "Добавить Cisco Switch"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => addNode("host"),
						className: "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "w-3.5 h-3.5" }), "Добавить Linux Host"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => {
							setTopo(createInitialBuilderTopology());
							setConnectFrom(null);
						},
						className: "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RotateCcw, { className: "w-3.5 h-3.5" }), "Сброс"]
					})
				]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
				type: "button",
				onClick: () => onOpenInCli(compileBuilderToCliScenario(topo)),
				className: "inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-sky-600 text-white hover:bg-sky-500 whitespace-nowrap",
				children: ["Открыть схему в Network CLI", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { className: "w-3.5 h-3.5" })]
			})]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "grid grid-cols-1 xl:grid-cols-12 gap-4 items-start",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "xl:col-span-8 space-y-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: notice }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "font-mono text-slate-500",
						children: [
							"rev.",
							topo.revision,
							" · CST Root: ",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
								className: "text-slate-900 dark:text-slate-100",
								children: stpEval.rootDevice.toUpperCase()
							})
						]
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "h-[360px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#08101d] overflow-hidden",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("svg", {
						viewBox: "0 0 800 360",
						className: "w-full h-full block",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("defs", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pattern", {
								id: "builder-grid",
								width: "24",
								height: "24",
								patternUnits: "userSpaceOnUse",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", {
									cx: "1",
									cy: "1",
									r: "1",
									className: "fill-slate-300/70 dark:fill-slate-700/50"
								})
							}) }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("rect", {
								width: "800",
								height: "360",
								fill: "url(#builder-grid)"
							}),
							topo.links.map((l) => {
								const a = nodeMap.get(l.a);
								const b = nodeMap.get(l.b);
								if (!a || !b) return null;
								const isBlocked = stpEval.blockedLinkIds.has(l.id);
								const mx = (a.x + b.x) / 2;
								const my = (a.y + b.y) / 2;
								return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("g", {
									onClick: () => toggleLinkUp(l.id),
									className: "cursor-pointer",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("line", {
											x1: a.x,
											y1: a.y,
											x2: b.x,
											y2: b.y,
											stroke: "transparent",
											strokeWidth: 16
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("line", {
											x1: a.x,
											y1: a.y,
											x2: b.x,
											y2: b.y,
											strokeWidth: 2.4,
											strokeDasharray: !l.up || isBlocked ? "6 4" : void 0,
											className: !l.up ? "stroke-rose-500" : isBlocked ? "stroke-amber-500" : "stroke-emerald-600 dark:stroke-emerald-400"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("g", {
											transform: `translate(${mx}, ${my})`,
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("rect", {
												x: -34,
												y: -9,
												width: 68,
												height: 18,
												rx: 4,
												className: "fill-white dark:fill-slate-900 stroke-slate-300 dark:stroke-slate-700"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("text", {
												y: 3,
												textAnchor: "middle",
												className: "text-[9px] font-mono fill-slate-700 dark:fill-slate-200",
												children: !l.up ? "DOWN" : isBlocked ? "STP BLK" : "FWD"
											})]
										})
									]
								}, l.id);
							}),
							topo.nodes.map((n) => {
								const isPicked = connectFrom === n.id;
								const isRoot = stpEval.rootDevice === n.id;
								return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("g", {
									transform: `translate(${n.x - 54}, ${n.y - 24})`,
									className: "cursor-pointer",
									onClick: () => handleNodeClick(n.id),
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("rect", {
											width: 108,
											height: 48,
											rx: n.kind === "host" ? 8 : 5,
											className: isPicked ? "fill-sky-50 dark:fill-sky-950 stroke-sky-600 dark:stroke-sky-400" : "fill-white dark:fill-slate-900 stroke-slate-300 dark:stroke-slate-700 hover:stroke-sky-500",
											strokeWidth: isPicked ? 2.4 : 1.3
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("text", {
											x: 10,
											y: 16,
											className: "text-[9px] font-mono fill-slate-500 dark:fill-slate-400",
											children: n.kind === "host" ? "LINUX HOST" : `CISCO${isRoot ? " · ROOT" : ""}`
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("text", {
											x: 10,
											y: 34,
											className: "text-[12.5px] font-semibold fill-slate-900 dark:fill-slate-100",
											children: n.hostname
										})
									]
								}, n.id);
							})
						]
					})
				})]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "xl:col-span-4 space-y-3 text-xs",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(GitBranch, { className: "w-3.5 h-3.5 text-sky-600" }), "Выбор CST Root Bridge"]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "flex flex-wrap gap-1.5",
						children: topo.nodes.filter((n) => n.kind === "switch").map((sw) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => makeRootSwitch(sw.id),
							className: `px-2.5 py-1 rounded border font-mono text-[11px] ${stpEval.rootDevice === sw.id ? "border-sky-600 bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 font-semibold" : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"}`,
							children: [
								sw.hostname,
								" (prio ",
								sw.stpPriority,
								")"
							]
						}, sw.id))
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 max-h-[250px] overflow-y-auto",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "font-semibold text-slate-900 dark:text-slate-100",
						children: [
							"Связи (",
							topo.links.length,
							")"
						]
					}), topo.links.map((l) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800/70 last:border-0 font-mono text-[11px]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "truncate text-slate-700 dark:text-slate-300",
							children: [
								l.a.toUpperCase(),
								" ↔ ",
								l.b.toUpperCase(),
								" (",
								!l.up ? "DOWN" : stpEval.blockedLinkIds.has(l.id) ? "BLK" : "FWD",
								")"
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-1 shrink-0",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => toggleLinkUp(l.id),
								title: "Включить/разорвать линк",
								className: "p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Unplug, { className: "w-3.5 h-3.5" })
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => removeLink(l.id),
								title: "Удалить связь",
								className: "p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950 text-rose-600",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, { className: "w-3.5 h-3.5" })
							})]
						})]
					}, l.id))]
				})]
			})]
		})]
	});
};
var CodeLabWorkbench = () => {
	const [jsonText, setJsonText] = (0, import_react.useState)(DEFAULT_INVENTORY_JSON);
	const [strictBoolean, setStrictBoolean] = (0, import_react.useState)(true);
	const [checkSymmetry, setCheckSymmetry] = (0, import_react.useState)(true);
	const audit = (0, import_react.useMemo)(() => evaluateDeclarativeInventory(jsonText, strictBoolean, checkSymmetry), [
		jsonText,
		strictBoolean,
		checkSymmetry
	]);
	function applyCleanFix() {
		setJsonText(JSON.stringify({
			site: "msk-dc1",
			requiredVlans: [10, 20],
			ports: [
				{
					device: "SW1",
					port: "FastEthernet0/1",
					role: "access",
					vlan: 10,
					enabled: true
				},
				{
					device: "SW1",
					port: "FastEthernet0/2",
					role: "access",
					vlan: 20,
					enabled: false
				},
				{
					device: "SW1",
					port: "FastEthernet0/24",
					role: "trunk",
					vlan: [10, 20],
					enabled: true
				},
				{
					device: "SW2",
					port: "FastEthernet0/24",
					role: "trunk",
					vlan: [10, 20],
					enabled: true
				}
			]
		}, null, 2));
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-0.5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CodeXml, { className: "w-4 h-4 text-sky-600 dark:text-sky-400" }), "Декларативная инвентаризация и генерация Cisco IOS (без исполнения кода на хосте)"]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "text-xs text-slate-500 dark:text-slate-400",
					children: [
						"Исправьте строковый тип ",
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
							className: "font-mono",
							children: "\"false\""
						}),
						" и недостающую VLAN 20 на ",
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
							className: "font-mono",
							children: "SW2 Fa0/24"
						}),
						" в JSON-инвентаре, чтобы dry-run прошёл аудит."
					]
				})]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: () => setJsonText(DEFAULT_INVENTORY_JSON),
					className: "px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800",
					children: "Исходный JSON"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: applyCleanFix,
					className: "px-3 py-1.5 text-xs font-medium rounded-md border border-sky-600 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50",
					children: "Применить эталонное исправление"
				})]
			})]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "grid grid-cols-1 xl:grid-cols-12 gap-4 items-start",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "xl:col-span-6 space-y-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-center justify-between gap-2 text-xs",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "font-medium text-slate-700 dark:text-slate-300",
						children: "inventory.json (Source of Truth)"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
							className: "inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									type: "checkbox",
									checked: strictBoolean,
									onChange: (e) => setStrictBoolean(e.target.checked)
								}),
								"Строгий ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "enabled === true"
								})
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
							className: "inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: checkSymmetry,
								onChange: (e) => setCheckSymmetry(e.target.checked)
							}), "Аудит VLAN на trunk"]
						})]
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
					value: jsonText,
					onChange: (e) => setJsonText(e.target.value),
					rows: 15,
					spellCheck: false,
					"aria-label": "Редактор JSON инвентаря сети",
					className: "w-full p-3.5 rounded-lg bg-[#0b1220] text-slate-100 font-mono text-xs leading-relaxed border border-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
				})]
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "xl:col-span-6 space-y-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-xs",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "font-semibold text-slate-900 dark:text-slate-100",
							children: "Результат статического аудита (zero-eval)"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: `font-mono font-semibold ${audit.passed ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`,
							children: audit.passed ? "PASS · ГОТОВО К ВЫКАТКЕ" : `ПРЕДУПРЕЖДЕНИЙ: ${audit.warnings.length}`
						})]
					}), audit.warnings.length ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
						className: "space-y-1 text-amber-800 dark:text-amber-300",
						children: audit.warnings.map((w, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: ["• ", w] }, i))
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "w-4 h-4" }), "Ошибок типов и рассинхронизации trunk VLAN не обнаружено."]
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-lg bg-[#0b1220] border border-slate-700 overflow-hidden",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "px-3.5 py-2 bg-[#10192b] border-b border-slate-800 text-xs font-mono text-slate-300 flex justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Dry-run сгенерированного Cisco IOS CLI" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "text-slate-400",
							children: ["Активных портов: ", audit.activePortsCount]
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", {
						className: "p-3.5 font-mono text-xs text-slate-200 leading-relaxed max-h-[260px] overflow-y-auto",
						children: audit.generatedCli.join("\n") || "! Нет сгенерированной конфигурации"
					})]
				})]
			})]
		})]
	});
};
var SEGMENTS = [
	{
		id: "edge",
		title: "Ingress Edge",
		cidr: "10.40.0.0/24",
		role: "Публичный вход / LB"
	},
	{
		id: "app",
		title: "Application Tier",
		cidr: "10.40.10.0/24",
		role: "Прикладные сервисы"
	},
	{
		id: "data",
		title: "Private Data",
		cidr: "10.40.20.0/24",
		role: "БД и диагностика (без прямого входа с Edge)"
	}
];
var CloudLabWorkbench = () => {
	const [cloud, setCloud] = (0, import_react.useState)(() => createInitialCloudState());
	const evaluation = (0, import_react.useMemo)(() => evaluateCloudArchitecture(cloud), [cloud]);
	function moveWorkload(workloadId, segment) {
		setCloud((prev) => ({
			...prev,
			workloads: prev.workloads.map((w) => w.id === workloadId ? {
				...w,
				segment
			} : w)
		}));
	}
	function toggleRule(ruleId) {
		setCloud((prev) => ({
			...prev,
			rules: prev.rules.map((r) => r.id === ruleId ? {
				...r,
				action: r.action === "allow" ? "deny" : "allow"
			} : r)
		}));
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-0.5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Cloud, { className: "w-4 h-4 text-sky-600 dark:text-sky-400" }), "Сегментация VPC и направленные правила Security Groups"]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-slate-500 dark:text-slate-400",
						children: "Разместите Orders API в Application Tier, Postgres DB в Private Data, разрешите цепочку Edge→App→Data и закройте прямой доступ Edge→Data."
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: () => setCloud(createInitialCloudState()),
					className: "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RotateCcw, { className: "w-3.5 h-3.5" }), "Сброс"]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "grid grid-cols-1 md:grid-cols-3 gap-4",
				children: SEGMENTS.map((seg) => {
					const placed = cloud.workloads.filter((w) => w.segment === seg.id);
					return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-mono text-slate-500",
								children: seg.cidr
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-sm font-semibold text-slate-900 dark:text-slate-100",
								children: seg.title
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs text-slate-500 dark:text-slate-400",
								children: seg.role
							})
						] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800",
							children: placed.length ? placed.map((w) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "p-2.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-semibold text-slate-900 dark:text-slate-100",
									children: w.name
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "font-mono text-[11px] text-slate-500",
									children: ["TCP :", w.port]
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
									value: w.segment,
									"aria-label": `Сегмент для ${w.name}`,
									onChange: (e) => moveWorkload(w.id, e.target.value),
									className: "rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "edge",
											children: "Edge"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "app",
											children: "App"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "data",
											children: "Data"
										})
									]
								})]
							}, w.id)) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs text-slate-400 py-3",
								children: "Нет размещённых сервисов"
							})
						})]
					}, seg.id);
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 xl:grid-cols-12 gap-4 items-start",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "xl:col-span-6 p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "font-semibold text-slate-900 dark:text-slate-100",
						children: "Направленные правила Security Groups"
					}), cloud.rules.map((r) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800/70 last:border-0",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "font-medium text-slate-800 dark:text-slate-200",
							children: r.label
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "font-mono text-[11px] text-slate-500",
							children: [
								r.from,
								" → ",
								r.to,
								" · tcp/",
								r.port
							]
						})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => toggleRule(r.id),
							className: `px-3 py-1 rounded font-mono text-[11px] font-semibold border transition-colors ${r.action === "allow" ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300" : "border-rose-500 bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300"}`,
							children: r.action.toUpperCase()
						})]
					}, r.id))]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "xl:col-span-6 p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "font-semibold text-slate-900 dark:text-slate-100",
							children: "Проверка сетевых потоков"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: `font-mono font-semibold ${evaluation.allPassed ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`,
							children: evaluation.allPassed ? "АРХИТЕКТУРА КОРРЕКТНА" : "ТРЕБУЕТСЯ НАСТРОЙКА"
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "space-y-2",
						children: evaluation.flows.map((flow, i) => {
							const ok = flow.allowed === flow.expectedAllowed;
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center justify-between gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-medium text-slate-900 dark:text-slate-100",
										children: flow.label
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: `inline-flex items-center gap-1 font-mono font-semibold ${ok ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`,
										children: [ok ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { className: "w-3.5 h-3.5" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldAlert, { className: "w-3.5 h-3.5" }), flow.allowed ? "ALLOW" : "DENY"]
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-slate-500 dark:text-slate-400",
									children: flow.reason
								})]
							}, i);
						})
					})]
				})]
			})
		]
	});
};
// src/labs-workbench/components/ArchitectureBlueprintView.tsx
var REUSE_MAP = [
	{
		source: "my-gemini-mirror-site/src/cli-lab/engine/*",
		loc: "1 317 LOC",
		verdict: "Перенести без переписывания (обернуть в адаптер)",
		reason: "Зрелое детерминированное ядро: 39 команд Cisco IOS, сокращения, Tab, ?, CST STP, VLAN/Trunk forwarding, SVI и Host reachability, running/startup-config, GoalEvaluator (16 предикатов)."
	},
	{
		source: "my-gemini-mirror-site/src/cli-lab/vendors/cisco-ios/*",
		loc: "1 252 LOC",
		verdict: "Перенести без изменений",
		reason: "Полная грамматика Cisco IOS в 11 модулях; в 10× богаче игрушечной грамматики terminal-grammar.ts (117 LOC) из PR #19."
	},
	{
		source: "my-gemini-mirror-site/src/cli-lab/scenarios/*.ts (11 шт.)",
		loc: "1 019 LOC",
		verdict: "Перенести с сохранением исходных ID",
		reason: "Готовая линейка от cisco-ios-modes до cisco-four-switch-host-ring (4 коммутатора + 8 ПК + STP). Все ID сохраняются 1-в-1."
	},
	{
		source: "my-gemini-mirror-site/src/cli-lab/CliLabShell.tsx + 3 топологии",
		loc: "4 313 LOC",
		verdict: "Заменить единым Workbench + TopologyCanvas",
		reason: "Монолитная оболочка и 3 дублирующихся графа (TopologyPanel / ExperimentalTopology / V2) несовместимы с Lab Core, Linux-хостами и редакционной системой Academy."
	},
	{
		source: "netops-academy (PR #19) src/laboratories/core/*",
		loc: "731 LOC",
		verdict: "Сохранить как конверт жизненного цикла + расширить в v2",
		reason: "Сильные контракты версионирования (ContractRef), capabilities, PracticeReceipt (credit: none), неразрушающий журнал. Не превращать в универсальный симулятор!"
	},
	{
		source: "netops-academy (PR #19) network-cli/terminal* и linux-lab/filesystem.ts",
		loc: "409 LOC",
		verdict: "Заменить на адаптер legacy Cisco + POSIX VFS/Net Linux Engine",
		reason: "Ограничены 2-свичовым trunk и 3 жёстко зашитыми файлами; сценарий linux-lab-report-console сохраняется по точному ID поверх нового VFS-движка."
	}
];
var ArchitectureBlueprintView = () => {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-8 max-w-5xl",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-2 pb-5 border-b border-slate-200 dark:border-slate-800",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "text-xs font-mono text-slate-500 dark:text-slate-400",
						children: "Сверка репозиториев · my-gemini-mirror-site@6fb4b3b1 · netops-academy PR #19@a93a04c0 · develop@2e9ed0d6"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100",
						children: "Архитектура инженерной среды лабораторий NetOps Academy"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl",
						children: [
							"Главный принцип: ",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
								className: "text-slate-900 dark:text-slate-100",
								children: "Lab Core остаётся тонким контрактом жизненного цикла"
							}),
							" (версии, capabilities, валидация снимков, квитанции, границы безопасности), а моделирование технологий выполняют независимые специализированные движки, объединённые общей топологической шиной ",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
								className: "font-mono",
								children: "UnifiedTopologyGraph"
							}),
							"."
						]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 md:grid-cols-3 gap-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Layers, { className: "w-4 h-4 text-sky-600 dark:text-sky-400" }), "1. Разделение State и UI-буфера"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "text-xs text-slate-600 dark:text-slate-300 leading-relaxed",
							children: [
								"В PR #19 ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "isJsonState()"
								}),
								" ограничивает снимок 4096 узлами и глубиной 12. Поэтому в ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "LabSnapshot.state"
								}),
								" хранится только компактное каноническое состояние конфигов/VFS/линков (~250–600 узлов даже для кольца из 4 SW + 8 ПК), а история терминала, scrollback и кадры анимации пакетов живут в эфемерном UI-слое."
							]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(GitMerge, { className: "w-4 h-4 text-emerald-600 dark:text-emerald-400" }), "2. Единая топология 6 лабораторий"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "text-xs text-slate-600 dark:text-slate-300 leading-relaxed",
							children: [
								"Один и тот же граф узлов (",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "cisco-ios"
								}),
								", ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "linux-host"
								}),
								", ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "segment"
								}),
								") позволяет кликнуть по ПК на схеме Cisco и открыть Linux-терминал, собрать кольцо в Network Builder и запустить его в Network CLI, а затем инспектировать кадры в Packet Lab."
							]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Shield, { className: "w-4 h-4 text-slate-700 dark:text-slate-300" }), "3. Границы безопасности и R1-совместимость"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "text-xs text-slate-600 dark:text-slate-300 leading-relaxed",
							children: [
								"Ноль host shell, ноль ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "eval"
								}),
								", ноль сетевых запросов к облакам. Квитанции пишутся строго в ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "netops-academy-workbench20-receipts-v1:"
								}),
								" с ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "credit: none"
								}),
								" и не касаются ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "ModuleProgress"
								}),
								" и R1-восстановления."
							]
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
					className: "text-base font-semibold text-slate-900 dark:text-slate-100",
					children: "Карта переиспользования конкретных файлов"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-left border-collapse text-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
							className: "border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 text-slate-500",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-2.5 px-4",
									children: "Модуль / Файлы"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-2.5 px-3",
									children: "Объём"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-2.5 px-3",
									children: "Решение"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-2.5 px-4",
									children: "Инженерное обоснование"
								})
							]
						}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: REUSE_MAP.map((row) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
							className: "border-b border-slate-100 dark:border-slate-800/70 align-top",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "py-3 px-4 font-mono text-[11px] text-slate-900 dark:text-slate-100",
									children: row.source
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "py-3 px-3 font-mono tabular-nums text-slate-500 whitespace-nowrap",
									children: row.loc
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "py-3 px-3 font-medium text-sky-800 dark:text-sky-300",
									children: row.verdict
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "py-3 px-4 text-slate-600 dark:text-slate-300 leading-relaxed",
									children: row.reason
								})
							]
						}, row.source)) })]
					})
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 md:grid-cols-2 gap-5 text-xs",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "p-5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "font-semibold text-sm text-slate-900 dark:text-slate-100",
						children: "Версионирование и миграция без потерь"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
						className: "space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
								"• Сохраняем ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "LabSnapshot.schema = 1"
								}),
								" для совместимости с тестами PR #19; расширенный адаптер получает ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "adapterRef.revision = 2"
								}),
								"."
							] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
								"• Все 11 legacy-сценариев переносятся под исходными ID (",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "cisco-four-switch-host-ring"
								}),
								" и др.), а сценарий PR #19 ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "linux-lab-report-console"
								}),
								" сохраняет ID и цели поверх нового VFS-движка."
							] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
								"• Поэтапная интеграция с Федотом: (1) PR с переносом ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "cli-lab/engine"
								}),
								" + адаптера в ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "engines/network-cli"
								}),
								"; (2) PR с POSIX Linux Engine; (3) PR с единым Workbench UI и Network Builder handoff."
							] })
						]
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "p-5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "font-semibold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleAlert, { className: "w-4 h-4 text-amber-600" }), "Честные ограничения текущего прототипа"]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
						className: "space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "• L2/L3 связность в Cisco-движке — конфигурационно-форвардинговая модель CST STP + VLAN + SVI (реальные ICMP/ARP-пакеты, динамический OSPF/BGP и MAC learning пока не эмулируются)." }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "• Linux Lab — детерминированный клиентский POSIX-симулятор без реального ядра/контейнера и без запуска произвольных бинарников." }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "• Code Lab выполняет статический разбор JSON и шаблонизацию без выполнения пользовательского JS/Python." }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
								"• Квитанции имеют статус ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "credit: none"
								}),
								" и хранятся локально в браузере (F5 не восстанавливает незавершённый CLI-сеанс)."
							] })
						]
					})]
				})]
			})
		]
	});
};
// src/labs-workbench/LabsStudioApp.tsx
var LAB_ITEMS = [
	{
		id: "network-cli",
		label: "Network CLI",
		shortMeta: "11 сценариев + полигон · 39 команд Cisco IOS"
	},
	{
		id: "linux-lab",
		label: "Linux Lab",
		shortMeta: "4 сценария · POSIX VFS + ip/route/ss/systemd"
	},
	{
		id: "packet-lab",
		label: "Packet Lab",
		shortMeta: "Многохоповый захват · фильтр + декодер L2/802.1Q/L3"
	},
	{
		id: "network-builder",
		label: "Network Builder",
		shortMeta: "Редактор схемы · live STP · экспорт в CLI"
	},
	{
		id: "code-lab",
		label: "Code Lab",
		shortMeta: "Декларативный аудит JSON · генератор IOS (zero-eval)"
	},
	{
		id: "cloud-lab",
		label: "Cloud Lab",
		shortMeta: "Сегменты VPC · Security Groups · проверка потоков"
	},
	{
		id: "architecture",
		label: "Архитектура",
		shortMeta: "Карта переиспользования · Lab Core v1→v2 · миграция"
	}
];
var LabsStudioApp = () => {
	const [activeTab, setActiveTab] = (0, import_react.useState)("network-cli");
	const [isDark, setIsDark] = (0, import_react.useState)(() => typeof document !== "undefined" ? document.documentElement.classList.contains("dark") : false);
	const [fullscreen, setFullscreen] = (0, import_react.useState)(false);
	const [customBuilderScenario, setCustomBuilderScenario] = (0, import_react.useState)(null);
	const [receiptCount, setReceiptCount] = (0, import_react.useState)(() => listPracticeReceipts().length);
	(0, import_react.useEffect)(() => {
		document.documentElement.classList.toggle("dark", isDark);
		try {
			window.localStorage.setItem("netops_academy_workbench20_theme", isDark ? "dark" : "light");
		} catch {}
	}, [isDark]);
	function handleOpenBuilderInCli(scenario) {
		setCustomBuilderScenario(scenario);
		setActiveTab("network-cli");
	}
	const currentMeta = LAB_ITEMS.find((i) => i.id === activeTab) ?? LAB_ITEMS[0];
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-screen flex flex-col bg-[#f8fafc] dark:bg-[#07111f] text-slate-900 dark:text-slate-100",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
				className: "w-full border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#091524]/95",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: `${fullscreen ? "max-w-full px-4 sm:px-6" : "max-w-[1440px] mx-auto px-4 sm:px-8"} h-14 flex items-center justify-between gap-8`,
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
							href: "#network-cli",
							onClick: (e) => {
								e.preventDefault();
								setActiveTab("network-cli");
							},
							className: "text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0",
							style: { fontFamily: "'Fraunces', Georgia, serif" },
							children: "NetOps Academy"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("nav", {
							className: "hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300",
							children: [
								["network-cli", "Network CLI"],
								["linux-lab", "Linux Lab"],
								["packet-lab", "Packet Lab"],
								["network-builder", "Builder"],
								["architecture", "Архитектура"]
							].map(([id, label]) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
								href: `#${id}`,
								onClick: (e) => {
									e.preventDefault();
									setActiveTab(id);
								},
								className: `whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${activeTab === id ? "border-sky-600 dark:border-sky-400 text-slate-950 dark:text-white" : "border-transparent hover:text-slate-950 dark:hover:text-white"}`,
								children: label
							}, id))
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "flex items-center shrink-0",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								onClick: () => setFullscreen((f) => !f),
								className: "inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-slate-900 dark:bg-sky-600 text-white hover:bg-slate-800 dark:hover:bg-sky-500 whitespace-nowrap shrink-0 transition-colors",
								children: [fullscreen ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Minimize2, { className: "w-3.5 h-3.5" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Maximize2, { className: "w-3.5 h-3.5" }), fullscreen ? "Обычный вид" : "Полный экран"]
							})
						})
					]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
				className: `flex-1 w-full ${fullscreen ? "max-w-full px-4 sm:px-6 py-4" : "max-w-[1440px] mx-auto px-4 sm:px-8 py-6"} space-y-5`,
				children: [
					!fullscreen && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Инженерная среда лабораторий" }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											"aria-hidden": "true",
											children: "·"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "6 тренажёров на общей топологической шине" }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											"aria-hidden": "true",
											children: "·"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "font-mono tabular-nums",
											children: ["Локальных квитанций: ", receiptCount]
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
									className: "text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50",
									style: {
										fontFamily: "'Fraunces', Georgia, serif",
										textWrap: "balance"
									},
									children: currentMeta.label
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-sm text-slate-600 dark:text-slate-400",
									children: currentMeta.shortMeta
								})
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "flex items-center gap-2 shrink-0",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								onClick: () => setIsDark((d) => !d),
								className: "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap",
								children: [isDark ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sun, { className: "w-3.5 h-3.5" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Moon, { className: "w-3.5 h-3.5" }), isDark ? "Светлая тема" : "Тёмная консоль"]
							})
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between gap-3 flex-wrap",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							role: "tablist",
							"aria-label": "Выбор инженерной лаборатории",
							className: "flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto max-w-full",
							children: LAB_ITEMS.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								role: "tab",
								type: "button",
								"aria-selected": activeTab === item.id,
								onClick: () => setActiveTab(item.id),
								className: `px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${activeTab === item.id ? "bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-xs" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"}`,
								children: item.label
							}, item.id))
						}), fullscreen && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => setIsDark((d) => !d),
							className: "inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200",
							children: [isDark ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sun, { className: "w-3.5 h-3.5" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Moon, { className: "w-3.5 h-3.5" }), isDark ? "Светлая" : "Тёмная"]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
						"aria-label": currentMeta.label,
						children: [
							activeTab === "network-cli" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(NetworkCliWorkbench, {
								customScenario: customBuilderScenario,
								onReceiptSaved: () => setReceiptCount(listPracticeReceipts().length)
							}),
							activeTab === "linux-lab" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LinuxLabWorkbench, { onReceiptSaved: () => setReceiptCount(listPracticeReceipts().length) }),
							activeTab === "packet-lab" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PacketLabWorkbench, {}),
							activeTab === "network-builder" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(NetworkBuilderWorkbench, { onOpenInCli: handleOpenBuilderInCli }),
							activeTab === "code-lab" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CodeLabWorkbench, {}),
							activeTab === "cloud-lab" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudLabWorkbench, {}),
							activeTab === "architecture" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArchitectureBlueprintView, {})
						]
					})
				]
			}),
			!fullscreen && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("footer", {
				className: "w-full border-t border-slate-200 dark:border-slate-800 py-4 mt-8",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "max-w-[1440px] mx-auto px-4 sm:px-8 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "NetOps Academy · Изолированный прототип инженерных лабораторий (Issue #20)" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Клиентская детерминированная симуляция · без исполнения кода на хосте · credit: none" })]
				})
			})
		]
	});
};
// src/labs-workbench/main.tsx
import_client.createRoot(document.getElementById("root")).render(/* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_react.StrictMode, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(LabsStudioApp, {}) }));
