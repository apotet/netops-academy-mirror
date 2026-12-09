import type { CommandSpec, VendorId } from './engine/types';
import { listCiscoCommands } from './vendors/cisco-ios/commandCatalog';
import { eltexMesCommands } from './vendors/eltex-mes';

const eltexNotes: Record<string, string> = {
  enable: 'Вход в привилегированный режим.',
  disable: 'Возврат к обычному приглашению.',
  configure: 'Открыть глобальные настройки.',
  exit: 'Выйти из текущего режима.',
  end: 'Вернуться в привилегированный режим.',
  vlan_database: 'Открыть базу VLAN.',
  vlan_create: 'Создать VLAN; можно сразу указать имя.',
  vlan_remove: 'Удалить VLAN.',
  interface: 'Выбрать физический порт.',
  interface_vlan: 'Выбрать интерфейс VLAN.',
  no_shutdown: 'Административно включить интерфейс.',
  shutdown: 'Административно выключить интерфейс.',
  show_vlan: 'Список VLAN и членство портов.',
  show_vlan_tag: 'Членство портов в указанной VLAN.',
  show_ports: 'Состояние одного порта или всех портов.',
  show_switchport: 'Режим порта и настройки VLAN.',
  show_running: 'Текущая конфигурация.',
  show_startup: 'Загрузочная конфигурация.',
  write_memory: 'Сохранить конфигурацию. Подтвердите запись буквой Y.',
  copy_running_startup: 'Скопировать текущую конфигурацию в загрузочную; требуется подтверждение.',
  show_version: 'Версия ПО учебного устройства.',
  show_counters: 'Счётчики кадров интерфейсов.',
  show_mac_table: 'Изученные MAC-адреса, VLAN и порты.',
};

function printableSyntax(spec: CommandSpec) {
  const base = spec.match.join(' ');
  return (spec.arguments?.length ? spec.arguments : [[]]).map(path =>
    [base, ...path.map(arg => 'keyword' in arg ? arg.keyword : arg.name)].join(' ')
  ).join(' / ');
}

export function studyCommandCatalog(vendor: VendorId | undefined) {
  if (vendor === 'cisco-ios') return listCiscoCommands();
  if (vendor !== 'eltex-mes') return [];
  return eltexMesCommands.map(spec => ({
    id: spec.id,
    syntax: printableSyntax(spec),
    modes: spec.modes,
    explanation: eltexNotes[spec.id.slice('eltex.'.length)] ?? '',
  }));
}
