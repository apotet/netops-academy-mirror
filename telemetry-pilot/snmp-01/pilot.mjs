const INCIDENT_PORT = 'P2';
const pollSecs = 60;

export const newCase = () => ({
  minute: 0, counters: { P1: 5000, P2: 12 }, port: null, diagnosis: false,
  repaired: false, repairedAt: null, polling: true, segment: 0, history: [
    { minute: 0, counters: { P1: 5000, P2: 12 }, segment: 0, rx: 0 }
  ], feedback: 'Первый опрос уже есть. Соберите ещё два замера под нагрузкой.'
});

export function rate(now, prev, port) {
  const span = now.minute - prev.minute;
  if (span !== 1 || now.segment !== prev.segment || now.counters[port] < prev.counters[port]) return null;
  return (now.counters[port] - prev.counters[port]) / pollSecs;
}

function observedGrowth(s) {
  const diagnostic = s.history.slice(-3);
  return diagnostic.length === 3 && diagnostic.at(-1).minute === s.minute &&
    diagnostic.slice(1).every((r, i) => rate(r, diagnostic[i], INCIDENT_PORT) > 0);
}

export function progress(s) {
  const last = s.history.slice(-3);
  const verified = Boolean(s.repaired && s.polling && last.length === 3 &&
    last[0].minute > s.repairedAt && last.slice(1).every((r, i) => r.rx > 0 && rate(r, last[i], INCIDENT_PORT) === 0));
  return [s.diagnosis, s.repaired, verified];
}

export function step(s, action) {
  const copy = structuredClone(s);
  const done = (feedback) => ({ ...copy, feedback });
  if (action.type === 'restart') return newCase();
  if (action.type === 'poll') {
    copy.minute++;
    copy.counters.P2 += copy.repaired ? 0 : copy.minute === 1 ? 60 : 120;
    if (copy.polling) copy.history.push({ minute: copy.minute, counters: { ...copy.counters }, segment: copy.segment, rx: 3600 });
    return done(copy.polling ? 'Получен свежий замер. За интервал прошёл входящий трафик.' :
      'Опрос отключён. Старые числа остались на экране, новых данных нет.');
  }
  if (action.type === 'select') {
    if (!['P1','P2'].includes(action.port) || copy.repaired) return s;
    copy.port = action.port;
    copy.diagnosis = false;
    return done('Порт выбран. Обоснуйте выбор по замерам.');
  }
  if (action.type === 'reason') {
    if (!copy.port || copy.repaired) return s;
    if (!observedGrowth(copy)) return done('Сначала сравните три свежих соседних замера без сброса.');
    copy.diagnosis = copy.port === INCIDENT_PORT && action.reason === 'growth';
    return done(copy.diagnosis ? 'Причина выбора подтверждена замерами: ошибки растут при поднятом линке.' :
      'Посмотрите на прирост между замерами, а не на состояние линка или самое большое число.');
  }
  if (!copy.diagnosis) return done('Сначала подтвердите диагноз по трём замерам.');
  if (action.type === 'cycleCable' && !copy.repaired) {
    copy.repaired = true;
    copy.repairedAt = copy.minute;
    copy.segment++;
    return done('Учебный патч-корд заменён, линк восстановлен. Нужен новый базовый замер и два соседних интервала под нагрузкой.');
  }
  if (action.type === 'reset') {
    copy.counters = { P1: 0, P2: 0 };
    copy.segment++;
    return done('Сброс счётчиков не чинит линию. Сравнение через сброс недействительно.');
  }
  if (action.type === 'toggle') {
    copy.polling = !copy.polling;
    copy.segment++;
    return done(copy.polling ? 'Опрос возобновлён. Соберите свежую серию.' : 'Опрос отключён. Отсутствие новых данных не означает отсутствие ошибок.');
  }
  return s;
}
