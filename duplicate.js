
(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const style = document.createElement("style");

  style.textContent = `
    #historyArea {
      margin: 8px 0 15px;
    }

    #historyArea[hidden],
    #historyList[hidden],
    #duplicateButton[hidden] {
      display: none !important;
    }

    #historyToggle {
      width: 100%;
      padding: 11px 12px;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--bg);
      color: var(--text);
      font-size: 13px;
      text-align: left;
    }

    #historyList {
      display: grid;
      gap: 6px;
      margin-top: 8px;
      max-height: 240px;
      overflow-y: auto;
    }

    .history-item {
      width: 100%;
      padding: 10px 12px;
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 10px;
      color: var(--text);
      text-align: left;
    }

    .history-title {
      display: block;
      font-size: 14px;
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    .history-detail {
      display: block;
      font-size: 11px;
      color: var(--muted);
      margin-top: 5px;
    }

    #historyEmpty {
      font-size: 12px;
      color: var(--muted);
      padding: 10px;
    }

    #duplicateButton {
      width: 100%;
      margin-top: 10px;
      padding: 12px;
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--line);
      border-radius: 12px;
      font-size: 14px;
    }
  `;

  document.head.append(style);

  // 過去の予定候補

  const historyArea = document.createElement("div");

  historyArea.id = "historyArea";
  historyArea.hidden = true;

  historyArea.innerHTML = `
    <button type="button" id="historyToggle"
      aria-expanded="false">
      過去の予定から選ぶ　⌄
    </button>

    <div id="historyList" hidden></div>
  `;

  $("eventTitle").after(historyArea);

  const historyToggle = $("historyToggle");
  const historyList = $("historyList");

  // 複製ボタン

  const duplicateButton =
    document.createElement("button");

  duplicateButton.id = "duplicateButton";
  duplicateButton.type = "button";
  duplicateButton.textContent = "この予定を複製する";
  duplicateButton.hidden = true;

  $("deleteButton").before(duplicateButton);

  let currentId = null;

  function toast(message) {
    window.calendarToast?.(message);
  }

  function formatHistoryDate(value) {
    const date = new Date(value + "T12:00:00");

    if (Number.isNaN(date.getTime())) {
      return value;
    }

    const weekdays = [
      "日","月","火","水","木","金","土"
    ];

    return (
      date.getFullYear() + "/" +
      (date.getMonth() + 1) + "/" +
      date.getDate() +
      "（" + weekdays[date.getDay()] + "）"
    );
  }

  function getScope(item) {
    return item.id.startsWith("private_")
      ? "private"
      : "shared";
  }

  function setExpanded(expanded) {
    historyList.hidden = !expanded;

    historyToggle.textContent = expanded
      ? "過去の予定から選ぶ　⌃"
      : "過去の予定から選ぶ　⌄";

    historyToggle.setAttribute(
      "aria-expanded",
      String(expanded)
    );
  }

  function applyTemplate(item) {
    const visibility = $("eventVisibility");

    if (!visibility) return false;

    const scope = getScope(item);

    const option = visibility.querySelector(
      `option[value="${scope}"]`
    );

    if (!option || option.disabled) {
      alert("この予定の公開範囲は現在利用できません。");
      return false;
    }

    $("eventTitle").value = item.title;
    $("allDay").checked = item.allDay;

    $("startTime").value =
      item.start || "10:00";

    $("endTime").value =
      item.end || "11:00";

    $("eventPlace").value =
      item.place || "";

    $("eventMemo").value =
      item.memo || "";

    visibility.value = scope;

    visibility.dispatchEvent(
      new Event("change", { bubbles: true })
    );

    $("eventOwner").value =
      scope === "private"
        ? "mine"
        : item.owner;

    $("allDay").dispatchEvent(
      new Event("change", { bubbles: true })
    );

    toggleTime();

    setExpanded(false);

    return true;
  }

  function renderHistory() {
    historyList.replaceChildren();

    const query = $("eventTitle")
      .value.trim().toLowerCase();

    const now = today();

    const candidates = state.events
      .filter(item => {
        return item.date <= now &&
          item.id !== currentId &&
          (!query ||
           item.title.toLowerCase().includes(query));
      })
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
        getScope(item)
      ]);

      if (seen.has(key)) continue;

      seen.add(key);
      results.push(item);

      if (results.length >= 8) break;
    }

    if (!results.length) {
      const empty = document.createElement("div");

      empty.id = "historyEmpty";
      empty.textContent = "該当する過去の予定がありません。";

      historyList.append(empty);
      return;
    }

    results.forEach(item => {
      const button = document.createElement("button");

      button.type = "button";
      button.className = "history-item";

      const title = document.createElement("span");

      title.className = "history-title";

      title.textContent =
        (getScope(item) === "private" ? "🔒 " : "") +
        item.title;

      const detail = document.createElement("span");

      detail.className = "history-detail";

      const time = item.allDay
        ? "終日"
        : item.start + "〜" + item.end;

      detail.textContent =
        formatHistoryDate(item.date) +
        "・" + time +
        "・" + ownerName(item.owner);

      button.append(title,detail);

      button.onclick = () => {
        const latest = state.events.find(
          event => event.id === item.id
        );

        if (!latest) {
          renderHistory();
          return;
        }

        if (applyTemplate(latest)) {
          toast("過去の予定を入力しました");
        }
      };

      historyList.append(button);
    });
  }

  historyToggle.onclick = () => {
    const expanded = historyList.hidden;

    setExpanded(expanded);

    if (expanded) renderHistory();
  };

  $("eventTitle").addEventListener("input", () => {
    if (currentId || historyArea.hidden) return;

    const query = $("eventTitle").value.trim();

    if (query) {
      setExpanded(true);
      renderHistory();
    } else {
      setExpanded(false);
    }
  });

  // 既存の予定編集画面と連携

  const previousOpenEditor = window.openEditor;
  const previousCloseEditor = window.closeEditor;

  window.openEditor = function(id = null) {
    previousOpenEditor(id);

    if ($("editor").hidden) return;

    currentId = id;

    historyArea.hidden = !!id;
    duplicateButton.hidden = !id;

    historyList.replaceChildren();
    setExpanded(false);
  };

  window.closeEditor = function() {
    currentId = null;
    historyArea.hidden = true;
    duplicateButton.hidden = true;

    historyList.replaceChildren();
    setExpanded(false);

    previousCloseEditor();
  };

  // 既存の予定を新規予定として複製

  duplicateButton.onclick = () => {
    if (!currentId) return;

    const source = state.events.find(
      item => item.id === currentId
    );

    if (!source) {
      alert("元の予定が見つかりません。");
      return;
    }

    const template = { ...source };

    const targetDate = $("eventDate").value;

    window.closeEditor();
    window.openEditor();

    if ($("editor").hidden) return;

    // 元の予定を上書きしないための確認

    if (editingId !== null) {
      window.closeEditor();
      alert("複製画面を開けませんでした。");
      return;
    }

    if (!applyTemplate(template)) {
      window.closeEditor();
      return;
    }

    $("eventDate").value = targetDate;

    $("editorTitle").textContent = "予定を複製";

    duplicateButton.hidden = true;

    toast("複製しました。日付を選んで保存してください");
  };

  const version = document.querySelector(
    "header div small"
  );

  if (version) {
    version.textContent = "Ver.0.4.0";
  }

})();
