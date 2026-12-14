const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const cards = $$('.card');
const groups = {
  report: ['tables', 'links', 'markdown', 'sticky'],
  article: ['quote', 'reading', 'markdown', 'sticky'],
  design: ['palette', 'fonts', 'markdown', 'sticky'],
};
const title = (card) => card.querySelector('strong').textContent;
let selected = 0,
  active = [],
  category = 'All',
  expanded = false;
function show() {
  const term = $('#query').value.trim().toLowerCase();
  const context = $('#context').value;
  active = term
    ? cards
        .filter((c) => (c.textContent + c.dataset.search).toLowerCase().includes(term))
        .slice(0, 4)
    : groups[context].map((k) => cards.find((c) => c.href.endsWith('/' + k + '/')));
  $('#commands').replaceChildren();
  active.forEach((c, index) => {
    if (!index || (!term && index === 2)) {
      const lab = document.createElement('small');
      lab.textContent = term ? 'Results' : index ? 'Pinned' : 'On this page';
      $('#commands').append(lab);
    }
    const b = document.createElement('button');
    b.className = 'card' + (selected === index ? ' selected' : '');
    b.innerHTML = c.innerHTML;
    b.onclick = () => openDemo(c);
    b.onpointerenter = () => highlight(index);
    if (c.href.endsWith('/tables/')) b.querySelector('small').textContent = '2 tables found';
    if (c.href.endsWith('/links/')) b.querySelector('small').textContent = '18 links found';
    $('#commands').append(b);
  });
  if (!active.length) $('#commands').textContent = 'No matching actions';
}
function highlight(n) {
  selected = n;
  $$('#commands button').forEach((b, i) => b.classList.toggle('selected', i === n));
}
function closeDemo() {
  $('#preview').hidden = true;
  $('#palette').hidden = false;
  $('#query').focus({ preventScroll: true });
}
function openDemo(card) {
  $('#palette').hidden = true;
  $('#preview').hidden = false;
  const key = card.href.split('/').at(-2),
    el = $('#result');
  el.innerHTML = '<h3>' + title(card) + '</h3>';
  const results = {
    links: '18 unique links found on report.example',
    quote: '“Design is in the details.” — Studio Notes',
    reading: '6 min read · 1,320 words',
    markdown: '[Studio Notes](https://article.example/)',
    sticky: 'Two sticky bars hidden in the sample.',
    palette: '#6341d7   #eae5ff   #191827',
    fonts: 'Inter · 16px · 450\nInter · 38px · 650',
  };
  if (key === 'tables') {
    const rows = [
      [
        ['Product', 'Units', 'Revenue'],
        ['Notebook', '24', '$288'],
        ['Pen', '36', '$180'],
        ['Pencil', '12', '$24'],
      ],
      [
        ['Region', 'Method', 'Cost'],
        ['West', 'Express', '$12'],
        ['East', 'Ground', '$8'],
      ],
    ];
    el.innerHTML +=
      '<select aria-label="Choose table"><option>Sales</option><option>Shipping</option></select><table></table><button class="btn primary">Download CSV</button>';
    const sel = el.querySelector('select');
    const render = () =>
      (el.querySelector('table').innerHTML = rows[sel.selectedIndex]
        .map((r) => '<tr>' + r.map((t) => '<td>' + t + '</td>').join('') + '</tr>')
        .join(''));
    sel.onchange = render;
    render();
    el.querySelector('button').onclick = () => {
      const a = document.createElement('a');
      a.download = 'pagechord-sample.csv';
      a.href = URL.createObjectURL(
        new Blob([rows[sel.selectedIndex].map((r) => r.join(',')).join('\r\n')], {
          type: 'text/csv',
        }),
      );
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
  } else {
    const p = document.createElement('p');
    p.textContent = results[key] || card.querySelector('small').textContent;
    el.append(p);
    if (key === 'markdown')
      p.textContent =
        '[Sample page](https://' + $('#context').selectedOptions[0].textContent + '/)';
  }
  const a = document.createElement('a');
  a.href = card.href;
  a.textContent = 'View action guide';
  el.append(a);
  $('#back').focus({ preventScroll: true });
}
$('#back').onclick = closeDemo;
$('#query').oninput = () => {
  selected = 0;
  show();
};
$('#context').onchange = () => {
  $('#query').value = '';
  selected = 0;
  show();
  closeDemo();
};
$('.demo').onkeydown = (e) => {
  if (e.key === 'Escape') closeDemo();
  if (e.target !== $('#query') || !active.length) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    openDemo(active[selected]);
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    highlight((selected + (e.key === 'ArrowUp' ? -1 : 1) + active.length) % active.length);
  }
};
function filter() {
  const term = $('#filter').value.toLowerCase().trim();
  let n = 0;
  for (const card of cards) {
    const match =
      (category === 'All' || category === card.dataset.category) &&
      (card.textContent + card.dataset.search).toLowerCase().includes(term);
    if (match) n++;
    card.hidden = !match || (!expanded && n > 9 && !term);
  }
  $('#empty').hidden = n > 0;
  $('#more').hidden = n <= 9 || !!term;
  $('#more').textContent = expanded ? 'Show fewer actions' : 'Show all ' + n + ' actions';
}
$('#more').onclick = () => {
  expanded = !expanded;
  filter();
  if (!expanded) $('#actions').scrollIntoView();
};
$('#filter').oninput = filter;
for (const b of $$('#filters button'))
  b.onclick = () => {
    category = b.textContent;
    for (const c of $$('#filters button')) c.setAttribute('aria-pressed', String(b === c));
    filter();
  };
const ad = $('#announcement'),
  apply = $('#apply'),
  mode = $('#operation');
let changed = false;
function draw() {
  ad.hidden = changed && mode.selectedIndex === 0;
  ad.style.background = changed && mode.selectedIndex === 1 ? '#077758' : '';
  ad.textContent =
    changed && mode.selectedIndex === 2
      ? 'New arrivals · This weekend only'
      : 'Spring collection · Free shipping';
  apply.textContent = changed ? 'Undo' : 'Test action';
}
apply.onclick = () => {
  changed = !changed;
  draw();
};
mode.onchange = () => {
  changed = false;
  draw();
};
show();
filter();
