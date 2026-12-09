import { contextualHelp } from './ContextualHelp';
import { commandFor, inspectCommand, matchingKeywords } from './CommandResolution';
import { initializeStartupConfigs } from './ConfigPersistence';
import { evaluateGoals } from './GoalEvaluator';
import {
  CommandResult,
  CommandSpec,
  DeviceState,
  GoalPredicate,
  NetworkState,
  VendorProfile,
  VendorId,
} from './types';

function cloneState(state: NetworkState): NetworkState {
  return structuredClone(state);
}

function activeDevice(state: NetworkState): DeviceState {
  const d = state.devices[state.activeDeviceId];
  if (!d) throw new Error(`Active device ${state.activeDeviceId} missing`);
  return d;
}


type CommandCatalog = { profile: VendorProfile; commands: CommandSpec[] };

export class LabEngine {
  constructor(
    private profile: VendorProfile,
    private commands: CommandSpec[],
    private state: NetworkState,
    private alternateCatalogs: Readonly<Partial<Record<VendorId, CommandCatalog>>> = {},
  ) {
    this.state = initializeStartupConfigs(state);
  }

  private catalogFor(device: DeviceState): CommandCatalog {
    return this.alternateCatalogs[device.vendor] ?? { profile: this.profile, commands: this.commands };
  }

  getState(): NetworkState {
    return this.state;
  }

  setState(state: NetworkState) {
    this.state = initializeStartupConfigs(state);
  }

  /** Switch console target without resetting either device's mode/configuration. */
  selectDevice(deviceId: string): boolean {
    const vendor = this.state.devices[deviceId]?.vendor;
    if (!vendor || (vendor !== this.profile.id && !this.alternateCatalogs[vendor])) return false;
    this.state = { ...this.state, activeDeviceId: deviceId };
    return true;
  }

  /** Physical-layer failure injection; not a config operation and not persisted on reload. */
  setLinkState(index: number, up: boolean): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= this.state.links.length) return false;
    if (this.state.links[index].up === up) return true;
    const next = cloneState(this.state);
    next.links[index].up = up;
    this.state = next;
    return true;
  }

  getPrompt(): string {
    const device = activeDevice(this.state);
    return this.catalogFor(device).profile.prompt(device);
  }

  reset(initial: NetworkState) {
    this.state = initializeStartupConfigs(cloneState(initial));
  }

  /**
   * Tab-completion for the current input line.
   * Returns completed line and/or candidate tokens when ambiguous.
   */
  complete(line: string): { completed?: string; candidates: string[] } {
    const device = activeDevice(this.state);
    const mode = device.modeCtx.mode;
    const priv = device.privilege;

    const endsWithSpace = /\s$/.test(line);
    const trimmed = line.trim();
    const parts = trimmed.length === 0 ? [] : trimmed.split(/\s+/);
    const tokens = endsWithSpace ? parts : parts.slice(0, -1);
    const partial = endsWithSpace ? '' : (parts[parts.length - 1] ?? '').toLowerCase();

    // An empty prefix is not a request to invent the next command keyword.
    // In particular, repeated Tab presses must never construct a command.
    if (!partial) return { candidates: [] };

    const parsed = inspectCommand(this.catalogFor(device).commands, tokens, mode, priv, device);
    if (parsed.ambiguous) return { candidates: parsed.ambiguous };
    if (parsed.status === 'invalid') return { candidates: [] };
    // Argument values are validated, never invented by TAB. Keywords after
    // dynamic arguments use the same path as Enter and contextual help.
    const keywords = [...new Set(parsed.next.flatMap(node => 'keyword' in node ? [node.keyword] : []))];
    const nextTokens = matchingKeywords(keywords, partial).sort();

    const base = tokens.join(' ');
    const prefix = base ? base + ' ' : '';
    if (nextTokens.length === 1) {
      return { completed: prefix + nextTokens[0] + ' ', candidates: nextTokens };
    }

    if (nextTokens.length > 1) {
      let common = nextTokens[0];
      for (const word of nextTokens.slice(1)) {
        let i = 0;
        while (i < common.length && i < word.length && common[i] === word[i]) i++;
        common = common.slice(0, i);
      }
      if (common.length > partial.length) {
        return { completed: prefix + common, candidates: nextTokens };
      }
      return { candidates: nextTokens };
    }

    return { candidates: [] };
  }

  /** Context-sensitive ? help, read-only and available independent of scenario. */
  help(line: string): string {
    const trimmedEnd = line.trimEnd();
    const device = activeDevice(this.state);
    return contextualHelp(this.catalogFor(device).commands, device, trimmedEnd.endsWith('?') ? trimmedEnd : line + '?');
  }

  execute(line: string): CommandResult {
    const trimmed = line.trim();
    if (!trimmed) return { output: '' };
    if (trimmed.endsWith('?')) return { output: this.help(line) };

    const tokens = trimmed.split(/\s+/);
    const device = activeDevice(this.state);
    const { commands, profile } = this.catalogFor(device);
    const resolved = commandFor(commands, tokens, device.modeCtx.mode, device.privilege, device);
    if (resolved.ambiguous) {
      return { output: '% Ambiguous command: ' + resolved.ambiguous.join(', '), error: true };
    }
    if (resolved.invalidReason) return { output: resolved.invalidReason, error: true };
    if (resolved.status === 'incomplete') return { output: profile.messages.incomplete, error: true };
    const spec = resolved.spec;
    if (!spec) {
      // Do not silently accept a command from another IOS configuration mode.
      // Only report wrong mode if a full command, including its arguments,
      // resolves in another mode. Matching leading keywords is insufficient.
      const elsewhere = commands.some(s =>
        !s.modes.includes(device.modeCtx.mode) && s.modes.some(mode =>
          inspectCommand(commands, tokens, mode, Math.max(device.privilege, s.minPrivilege ?? 0), device).spec === s
        )
      );
      return { output: elsewhere ? profile.messages.invalid + '\n(Команда недоступна в этом режиме)' : profile.messages.invalid, error: true };
    }

    const working = cloneState(this.state);
    const workingDevice = activeDevice(working);
    const result = spec.handler(resolved.tokens, working, workingDevice, profile);

    if (!result.error && result.state) {
      this.state = result.state;
    } else if (!result.error && result.modeCtx) {
      const next = cloneState(this.state);
      next.devices[next.activeDeviceId].modeCtx = result.modeCtx;
      this.state = next;
    }

    return {
      output: result.output,
      error: result.error,
      state: this.state,
      modeCtx: this.state.devices[this.state.activeDeviceId].modeCtx,
      commandId: result.commandId ?? spec.id,
    };
  }

  checkGoals(goals: GoalPredicate[]) {
    return evaluateGoals(this.state, goals);
  }
}
