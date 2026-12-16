/**
 * Универсальная навигация для графика на canvas.
 *  - колесо: зум вокруг курсора
 *  - перетаскивание: панорамирование
 *  - двойной клик: сброс
 *  - клавиши +/-/0: зум/сброс
 *  - перекрестие (координаты + ближайший индекс) сохраняются в cursor
 *
 * Возвращает объект с методами:
 *   - detach(): снять слушатели
 *   - setCursorActive(bool)
 *   - getCursor()
 *   - setCursorInfo({x, y, dataIndex, price})
 */
export function attachChartNav({
  canvas,
  getView,
  getDataLength,
  getDataAt,        // (i) => number (цена в долларах)
  requestRedraw,
  onViewChanged,    // опциональный колбэк после зума/пана
}) {
  const cursor = { active: false, x: 0, y: 0, dataIndex: 0, price: 0 };
  let chartGeom = null;
  let drag = { active: false, startX: 0, startY: 0, startIdx: 0, endIdx: 0, moved: false };

  function setGeom(g) {
    chartGeom = g;
  }

  function onWheel(e) {
    if (!chartGeom) return;
    const view = getView();
    if (!view) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const { pad, plotW } = chartGeom;
    if (x < pad.left || x > pad.left + plotW) return;
    e.preventDefault();

    const visibleCount = chartGeom.endIdx - chartGeom.startIdx + 1;
    const currentPx = plotW / Math.max(1, visibleCount);
    const factor = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    let newPx = Math.max(0.3, Math.min(200, currentPx / factor));
    view.pxPerPoint = newPx;

    const relX = (x - pad.left) / plotW;
    const anchorIdx = chartGeom.startIdx + relX * (visibleCount - 1);
    const newVisibleCount = plotW / newPx;
    let newStart = anchorIdx - relX * (newVisibleCount - 1);
    let newEnd = newStart + newVisibleCount - 1;

    const dataLen = getDataLength();
    if (newEnd >= dataLen - 1) {
      newEnd = dataLen - 1;
      newStart = Math.max(0, newEnd - newVisibleCount + 1);
      view.followRight = true;
    } else {
      view.followRight = false;
    }
    if (newStart < 0) {
      newStart = 0;
      newEnd = Math.min(dataLen - 1, newVisibleCount - 1);
    }
    view.startIdx = newStart;
    view.endIdx = newEnd;
    requestRedraw();
    if (onViewChanged) onViewChanged();
  }

  function onMouseDown(e) {
    const rect = canvas.getBoundingClientRect();
    const view = getView();
    drag.active = true;
    drag.startX = e.clientX - rect.left;
    drag.startY = e.clientY - rect.top;
    drag.startIdx = chartGeom ? chartGeom.startIdx : (view ? view.startIdx : 0);
    drag.endIdx = chartGeom ? chartGeom.endIdx : (view ? (view.endIdx ?? getDataLength() - 1) : getDataLength() - 1);
    drag.moved = false;
    canvas.style.cursor = 'grabbing';
  }

  function onMouseMove(e) {
    // 1) Перетаскивание
    if (drag.active) {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const view = getView();
      const dx = x - drag.startX;
      if (Math.abs(dx) > 2) drag.moved = true;
      if (chartGeom && view) {
        const { plotW, startIdx, endIdx } = chartGeom;
        const visibleCount = endIdx - startIdx + 1;
        const pxPerPoint = plotW / Math.max(1, visibleCount - 1);
        const shiftPoints = -dx / pxPerPoint;
        let newStart = drag.startIdx + shiftPoints;
        let newEnd = drag.endIdx + shiftPoints;
        const dataLen = getDataLength();
        const span = newEnd - newStart;
        if (newStart < 0) { newStart = 0; newEnd = span; }
        if (newEnd > dataLen - 1) { newEnd = dataLen - 1; newStart = dataLen - 1 - span; }
        view.startIdx = newStart;
        view.endIdx = newEnd;
        view.followRight = (newEnd >= dataLen - 1 - 0.01);
        requestRedraw();
        if (onViewChanged) onViewChanged();
      }
      return;
    }

    // 2) Перекрестие
    const rect = canvas.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
    cursor.active = true;
    cursor.x = e.clientX - rect.left;
    cursor.y = e.clientY - rect.top;
    if (chartGeom) {
      const { pad, plotW, plotH, startIdx, endIdx } = chartGeom;
      const cx = Math.max(pad.left, Math.min(pad.left + plotW, cursor.x));
      const cy = Math.max(pad.top, Math.min(pad.top + plotH, cursor.y));
      cursor.x = cx;
      cursor.y = cy;
      const relX = (cx - pad.left) / plotW;
      const idxInWindow = Math.round(relX * (endIdx - startIdx));
      const globalIdx = Math.max(startIdx, Math.min(endIdx, startIdx + idxInWindow));
      cursor.dataIndex = globalIdx;
      cursor.price = getDataAt(globalIdx);
    }
    requestRedraw();
  }

  function onMouseUp() {
    if (drag.active) {
      drag.active = false;
      canvas.style.cursor = 'crosshair';
    }
  }

  function onMouseLeave() {
    if (!drag.active) {
      cursor.active = false;
      requestRedraw();
    }
  }

  function onDblClick() {
    const view = getView();
    if (view) {
      view.pxPerPoint = null;
      view.startIdx = 0;
      view.endIdx = null;
      view.followRight = true;
    }
    requestRedraw();
    if (onViewChanged) onViewChanged();
  }

  function onKeyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const view = getView();
    if (!view) return;
    const dataLen = getDataLength();
    const current = chartGeom ? (chartGeom.endIdx - chartGeom.startIdx + 1) : dataLen;
    const mid = chartGeom ? (chartGeom.startIdx + chartGeom.endIdx) / 2 : dataLen / 2;

    if (e.key === '+' || e.key === '=') {
      zoom(view, 1.25, dataLen, current, mid);
      requestRedraw(); if (onViewChanged) onViewChanged();
    } else if (e.key === '-' || e.key === '_') {
      zoom(view, 1 / 1.25, dataLen, current, mid);
      requestRedraw(); if (onViewChanged) onViewChanged();
    } else if (e.key === '0') {
      view.pxPerPoint = null;
      view.startIdx = 0;
      view.endIdx = null;
      view.followRight = true;
      requestRedraw(); if (onViewChanged) onViewChanged();
    }
  }

  function zoom(view, factor, dataLen, current, mid) {
    const visible = Math.max(5, Math.min(dataLen, current / factor));
    let newStart = mid - visible / 2;
    let newEnd = mid + visible / 2;
    if (newStart < 0) { newStart = 0; newEnd = visible; }
    if (newEnd > dataLen - 1) { newEnd = dataLen - 1; newStart = dataLen - 1 - visible; }
    view.startIdx = Math.max(0, newStart);
    view.endIdx = Math.min(dataLen - 1, newEnd);
    view.followRight = (view.endIdx >= dataLen - 1 - 0.01);
  }

  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('mouseleave', onMouseLeave);
  canvas.addEventListener('dblclick', onDblClick);
  window.addEventListener('keydown', onKeyDown);

  canvas.style.cursor = 'crosshair';

  return {
    setGeom,
    getGeom: () => chartGeom,
    getCursor: () => cursor,
    setCursorActive: (v) => { cursor.active = v; },
    setCursorInfo: (info) => Object.assign(cursor, info),
    detach: () => {
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('mouseleave', onMouseLeave);
      canvas.removeEventListener('dblclick', onDblClick);
      window.removeEventListener('keydown', onKeyDown);
    },
  };
}