import type { Parameter, Result } from './actions';
// Serialized by chrome.scripting. Keep every dependency inside the function.
export async function pageAction(key: string, p: Parameter): Promise<Result & { error?: string }> {
  try {
    const doc = document,
      body = doc.body,
      one = (q: string) => doc.querySelector<HTMLElement>(q),
      all = (q: string) => Array.from(doc.querySelectorAll<HTMLElement>(q));
    const scope = globalThis as typeof globalThis & {
      pcUndo?: Record<string, () => void>;
      pcPick?: () => void;
    };
    const undo = (scope.pcUndo ??= Object.create(null) as Record<string, () => void>);
    const txt = (text: string, copy = false) => ({ text, copy });
    const selection = String(getSelection()).trim(),
      value = p.value || '';
    const lines = (rows: string[]) => txt(rows.join('\n') || 'No matches on this page.');
    const save = (fn: () => void, message: string) => {
      undo[key] = fn;
      return { text: message, undo: true };
    };
    if (undo[key]) {
      undo[key]();
      delete undo[key];
      return txt('Original page restored.');
    }
    const links = [...doc.links],
      imgs = [...doc.images],
      media = Array.from(doc.querySelectorAll('audio,video')) as HTMLMediaElement[],
      vid = doc.querySelector('video');
    const meta = (k: string) =>
      one('meta[property="' + k + '"],meta[name="' + k + '"]')?.getAttribute('content') || '';
    const link = '[' + doc.title.replace(/([[\]])/g, '\\$1') + '](' + location.href + ')';
    const pick = async () =>
      new Promise<HTMLElement>((resolve, reject) => {
        scope.pcPick?.();
        const mask = doc.createElement('div');
        mask.style.cssText =
          'position:fixed;pointer-events:none;z-index:2147483646;outline:2px solid #8252ed;background:#9252ff1a;border-radius:3px';
        body.append(mask);
        const move = (e: PointerEvent) => {
          if (e.target instanceof Element) {
            const b = e.target.getBoundingClientRect();
            Object.assign(mask.style, {
              left: b.left + 'px',
              top: b.top + 'px',
              width: b.width + 'px',
              height: b.height + 'px',
            });
          }
        };
        function stop() {
          clearTimeout(timer);
          mask.remove();
          delete scope.pcPick;
          window.removeEventListener('pointermove', move, true);
          window.removeEventListener('click', choose, true);
          window.removeEventListener('keydown', escape, true);
        }
        function cancel() {
          stop();
          reject(Error('Selection canceled.'));
        }
        function choose(e: MouseEvent) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (!(e.target instanceof HTMLElement)) return cancel();
          stop();
          resolve(e.target);
        }
        function escape(e: KeyboardEvent) {
          if (e.key === 'Escape') cancel();
        }
        const timer = setTimeout(cancel, 45000);
        scope.pcPick = cancel;
        window.addEventListener('pointermove', move, true);
        window.addEventListener('click', choose, true);
        window.addEventListener('keydown', escape, true);
      });
    function selector(el: HTMLElement) {
      const path: string[] = [];
      let node: Element | null = el;
      while (node) {
        if (node.id && doc.querySelectorAll('#' + CSS.escape(node.id)).length === 1) {
          path.unshift('#' + CSS.escape(node.id));
          break;
        }
        const parent: Element | null = node.parentElement;
        path.unshift(
          node.localName +
            (parent ? ':nth-child(' + ([...parent.children].indexOf(node) + 1) + ')' : ''),
        );
        node = parent;
      }
      return path.join(' > ');
    }
    function style(nodes: HTMLElement[], props: Record<string, string>) {
      const before = nodes.map((el) => ({
        el,
        prev: Object.keys(props).map(
          (k) => [k, el.style.getPropertyValue(k), el.style.getPropertyPriority(k)] as const,
        ),
      }));
      for (const el of nodes)
        for (const [k, v] of Object.entries(props)) el.style.setProperty(k, v, 'important');
      return () =>
        before.forEach(({ el, prev }) =>
          prev.forEach(([k, v, priority]) =>
            v ? el.style.setProperty(k, v, priority) : el.style.removeProperty(k),
          ),
        );
    }
    const count = (s: string) => s.match(/\S+/gu)?.length || 0;
    const nodes = () => all('body *:not(script,style,svg,path,link,meta)').slice(0, 2500);
    function freq(vals: string[]) {
      const map = new Map<string, number>();
      for (const v of vals) if (v && v !== 'rgba(0, 0, 0, 0)') map.set(v, (map.get(v) || 0) + 1);
      return lines(
        [...map]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 40)
          .map(([v, n]) => v + '  ·  ' + n),
      );
    }
    const first = () => {
      if (!vid) throw Error('No video on this page.');
      return vid;
    };
    const picked = async () => {
      const e = p.selector ? one(p.selector) : await pick();
      if (!e) throw Error('Element not found.');
      return e;
    };
    if (p.recipe) {
      const r = p.recipe;
      if (r.host && r.host !== location.hostname) throw Error('This action belongs to ' + r.host);
      const matches = all(r.selector);
      if (!matches.length) throw Error('No matching elements.');
      const done =
        'Updated ' + matches.length + (matches.length === 1 ? ' element.' : ' elements.');
      if (r.op === 'extract' || r.op === 'copy')
        return txt(
          matches
            .map((n) => n.innerText)
            .slice(0, r.op === 'copy' ? 1 : undefined)
            .join('\n'),
          true,
        );
      if (r.op === 'hide') return save(style(matches, { display: 'none' }), done);
      if (r.op === 'style' && CSS.supports('color', r.value))
        return save(style(matches, { color: r.value }), done);
      if (r.op === 'replace') {
        const prev = matches.map((el) => [el, [...el.childNodes]] as const);
        matches.forEach((el) => (el.textContent = r.value));
        return save(() => prev.forEach(([el, children]) => el.replaceChildren(...children)), done);
      }
      throw Error('Choose a valid visual operation or color.');
    }
    switch (key) {
      case 'pick': {
        const el = await picked();
        return { selector: selector(el), text: el.localName };
      }
      case 'markdown':
        return txt(link + (selection ? '\n\n> ' + selection.replaceAll('\n', '\n> ') : ''), true);
      case 'clean': {
        const url = new URL(location.href);
        for (const k of [...url.searchParams.keys()])
          if (/^(utm_|fbclid$|gclid$|msclkid$|mc_eid$|mc_cid$)/i.test(k))
            url.searchParams.delete(k);
        return txt(url.href, true);
      }
      case 'details':
        return txt([doc.title, location.href, meta('description')].join('\n'), true);
      case 'tables': {
        const tables = [...doc.querySelectorAll('table')]
          .map((table) =>
            [...table.rows].map((row) => [...row.cells].map((c) => c.innerText.trim())),
          )
          .filter((t) => t.length);
        if (!tables.length) throw Error('No rows found.');
        return { text: 'Choose a table', tables };
      }
      case 'links':
        return lines([...new Set(links.map((a) => a.href).filter((url) => /^https?:/.test(url)))]);
      case 'products': {
        let name = meta('og:title') || doc.title,
          price = meta('product:price:amount'),
          unit = meta('product:price:currency');
        for (const node of all('script[type="application/ld+json"]')) {
          try {
            const v = JSON.parse(node.textContent || '');
            const product = [v]
              .flatMap((obj) => obj['@graph'] || obj)
              .find((obj) => obj['@type'] === 'Product');
            if (product) {
              const offer = [product.offers].flat()[0];
              name = product.name || name;
              price = offer?.price ?? offer?.lowPrice ?? price;
              unit = offer?.priceCurrency || unit;
              break;
            }
          } catch {
            continue;
          }
        }
        return txt(
          name +
            ' · ' +
            (price !== '' ? price + ' ' + unit : 'Price not listed') +
            ' · ' +
            location.hostname,
        );
      }
      case 'color': {
        const Picker = (
          window as unknown as {
            EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
          }
        ).EyeDropper;
        if (!Picker) throw Error('Color sampling is unavailable on this page.');
        return txt((await new Picker().open()).sRGBHex, true);
      }
      case 'palette':
        return freq(
          nodes().flatMap((el) => {
            const s = getComputedStyle(el);
            return [s.color, s.backgroundColor];
          }),
        );
      case 'fonts':
        return freq(
          nodes()
            .filter((n) => n.textContent?.trim())
            .map((el) => {
              const s = getComputedStyle(el);
              return [s.fontFamily, s.fontSize, s.fontWeight].join(' · ');
            }),
        );
      case 'dimensions': {
        const el = await picked(),
          b = el.getBoundingClientRect();
        return txt(
          el.localName +
            '  ' +
            Math.round(b.width) +
            ' × ' +
            Math.round(b.height) +
            ' px\nLeft ' +
            Math.round(b.x) +
            ' · Top ' +
            Math.round(b.y),
        );
      }
      case 'images':
        return lines(
          imgs.map((img) =>
            [
              img.alt || '(no alt)',
              img.naturalWidth + '×' + img.naturalHeight,
              (img.currentSrc || img.src).slice(0, 220),
            ].join(' · '),
          ),
        );
      case 'contrast': {
        function luminance(color: string) {
          const rgb = color.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
          if (!rgb) return null;
          return rgb.slice(1).reduce((sum, val, i) => {
            const c = Number(val) / 255;
            return (
              sum +
              (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) *
                [0.2126, 0.7152, 0.0722][i]!
            );
          }, 0);
        }
        const rows: string[] = [];
        for (const el of nodes()) {
          if (
            !el.firstChild?.textContent?.trim() ||
            el.firstChild.nodeType !== 3 ||
            !el.getClientRects().length
          )
            continue;
          const cs = getComputedStyle(el),
            fg = luminance(cs.color);
          let node: HTMLElement | null = el,
            bg: number | null = null;
          while (node) {
            const s = getComputedStyle(node);
            if (s.backgroundImage !== 'none' || s.opacity !== '1') break;
            if (s.backgroundColor !== 'rgba(0, 0, 0, 0)') {
              bg = luminance(s.backgroundColor);
              break;
            }
            node = node.parentElement;
          }
          if (bg === null || fg === null) continue;
          const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
            large = parseFloat(cs.fontSize) >= (parseInt(cs.fontWeight) >= 700 ? 18.67 : 24);
          rows.push(
            (ratio >= (large ? 3 : 4.5) ? 'Pass' : 'Check') +
              ' ' +
              ratio.toFixed(2) +
              ':1 · ' +
              el.innerText.slice(0, 54),
          );
        }
        return lines(rows.length ? rows : ['No solid RGB backgrounds available for this check.']);
      }
      case 'json':
        return txt(
          JSON.stringify(JSON.parse(selection || one('pre')?.innerText || body.innerText), null, 2),
        );
      case 'edit': {
        const old = doc.designMode;
        doc.designMode = 'on';
        return save(() => {
          doc.designMode = old;
        }, 'Editing on. Turn off to stop editing. Reload to reset text.');
      }
      case 'outline': {
        const revert = style(links, { outline: '2px dashed #9955fc', 'outline-offset': '2px' });
        doc.documentElement.setAttribute('data-bp-outline', '');
        return save(
          () => {
            revert();
            doc.documentElement.removeAttribute('data-bp-outline');
          },
          'Outlined ' + links.length + ' links',
        );
      }
      case 'css': {
        const el = await picked(),
          s = getComputedStyle(el);
        return lines([
          selector(el),
          ...[
            'display',
            'position',
            'width',
            'height',
            'margin',
            'padding',
            'color',
            'background-color',
            'font',
            'border',
            'border-radius',
            'box-shadow',
          ].map((k) => k + ': ' + s.getPropertyValue(k)),
        ]);
      }
      case 'grid': {
        const panel = doc.createElement('div');
        panel.style.cssText =
          'position:fixed;inset:0;z-index:2147483645;pointer-events:none;background:repeating-linear-gradient(90deg,#8254f126 0 calc(100% / 12 - 12px),transparent calc(100% / 12 - 12px) calc(100% / 12))';
        body.append(panel);
        return save(() => panel.remove(), '12-column grid enabled');
      }
      case 'semantic':
        return lines(
          all('main,nav,aside,header,footer,section,article,h1,h2,h3,h4,h5,h6,[role]').map(
            (el) =>
              el.localName +
              ' ' +
              (el.getAttribute('role') || '') +
              ' · ' +
              (el.ariaLabel || el.innerText).trim().slice(0, 64),
          ),
        );
      case 'reader': {
        const article = one('article,main') || body;
        const dialog = doc.createElement('dialog');
        dialog.style.cssText =
          'color:#292430;background:#fffdf8;font:20px/1.7 Georgia,serif;padding:5%;width:min(720px,90vw);white-space:pre-line;border:0;max-height:85vh;overflow:auto';
        dialog.textContent = article.innerText;
        const btn = doc.createElement('button');
        btn.textContent = 'Close reader';
        btn.onclick = () => dialog.close();
        dialog.prepend(btn, doc.createElement('hr'));
        dialog.onclose = () => {
          dialog.remove();
          delete undo[key];
        };
        body.append(dialog);
        dialog.showModal();
        return save(() => dialog.close(), 'Reader mode on');
      }
      case 'sticky': {
        const fixed = nodes().filter(
          (n) =>
            ['sticky', 'fixed'].includes(getComputedStyle(n).position) &&
            !n.hasAttribute('data-pagechord'),
        );
        return save(
          style(fixed, { display: 'none' }),
          'Hidden ' + fixed.length + ' fixed elements',
        );
      }
      case 'reading': {
        const words = count((one('article,main') || body).innerText);
        return txt(Math.max(1, Math.round(words / 220)) + ' min read · ' + words + ' words');
      }
      case 'typography':
        return save(
          style(all('p,li,blockquote'), {
            'font-size': (value || 20) + 'px',
            'line-height': '1.8',
          }),
          'Reading size applied',
        );
      case 'focus': {
        const el = await picked();
        return save(
          style(
            all('p').filter((e) => e !== el && !e.contains(el) && !el.contains(e)),
            { opacity: '.18' },
          ),
          'Paragraph focused',
        );
      }
      case 'wayback':
        return { text: 'Open the archive', url: 'https://web.archive.org/web/*/' + location.href };
      case 'translate':
        if (!selection) throw Error('Select text on the page first.');
        return txt(selection);
      case 'count':
        return txt(count(selection) + ' words · ' + Array.from(selection).length + ' characters');
      case 'case':
        return txt(
          value === 'lower'
            ? selection.toLowerCase()
            : value === 'title'
              ? selection.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase())
              : selection.toUpperCase(),
          true,
        );
      case 'plain':
        return txt(selection, true);
      case 'quote':
        return txt('“' + selection + '”\n— ' + doc.title + ' · ' + location.href, true);
      case 'replace': {
        if (!value) throw Error('Enter text to find.');
        const walker = doc.createTreeWalker(body, NodeFilter.SHOW_TEXT),
          prev = new Map<Node, string>();
        let n;
        while ((n = walker.nextNode())) {
          if (n.parentElement?.closest('script,style,textarea,input,noscript,[contenteditable]'))
            continue;
          const str = n.nodeValue || '';
          if (str.includes(value)) {
            prev.set(n, str);
            n.nodeValue = str.replaceAll(value, () => p.extra || '');
          }
        }
        return save(
          () => prev.forEach((s, n) => (n.nodeValue = s)),
          'Changed ' + prev.size + ' text nodes',
        );
      }
      case 'meta':
      case 'og':
        return lines(
          all('meta[content]')
            .map((el) => [
              el.getAttribute('name') || el.getAttribute('property') || '',
              el.getAttribute('content'),
            ])
            .filter(([k]) => key === 'meta' || /^(og|twitter):/.test(k || ''))
            .map((a) => a.join(' · ')),
        );
      case 'headings': {
        let depth = 0;
        return lines(
          all('h1,h2,h3,h4,h5,h6').map((el) => {
            const d = +el.localName[1]!,
              skip = d > depth + 1;
            depth = d;
            return (skip ? 'Skipped level · ' : '') + el.tagName + '  ' + el.innerText;
          }),
        );
      }
      case 'schema':
        return lines(
          all('script[type="application/ld+json"]').map((el) => {
            try {
              return JSON.stringify(JSON.parse(el.textContent || ''), null, 2);
            } catch {
              return 'Invalid JSON-LD';
            }
          }),
        );
      case 'alt':
        return lines(
          imgs.map(
            (img) =>
              (!img.hasAttribute('alt') ? 'Missing' : img.alt || 'Empty (decorative?)') +
              ' · ' +
              img.src.slice(0, 160),
          ),
        );
      case 'canonical':
        return txt(
          doc.querySelector<HTMLLinkElement>('link[rel~="canonical"]')?.href ||
            'No canonical URL declared.',
        );
      case 'speed': {
        const old = media.map((m) => m.playbackRate);
        media.forEach((m) => (m.playbackRate = Number(value || 1.5)));
        return save(
          () => media.forEach((m, i) => (m.playbackRate = old[i]!)),
          'Speed set to ' + (value || 1.5) + '×',
        );
      }
      case 'pip':
        if (doc.pictureInPictureElement) await doc.exitPictureInPicture();
        else await first().requestPictureInPicture();
        return txt('Picture-in-picture updated');
      case 'frame': {
        const v = first();
        if (!v.videoWidth) throw Error('Start playing a video first.');
        const canvas = doc.createElement('canvas');
        canvas.width = v.videoWidth;
        canvas.height = v.videoHeight;
        canvas.getContext('2d')!.drawImage(v, 0, 0);
        return { text: 'Frame captured', png: canvas.toDataURL('image/png') };
      }
      case 'loop': {
        const videos = [...doc.querySelectorAll('video')],
          old = videos.map((v) => v.loop);
        videos.forEach((v) => (v.loop = !v.loop));
        return save(() => videos.forEach((v, i) => (v.loop = old[i]!)), 'Loop toggled');
      }
      case 'gallery': {
        const dialog = doc.createElement('dialog');
        dialog.style.cssText =
          'width:88vw;max-height:84vh;overflow:auto;border:0;border-radius:14px;padding:20px';
        const btn = doc.createElement('button');
        btn.textContent = 'Close gallery';
        btn.onclick = () => dialog.close();
        dialog.append(btn, doc.createElement('hr'));
        for (const img of imgs) {
          if (!img.complete || !img.naturalWidth) continue;
          const c = doc.createElement('canvas');
          c.width = Math.min(img.naturalWidth, 400);
          c.height = Math.min(600, (c.width * img.naturalHeight) / img.naturalWidth);
          c.style.cssText = 'max-width:100%;margin:5px;vertical-align:middle';
          c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
          dialog.append(c);
        }
        dialog.onclose = () => {
          dialog.remove();
          delete undo[key];
        };
        body.append(dialog);
        dialog.showModal();
        return save(() => dialog.close(), 'Image gallery open');
      }
      case 'media':
        return lines(
          media.map(
            (m) =>
              m.localName +
              ' · ' +
              (m.paused ? 'Paused' : 'Playing') +
              ' · ' +
              m.playbackRate +
              '× · ' +
              (Number.isFinite(m.duration) ? Math.round(m.duration) + 's' : 'Duration unknown') +
              (m instanceof HTMLVideoElement ? ' · ' + m.videoWidth + '×' + m.videoHeight : ''),
          ),
        );
      default:
        throw Error('Unknown action.');
    }
  } catch (e) {
    return { text: '', error: e instanceof Error ? e.message : String(e) };
  }
}
