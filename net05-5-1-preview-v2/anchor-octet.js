(() => {
  'use strict';
  const widget = document.querySelector('#anchor-octet');
  if (!widget) return;
  const bitRow = widget.querySelector('.anchor-octet-bits');
  const anchors = [...widget.querySelectorAll('[data-anchor-jump]')];
  const moves = [...widget.querySelectorAll('[data-anchor-delta]')];
  const fields = Object.fromEntries([...widget.querySelectorAll('[data-anchor-value]')]
    .map(node => [node.dataset.anchorValue, node]));
  let anchor = 2;
  let boundary = anchor;
  const weights = [128, 64, 32, 16, 8, 4, 2, 1];
  const bits = weights.map((weight, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'anchor-octet-bit';
    const value = document.createElement('span');
    const label = document.createElement('span');
    label.className = 'anchor-octet-weight';
    label.textContent = weight;
    button.append(label, value);
    bitRow.append(button);
    button.addEventListener('click', () => {
      boundary = i + 1;
      render();
    });
    return { button, value };
  });
  const inflectBits = n => n === 1 ? 'бит' : n < 5 ? 'бита' : 'битов';

  function render() {
    const block = 2 ** (8 - boundary);
    const mask = 256 - block;
    const prefix = 24 + boundary;
    const p2p = boundary === 7;
    const single = boundary === 8;
    bits.forEach(({ button, value }, i) => {
      const network = i < boundary;
      value.textContent = network ? '1' : '0';
      button.dataset.network = String(network);
      button.dataset.boundary = boundary === 0 && i === 0 ? 'before' : i + 1 === boundary ? 'after' : '';
      button.setAttribute('aria-label',
        `Бит ${i + 1}, вес ${weights[i]}, ${network ? '1, сеть' : '0, хосты'}. Поставить границу после этого бита`);
    });
    anchors.forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.anchorJump) === anchor)));
    moves.forEach(button => {
      const next = boundary + Number(button.dataset.anchorDelta);
      const blocked = next < 0 || next > 8;
      // Keep focus on the last activated control when repeated taps reach an edge.
      button.setAttribute('aria-disabled', String(blocked));
      button.classList.toggle('is-edge', blocked);
    });

    fields.prefix.textContent = '/' + prefix;
    fields.mask.textContent = mask;
    fields.step.textContent = single ? '1 адрес' : String(block);
    fields['hosts-label'].textContent = single ? 'Адресов' : p2p ? 'Хостов на P2P' : 'Хостов';
    fields.hosts.textContent = single ? '1' : p2p ? '2' : String(block - 2);

    const anchorStep = 2 ** (8 - anchor);
    const delta = boundary - anchor;
    const n = Math.abs(delta);
    const change = delta === 0
      ? `Якорь ${256 - anchorStep} даёт шаг ${anchorStep}.`
      : `От якоря ${256 - anchorStep}: ${n} ${inflectBits(n)} ${delta > 0 ? 'вправо' : 'влево'}, шаг ${anchorStep} ${delta > 0 ? '÷' : '×'} ${2 ** n} = ${block}.`;
    fields.reason.textContent = single
      ? change + ' /32 указывает один адрес, вычитать два не надо.'
      : p2p ? change + ' Оба адреса можно использовать на линке «точка — точка» (RFC 3021).'
        : change + ` Из ${block} адресов два служебных: ${block} − 2 = ${block - 2} хостов.`;
  }

  anchors.forEach(button => button.addEventListener('click', () => {
    anchor = Number(button.dataset.anchorJump);
    boundary = anchor;
    render();
  }));
  moves.forEach(button => button.addEventListener('click', () => {
    const next = boundary + Number(button.dataset.anchorDelta);
    if (next < 0 || next > 8) return;
    boundary = next;
    render();
  }));
  render();
  widget.hidden = false;
})();
