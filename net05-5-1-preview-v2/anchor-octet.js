(() => {
  'use strict';
  const widget = document.querySelector('#anchor-octet');
  if (!widget) return;
  const bitRow = widget.querySelector('.anchor-octet-bits');
  const fields = Object.fromEntries([...widget.querySelectorAll('[data-anchor-value]')]
    .map(node => [node.dataset.anchorValue, node]));
  const weights = [128, 64, 32, 16, 8, 4, 2, 1];
  const mentalPath = [
    '192 − 64 = 128',
    '192 · два сетевых бита',
    '192 + 32 = 224 или 240 − 16 = 224',
    '240 · четыре сетевых бита, пол-октета',
    '240 + 8 = 248',
    '248 + 4 = 252 или 255 − 3 = 252',
    '252 + 2 = 254',
    '254 + 1 = 255',
  ];
  let boundary = 2;

  const bits = weights.map((weight, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'anchor-octet-bit';
    const value = document.createElement('span');
    const label = document.createElement('span');
    label.className = 'anchor-octet-weight';
    label.textContent = weight;
    const mask = document.createElement('span');
    mask.className = 'anchor-octet-mask';
    const maskValue = 256 - weight;
    const anchor = maskValue === 192 || maskValue === 240;
    mask.textContent = maskValue;
    if (anchor) mask.dataset.anchor = 'true';
    button.append(mask, label, value);
    bitRow.append(button);
    button.addEventListener('click', () => {
      boundary = i + 1;
      render();
    });
    return { button, value, maskValue, anchor };
  });

  function render() {
    const block = 2 ** (8 - boundary);
    const mask = 256 - block;
    const prefix = 24 + boundary;
    const p2p = boundary === 7;
    const single = boundary === 8;
    bits.forEach(({ button, value, maskValue, anchor }, i) => {
      const network = i < boundary;
      const selected = i + 1 === boundary;
      value.textContent = network ? '1' : '0';
      button.dataset.network = String(network);
      button.dataset.boundary = selected ? 'after' : '';
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-label',
        `Маска ${maskValue}${anchor ? ', якорь' : ''}. Бит ${i + 1}, вес ${weights[i]}, ${network ? '1, сеть' : '0, хосты'}`);
    });
    fields.prefix.textContent = '/' + prefix;
    fields.mask.textContent = mask;
    fields.step.textContent = single ? '1 адрес' : String(block);
    fields['hosts-label'].textContent = single ? 'Адресов' : p2p ? 'Хостов на P2P' : 'Хостов';
    fields.hosts.textContent = single ? '1' : p2p ? '2' : String(block - 2);
    fields['from-anchor'].textContent = mentalPath[boundary - 1];
    fields.reason.textContent = single
      ? '/32 указывает один адрес, вычитать два не надо.'
      : p2p ? '/31 на линке «точка — точка»: оба адреса рабочие (RFC 3021).'
        : `Шаг: 256 − ${mask} = ${block}. Хосты: ${block} − 2 = ${block - 2}.`;
  }
  render();
  widget.hidden = false;
})();
