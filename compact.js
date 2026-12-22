
(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const start = $("eventDate");
  const end = $("eventEndDate");

  if (!start || !end) return;

  const style = document.createElement("style");

  style.textContent = `
    #compactDateArea {
      display: grid;
      gap: 8px;
      margin: 12px 0;
      min-width: 0;
    }

    .compact-date-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-width: 0;
    }

    .compact-date-row label {
      flex-shrink: 0;
      margin: 0 !important;
      font-size: 13px;
      font-weight: 600;
    }

    .compact-date-field {
      position: relative;
      width: 72%;
      max-width: 240px;
      min-width: 0;
      height: 42px;
      box-sizing: border-box;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--bg);
      color: var(--text);
    }

    .compact-date-field input {
      position: absolute !important;
      inset: 0;
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      height: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
      box-sizing: border-box !important;
      opacity: 0;
      z-index: 2;
      font-size: 16px;
    }

    .compact-date-field .period-label {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0;
      font-size: 14px;
      color: var(--text);
      pointer-events: none;
      white-space: nowrap;
    }

    .compact-date-field:focus-within {
      outline: 2px solid var(--accent);
    }
  `;

  document.head.append(style);

  const startLabel = document.querySelector(
    'label[for="eventDate"]'
  );

  const endLabel = document.querySelector(
    'label[for="eventEndDate"]'
  );

  const startPreview = start.nextElementSibling;
  const endPreview = $("endDatePreview");

  if (!startLabel || !endLabel ||
      !startPreview || !endPreview) return;

  const oldEndArea = end.parentElement;

  const area = document.createElement("div");
  area.id = "compactDateArea";

  startLabel.before(area);

  function makeRow(label,input,preview,text) {
    const row = document.createElement("div");
    row.className = "compact-date-row";

    const field = document.createElement("div");
    field.className = "compact-date-field";

    label.textContent = text;

    field.append(input,preview);
    row.append(label,field);
    area.append(row);
  }

  makeRow(startLabel,start,startPreview,"開始");
  makeRow(endLabel,end,endPreview,"終了");

  if (oldEndArea.children.length === 0) {
    oldEndArea.remove();
  }

  window.CalendarPeriod?.updateDates();

  const version = document.querySelector(
    "header div small"
  );

  if (version) {
    version.textContent = "Ver.0.5.1";
  }

})();
