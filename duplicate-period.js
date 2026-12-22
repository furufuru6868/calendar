
(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const period = window.CalendarPeriod;

  if (!period) {
    throw new Error("期間機能が読み込まれていません。");
  }

  function duration(item) {
    const start = Date.parse(
      item.date + "T00:00:00Z"
    );

    const end = Date.parse(
      period.getEnd(item) + "T00:00:00Z"
    );

    return Math.max(
      0,
      Math.round((end - start) / 86400000)
    );
  }

  function addDays(date, days) {
    const d = new Date(
      date + "T00:00:00Z"
    );

    d.setUTCDate(
      d.getUTCDate() + days
    );

    return d.toISOString().slice(0,10);
  }

  function applyPeriod(item) {
    const start = $("eventDate").value;

    if (!validDate(start)) return;

    const end = addDays(
      start,
      duration(item)
    );

    period.setDates(start,end);
  }

  const duplicateButton =
    $("duplicateButton");

  const previousDuplicate =
    duplicateButton.onclick;

  duplicateButton.onclick = function(event) {
    const source = state.events.find(
      item => item.id === editingId
    );

    if (!source) return;

    previousDuplicate.call(this,event);

    if ($("editor").hidden ||
        editingId !== null) return;

    applyPeriod(source);
  };

  function historyCandidates() {
    const query = $("eventTitle")
      .value.trim().toLowerCase();

    const now = today();

    const candidates = state.events
      .filter(item =>
        item.date <= now &&
        (!query ||
         item.title.toLowerCase().includes(query))
      )
      .sort((a,b) =>
        b.date.localeCompare(a.date)
      );

    const seen = new Set();
    const results = [];

    for (const item of candidates) {
      const key = JSON.stringify([
        item.title,
        item.owner,
        item.allDay,
        item.start,
        item.end,
        item.place,
        item.memo,
        item.id.startsWith("private_")
          ? "private" : "shared"
      ]);

      if (seen.has(key)) continue;

      seen.add(key);
      results.push(item);

      if (results.length >= 8) break;
    }

    return results;
  }

  $("historyList").addEventListener(
    "click",
    event => {
      const button = event.target.closest(
        ".history-item"
      );

      if (!button) return;

      const buttons = Array.from(
        $("historyList").querySelectorAll(
          ".history-item"
        )
      );

      const index = buttons.indexOf(button);

      const source = historyCandidates()[index];

      if (!source) return;

      const originalDate = $("eventDate").value;

      queueMicrotask(() => {
        if ($("editor").hidden ||
            editingId !== null) return;

        if ($("eventDate").value !== originalDate) {
          return;
        }

        if ($("eventTitle").value !== source.title) {
          return;
        }

        if (!$("historyList").hidden) return;

        applyPeriod(source);
      });
    },
    true
  );

  const version = document.querySelector(
    "header div small"
  );

  if (version) {
    version.textContent = "Ver.0.5.0";
  }

  window.CalendarSyncV050?.refresh();

})();
