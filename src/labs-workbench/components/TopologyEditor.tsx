import React, { useState } from 'react';
import { editBuilderNetwork, type BuilderNetworkChange } from '../engines/otherLabsEngine';
import type { NetworkState } from '../../cli-lab/engine/types';

export const topologyButton = 'px-2 py-1 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-[#3d372f] bg-[#fcfaf4] dark:bg-[#1b1916] text-stone-700 dark:text-[#f5f0e6] hover:bg-[#ede7da] dark:hover:bg-[#26231e] aria-pressed:bg-[#ede7da] dark:aria-pressed:bg-[#302c26] whitespace-nowrap disabled:opacity-50';

export function useTopologyEditor(state: NetworkState, onChange?: (state: NetworkState, select?: string) => void) {
  const [connecting, setConnecting] = useState(false);
  const [first, setFirst] = useState<string>();
  const [message, setMessage] = useState('');
  function apply(change: BuilderNetworkChange) {
    if (!onChange) return;
    const result = editBuilderNetwork(state, change);
    setMessage(result.message);
    if (result.state !== state) onChange(result.state, result.selectedNode);
  }
  function selectForCable(id: string) {
    if (!onChange || !connecting) return false;
    if (!first || !state.devices[first]) {
      setFirst(id);
      setMessage('Выберите второй узел.');
    } else if (first === id) {
      setFirst(undefined);
      setMessage('Выберите первый узел.');
    } else {
      apply({ type: 'connect', from: first, to: id });
      setFirst(undefined);
      setConnecting(false);
    }
    return true;
  }
  function toolbar(node: string, link: number | null) {
    if (!onChange) return null;
    return (
      <div className="shrink-0 flex flex-wrap items-center gap-1.5 px-3 py-1.5">
        <button type="button" className={topologyButton} onClick={() => apply({ type: 'add-node', kind: 'switch' })}>+ Switch</button>
        <button type="button" className={topologyButton} onClick={() => apply({ type: 'add-node', kind: 'router' })}>+ Router</button>
        <button type="button" className={topologyButton} onClick={() => apply({ type: 'add-node', kind: 'host' })}>+ Linux PC</button>
        <button type="button" className={topologyButton} aria-pressed={connecting} onClick={() => {
          setConnecting(!connecting);
          setFirst(undefined);
          setMessage(connecting ? '' : 'Выберите первый узел.');
        }}>Соединить</button>
        <button type="button" className={topologyButton} disabled={connecting || (link === null && Object.keys(state.devices).length < 2)}
          onClick={() => apply(link === null ? { type: 'remove-node', id: node } : { type: 'remove-link', index: link })}>
          {link === null ? 'Удалить узел' : 'Удалить кабель'}
        </button>
        <span role="status" className="text-xs text-stone-600 dark:text-slate-300">{message}</span>
      </div>
    );
  }
  return { selectForCable, toolbar, first };
}
