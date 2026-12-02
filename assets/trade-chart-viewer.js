// Viewer for private, signed review images. Cropping is entirely local and never rewrites a file.
const MAX_ZOOM = 5;
const quadrants = ['Superior esquerdo', 'Superior direito', 'Inferior esquerdo', 'Inferior direito'];
const allowedUrl = value => { try { const url = new URL(value); return url.protocol === 'https:' ? url.href : ''; } catch { return ''; } };
export function chartEntries(review) {
  const entries = Array.isArray(review.chart_images) ? review.chart_images : [];
  const valid = entries.length > 0 && entries.length <= 4 && entries[0]?.path === review.image_path &&
    entries.every(entry => typeof entry?.path === 'string' && entry.path.trim() && typeof entry.label === 'string');
  return valid ? entries.map((entry, i) => ({path: entry.path, label: entry.label.trim() || 'Gráfico ' + (i + 1)}))
    : review.image_path ? [{path: review.image_path, label: 'Imagem original'}] : [];
}
export function chartCrop(width, height, index) {
  if (index < 0) return {x: 0, y: 0, width, height};
  const left = Math.floor(width / 2), top = Math.floor(height / 2);
  const x = index % 2 ? left : 0, y = index >= 2 ? top : 0;
  return {x, y, width: index % 2 ? width - left : left, height: index >= 2 ? height - top : top};
}
export function mountTradeChartViewer(host, {review, signedImage, dialog}) {
  const entries = chartEntries(review);
  let destroyed = false, active = -1, split = false, zoom = 1, full = false, renderId = 0;
  if (entries.length > 1 && matchMedia('(max-width: 640px)').matches) active = 0;
  const sources = new Map();
  const load = entry => {
    if (!sources.has(entry.path)) {
      sources.set(entry.path, Promise.resolve(signedImage(entry.path)).then(value => {
        const url = allowedUrl(value);
        if (!url) throw new Error('Imagem indisponível');
        return new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve({url, width: img.naturalWidth, height: img.naturalHeight});
          img.onerror = reject;
          img.src = url;
        });
      }));
    }
    return sources.get(entry.path);
  };
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const root = el('section', 'trade-chart-viewer');
  root.setAttribute('aria-label', 'Visualizador dos gráficos');
  const toolbar = el('div', 'trade-chart-toolbar');
  const tabs = el('div', 'trade-chart-tabs');
  tabs.setAttribute('aria-label', 'Selecionar gráfico');
  const controls = el('div', 'trade-chart-controls');
  const stage = el('div', 'trade-chart-stage');
  stage.tabIndex = 0;
  stage.setAttribute('aria-label', 'Área do gráfico; use os controles para ampliar');
  const frame = el('div', 'trade-chart-frame');
  const content = el('div', 'trade-chart-content');
  const picture = el('img', 'trade-chart-picture');
  picture.alt = 'Gráfico da revisão: ' + review.titulo;
  picture.draggable = false;
  content.append(picture); frame.append(content); stage.append(frame);
  const gallery = el('div', 'trade-chart-gallery');
  const hint = el('p', 'trade-chart-hint');
  const status = el('span', 'trade-chart-status');
  status.setAttribute('aria-live', 'polite');
  const button = (parent, text, action, title) => {
    const b = el('button', 'trade-chart-button', text); b.type = 'button';
    if (title) b.setAttribute('aria-label', title);
    b.addEventListener('click', action); parent.append(b); return b;
  };
  const overview = button(tabs, 'Visão geral', () => select(-1));
  const splitButton = entries.length === 1 ? button(tabs, 'Dividir em 4', () => {
    split = !split; select(split ? 0 : -1);
  }) : null;
  const individualTabs = el('div', 'trade-chart-individual-tabs'); tabs.append(individualTabs);
  const prev = button(controls, '‹', () => step(-1), 'Gráfico anterior');
  const next = button(controls, '›', () => step(1), 'Próximo gráfico');
  const minus = button(controls, '−', () => setZoom(zoom / 1.25), 'Diminuir zoom');
  const reset = button(controls, 'Ajustar', () => setZoom(1), 'Ajustar gráfico à tela');
  const plus = button(controls, '+', () => setZoom(zoom * 1.25), 'Aumentar zoom');
  const fullscreen = button(controls, 'Tela cheia', () => toggleFull(!full));
  fullscreen.setAttribute('aria-pressed', 'false');
  controls.append(status);
  toolbar.append(tabs, controls); root.append(toolbar, stage, gallery, hint); host.replaceChildren(root);
  let asset = null, crop = null;
  const resize = () => {
    if (!asset || !crop || stage.hidden) return;
    const fit = Math.min(stage.clientWidth / crop.width, stage.clientHeight / crop.height);
    const scale = Math.max(.001, fit * zoom);
    const w = crop.width * scale, h = crop.height * scale;
    frame.style.width = Math.max(w, stage.clientWidth) + 'px';
    frame.style.height = Math.max(h, stage.clientHeight) + 'px';
    content.style.width = w + 'px'; content.style.height = h + 'px';
    content.style.left = Math.max(0, (stage.clientWidth - w) / 2) + 'px';
    content.style.top = Math.max(0, (stage.clientHeight - h) / 2) + 'px';
    picture.style.width = asset.width * scale + 'px'; picture.style.height = asset.height * scale + 'px';
    picture.style.left = -crop.x * scale + 'px'; picture.style.top = -crop.y * scale + 'px';
  };
  const observer = new ResizeObserver(resize); observer.observe(stage);
  const maxIndex = () => entries.length > 1 ? entries.length - 1 : split ? 3 : -1;
  function updateControls() {
    overview.setAttribute('aria-pressed', String(active < 0));
    if (splitButton) {
      splitButton.textContent = split ? 'Não dividir' : 'Dividir em 4';
      splitButton.setAttribute('aria-pressed', String(split));
    }
    [...individualTabs.children].forEach((b, i) => b.setAttribute('aria-pressed', String(active === i)));
    prev.disabled = active <= 0;
    next.disabled = active >= maxIndex();
    const isGallery = entries.length > 1 && active < 0;
    minus.disabled = isGallery || zoom <= 1;
    plus.disabled = isGallery || zoom >= MAX_ZOOM;
    reset.disabled = isGallery || zoom === 1;
    status.textContent = isGallery ? entries.length + ' gráficos' : Math.round(zoom * 100) + '%';
    stage.classList.toggle('is-pannable', zoom > 1);
    hint.textContent = isGallery ? 'Selecione um gráfico para estudar em tamanho maior.' : 'Use + e − para ampliar. Arraste para mover; no celular, use dois dedos para zoom.';
  }
  function setZoom(value, atX = stage.clientWidth / 2, atY = stage.clientHeight / 2) {
    if (!asset || stage.hidden) return;
    const oldW = frame.offsetWidth, oldH = frame.offsetHeight;
    const x = (stage.scrollLeft + atX - content.offsetLeft) / Math.max(1, content.offsetWidth);
    const y = (stage.scrollTop + atY - content.offsetTop) / Math.max(1, content.offsetHeight);
    zoom = Math.max(1, Math.min(MAX_ZOOM, value)); resize();
    if (oldW && oldH) {
      stage.scrollLeft = content.offsetLeft + x * content.offsetWidth - atX;
      stage.scrollTop = content.offsetTop + y * content.offsetHeight - atY;
    }
    updateControls();
  }
  function step(delta) { select(Math.max(0, Math.min(maxIndex(), active + delta))); }
  function toggleFull(value) {
    full = value;
    dialog.classList.toggle('study-chart-fullscreen', full);
    fullscreen.textContent = full ? 'Sair da tela cheia' : 'Tela cheia';
    fullscreen.setAttribute('aria-pressed', String(full));
    requestAnimationFrame(resize);
  }
  const cancel = event => { if (full) { event.preventDefault(); toggleFull(false); } };
  dialog.addEventListener('cancel', cancel);
  async function select(index) {
    active = index; zoom = 1; asset = null; crop = null; const id = ++renderId;
    stage.scrollLeft = stage.scrollTop = 0;
    individualTabs.replaceChildren();
    const labels = entries.length > 1 ? entries.map(e => e.label) : split ? quadrants : [];
    labels.forEach((name, i) => button(individualTabs, name, () => select(i)));
    const isGallery = entries.length > 1 && index < 0;
    stage.hidden = isGallery;
    gallery.hidden = !isGallery;
    gallery.replaceChildren();
    content.hidden = true;
    updateControls();
    if (isGallery) {
      for (const [i, entry] of entries.entries()) {
        const b = button(gallery, '', () => select(i), 'Abrir ' + entry.label);
        b.classList.add('trade-chart-preview');
        const caption = el('span', '', entry.label);
        b.append(caption, el('span', 'trade-chart-loading', 'Carregando…'));
        load(entry).then(data => {
          if (destroyed || id !== renderId) return;
          const img = el('img'); img.src = data.url; img.alt = entry.label; img.draggable = false;
          b.replaceChildren(img, caption);
        }).catch(() => { if (!destroyed && id === renderId) b.lastChild.textContent = 'Imagem indisponível'; });
      }
      return;
    }
    const entry = entries[entries.length > 1 ? Math.max(0, index) : 0];
    if (!entry) { hint.textContent = 'Nenhuma imagem disponível.'; return; }
    hint.textContent = 'Carregando gráfico…';
    try {
      const data = await load(entry);
      if (destroyed || id !== renderId) return;
      asset = data;
      crop = chartCrop(data.width, data.height, entries.length === 1 && split ? index : -1);
      picture.src = data.url; picture.alt = entries.length === 1 && index >= 0 ? quadrants[index] : entry.label;
      content.hidden = false; resize(); updateControls();
    } catch {
      if (!destroyed && id === renderId) hint.textContent = 'Não foi possível carregar a imagem. Feche a revisão e tente novamente.';
    }
  }
  const pointers = new Map();
  let pinchDistance = 0;
  const dist = () => { const [a, b] = [...pointers.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  stage.addEventListener('pointerdown', e => {
    if (!asset || (e.pointerType === 'mouse' && e.button !== 0)) return;
    pointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
    stage.setPointerCapture(e.pointerId); pinchDistance = dist();
  });
  stage.addEventListener('pointermove', e => {
    const old = pointers.get(e.pointerId); if (!old) return;
    pointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (pointers.size === 2) {
      const distance = dist(), [a, b] = [...pointers.values()], rect = stage.getBoundingClientRect();
      if (pinchDistance > 0 && distance > 0) setZoom(zoom * distance / pinchDistance, (a.x+b.x)/2-rect.left, (a.y+b.y)/2-rect.top);
      pinchDistance = distance;
    } else if (zoom > 1) { stage.scrollLeft -= e.clientX - old.x; stage.scrollTop -= e.clientY - old.y; }
  });
  const release = e => { pointers.delete(e.pointerId); pinchDistance = dist(); };
  stage.addEventListener('pointerup', release); stage.addEventListener('pointercancel', release); stage.addEventListener('lostpointercapture', release);
  stage.addEventListener('wheel', e => {
    if (!asset || !(e.ctrlKey || e.metaKey || full)) return;
    e.preventDefault(); const rect = stage.getBoundingClientRect();
    setZoom(zoom * Math.exp(-e.deltaY * .002), e.clientX - rect.left, e.clientY - rect.top);
  }, {passive: false});
  stage.addEventListener('keydown', e => {
    if (['+', '=', '-','0'].includes(e.key)) { e.preventDefault(); setZoom(e.key === '0' ? 1 : zoom * (e.key === '-' ? .8 : 1.25)); }
  });
  select(active);
  return () => { destroyed = true; observer.disconnect(); dialog.removeEventListener('cancel', cancel); toggleFull(false); root.remove(); };
}
