
import { auth, db } from "./shared.js";

import {
  ref,
  set,
  remove,
  onValue
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";

import {
  onIdTokenChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  let account = null;
  let pairId = "";
  let pair = null;

  let privateEvents = {};
  let privateReady = false;
  let pairReady = false;
  let connected = false;
  let busy = false;

  let generation = 0;
  let pairGeneration = 0;

  let listeners = [];
  let stopPair = null;

  let ownName = "自分";
  let eventMap = new Map();

  const style = document.createElement("style");

  style.textContent = `
    #syncStatus {
      font-size: 12px;
      padding: 10px 14px;
      margin-bottom: 10px;
      border-radius: 12px;
      background: var(--card);
      color: var(--muted);
      overflow-wrap: anywhere;
    }

    #visibilityArea {
      margin: 12px 0;
    }

    #visibilityArea select {
      width: 100%;
    }

    #syncNotice {
      font-size: 12px;
      line-height: 1.7;
      color: var(--muted);
    }
  `;

  document.head.append(style);

  const status = document.createElement("div");

  status.id = "syncStatus";
  status.textContent = "接続確認中...";

  $("calendarPage").prepend(status);

  const visibility = document.createElement("div");

  visibility.id = "visibilityArea";

  visibility.innerHTML = `
    <label for="eventVisibility">
      公開範囲
    </label>

    <select id="eventVisibility">
      <option value="shared">
        共有する
      </option>

      <option value="private">
        自分だけ（非公開）
      </option>
    </select>

    <p id="syncNotice"></p>
  `;

  $("eventOwner").after(visibility);

  function verified() {
    return !!account &&
      account.emailVerified &&
      auth.currentUser?.uid === account.uid;
  }

  function member() {
    return verified() &&
      !!pair &&
      !!pairId &&
      (
        pair.owner === account.uid ||
        pair.partner === account.uid
      );
  }

  function ready() {
    return verified() &&
      privateReady &&
      pairReady;
  }

  function writable() {
    return ready() &&
      connected &&
      !busy;
  }

  function validPairId(id) {
    return typeof id === "string" &&
      /^[a-f0-9]{64}$/.test(id);
  }

  function validKey(id) {
    return typeof id === "string" &&
      /^[a-zA-Z0-9_-]{1,100}$/.test(id);
  }

  function cleanName(name, fallback) {
    if (typeof name !== "string") {
      return fallback;
    }

    return name.trim().slice(0, 30) ||
      fallback;
  }

  function partnerUid() {

    if (!member()) return "";

    return pair.owner === account.uid
      ? pair.partner || ""
      : pair.owner || "";

  }

  function showStatus(text) {

    if (text) {
      status.textContent = text;
      return;
    }

    if (!verified()) {

      status.textContent =
        "予定を表示するにはログインとメール認証が必要です。";

    } else if (!connected) {

      status.textContent =
        "オフライン・再接続待ち";

    } else if (!ready()) {

      status.textContent =
        "予定を読み込み中...";

    } else if (member()) {

      status.textContent = pair.partner
        ? "● 共有カレンダー接続中"
        : "● 接続中・相手の参加待ち";

    } else {

      status.textContent =
        "● 接続中・非公開予定のみ利用可能";

    }

    $("addButton").disabled =
      !writable();

  }

  function safeEvent(raw, id, scope) {

    if (!raw ||
        typeof raw !== "object" ||
        !validKey(id)) {
      return null;
    }

    let owner = "mine";

    if (scope === "shared") {

      if (raw.owner === "both") {

        owner = "both";

      } else if (
        raw.owner === "owner" ||
        raw.owner === "partner"
      ) {

        const role = pair.owner === account.uid
          ? "owner"
          : "partner";

        owner = raw.owner === role
          ? "mine"
          : "partner";

      } else {
        return null;
      }

    }

    const item = {
      id: scope + "_" + id,
      title: raw.title,
      date: raw.date,
      owner,
      allDay: raw.allDay,
      start: raw.start,
      end: raw.end,
      place: raw.place,
      memo: raw.memo
    };

    const test = fresh();

    test.events = [item];

    if (!validState(test)) {
      return null;
    }

    eventMap.set(item.id, {
      id,
      scope,
      item
    });

    return item;

  }

  function refresh() {

    eventMap = new Map();

    const next = fresh();

    if (verified()) {

      next.names.mine = cleanName(
        member()
          ? pair.profiles?.[account.uid]?.name
            || ownName
          : ownName,
        "自分"
      );

      const other = partnerUid();

      next.names.partner = cleanName(
        other
          ? pair?.profiles?.[other]?.name
          : "",
        "相手"
      );

    }

    if (ready()) {

      for (const [id, raw] of Object.entries(
        privateEvents || {}
      )) {

        const item = safeEvent(
          raw, id, "private"
        );

        if (item) next.events.push(item);

      }

      if (member()) {

        for (const [id, raw] of Object.entries(
          pair.events || {}
        )) {

          const item = safeEvent(
            raw, id, "shared"
          );

          if (item) next.events.push(item);

        }

      }

    }

    // 共有データを端末内の旧保存領域に書き込まない
    state = next;

    render();

    $("myName").disabled = !ready();
    $("partnerName").disabled = true;

    showStatus();

  }

  function clearListeners() {

    listeners.forEach(stop => stop());
    listeners = [];

    if (stopPair) {
      stopPair();
      stopPair = null;
    }

    pairGeneration++;

  }

  function listenPair(id, current) {

    if (stopPair) {
      stopPair();
      stopPair = null;
    }

    const revision = ++pairGeneration;

    pair = null;
    pairId = validPairId(id) ? id : "";

    pairReady = !pairId;

    closeEditor();
    refresh();

    if (!pairId) return;

    stopPair = onValue(

      ref(db, "pairs/" + pairId),

      snapshot => {

        if (current !== generation ||
            revision !== pairGeneration) {
          return;
        }

        const data = snapshot.val();

        if (!data ||
            (
              data.owner !== account?.uid &&
              data.partner !== account?.uid
            )) {

          pair = null;
          pairReady = false;

          refresh();

          showStatus(
            "共有カレンダーへのアクセス権がありません。"
          );

          return;

        }

        pair = data;
        pairReady = true;

        refresh();

      },

      error => {

        if (current !== generation ||
            revision !== pairGeneration) {
          return;
        }

        pair = null;
        pairReady = false;

        refresh();

        showStatus(
          "共有予定の取得に失敗しました。" +
          (error.code || "")
        );

      }

    );

  }

  onValue(

    ref(db, ".info/connected"),

    snapshot => {

      connected = snapshot.val() === true;

      showStatus();

    }

  );

  onIdTokenChanged(auth, user => {

    if (account &&
        user &&
        account.uid === user.uid &&
        privateReady &&
        user.emailVerified) {

      account = user;
      refresh();
      return;

    }

    generation++;

    const current = generation;

    clearListeners();

    closeEditor();

    account = user;

    pairId = "";
    pair = null;

    privateEvents = {};
    privateReady = false;
    pairReady = false;

    ownName = "自分";

    refresh();

    if (!verified()) return;

    listeners.push(

      onValue(

        ref(
          db,
          "privateEvents/" + user.uid
        ),

        snapshot => {

          if (current !== generation) return;

          privateEvents = snapshot.val() || {};

          privateReady = true;

          refresh();

        },

        error => {

          if (current !== generation) return;

          privateEvents = {};
          privateReady = false;

          refresh();

          showStatus(
            "非公開予定の取得に失敗しました。" +
            (error.code || "")
          );

        }

      )

    );

    listeners.push(

      onValue(

        ref(
          db,
          "users/" + user.uid
        ),

        snapshot => {

          if (current !== generation) return;

          const data = snapshot.val() || {};

          ownName = cleanName(
            data.name,
            "自分"
          );

          const id = validPairId(data.pairId)
            ? data.pairId
            : "";

          if (id !== pairId ||
              !pairReady) {

            listenPair(id, current);

          } else {

            refresh();

          }

        },

        error => {

          if (current !== generation) return;

          pairReady = false;

          refresh();

          showStatus(
            "アカウント情報の取得に失敗しました。" +
            (error.code || "")
          );

        }

      )

    );

  });

  function updateVisibility() {

    const scope = $("eventVisibility").value;

    const isPrivate = scope === "private";

    $("eventOwner").disabled = isPrivate;

    if (isPrivate) {

      $("eventOwner").value = "mine";

      $("syncNotice").textContent =
        "この予定は相手には表示されません。";

    } else {

      $("syncNotice").textContent =
        "この予定は共有相手にも表示されます。";

    }

  }

  $("eventVisibility").addEventListener(
    "change",
    updateVisibility
  );

  const originalOpenEditor = window.openEditor;

  window.openEditor = function(id = null) {

    if (!writable()) {

      alert(
        "ログイン状態とインターネット接続を確認してください。"
      );

      return;

    }

    const record = id
      ? eventMap.get(id)
      : null;

    if (id && !record) {

      alert("予定が見つかりません。");

      return;

    }

    originalOpenEditor(id);

    $("eventVisibility").value =
      record?.scope ||
      (member() ? "shared" : "private");

    $("eventVisibility")
      .querySelector('option[value="shared"]')
      .disabled = !member();

    // 編集時は公開範囲を固定
    $("eventVisibility").disabled =
      !!record;

    updateVisibility();

    if (record) {

      $("syncNotice").textContent +=
        " 公開範囲は登録後に変更できません。";

    }

  };

  function eventPath(scope, id) {

    if (!validKey(id)) {
      throw new Error("予定IDが不正です。");
    }

    if (scope === "private") {

      return "privateEvents/" +
        account.uid + "/" + id;

    }

    if (scope === "shared" && member()) {

      return "pairs/" +
        pairId + "/events/" + id;

    }

    throw new Error(
      "共有カレンダーに参加していません。"
    );

  }

  function cloudOwner(value, scope) {

    if (scope === "private") {
      return "mine";
    }

    if (value === "both") {
      return "both";
    }

    const myRole =
      pair.owner === account.uid
        ? "owner"
        : "partner";

    if (value === "mine") {
      return myRole;
    }

    return myRole === "owner"
      ? "partner"
      : "owner";

  }

  async function perform(action) {

    if (!writable()) {

      alert(
        "接続状態を確認してから操作してください。"
      );

      return;

    }

    busy = true;

    const current = generation;

    showStatus("保存中...");

    try {

      await action(current);

    } catch (error) {

      if (current === generation) {

        alert(
          "保存できませんでした。" +
          (error.code || error.message || "")
        );

      }

    } finally {

      busy = false;
      showStatus();

    }

  }

  // 従来の端末内保存処理より先に実行
  $("eventForm").addEventListener(

    "submit",

    event => {

      event.preventDefault();
      event.stopImmediatePropagation();

      if (!writable()) {

        alert("現在は保存できません。");
        return;

      }

      const record = editingId
        ? eventMap.get(editingId)
        : null;

      if (editingId && !record) {

        alert(
          "この予定は既に削除されています。"
        );

        closeEditor();

        return;

      }

      const scope = record?.scope ||
        $("eventVisibility").value;

      if (scope === "shared" && !member()) {

        alert(
          "共有カレンダーに参加してください。"
        );

        return;

      }

      const allDay = $("allDay").checked;

      const data = {

        title: $("eventTitle").value.trim(),

        owner: scope === "private"
          ? "mine"
          : $("eventOwner").value,

        date: $("eventDate").value,

        allDay,

        start: allDay
          ? ""
          : $("startTime").value,

        end: allDay
          ? ""
          : $("endTime").value,

        place: $("eventPlace").value.trim(),

        memo: $("eventMemo").value.trim()

      };

      const id = record?.id ||
        crypto.randomUUID();

      const test = fresh();

      test.events = [
        { ...data, id }
      ];

      if (!validState(test)) {

        alert(
          "予定名・日付・時間などの入力内容を確認してください。"
        );

        return;

      }

      const path = eventPath(scope, id);

      const payload = {

        ...data,

        owner: cloudOwner(
          data.owner,
          scope
        ),

        updatedAt: Date.now(),

        updatedBy: account.uid

      };

      perform(async current => {

        await set(
          ref(db, path),
          payload
        );

        if (current !== generation) return;

        selectedDate = data.date;

        cursor = new Date(
          data.date + "T12:00:00"
        );

        cursor.setDate(1);

        closeEditor();

        refresh();

        showPage("calendarPage");

      });

    },

    true

  );

  window.deleteEvent = function() {

    if (!writable() || !editingId) {
      return;
    }

    const record = eventMap.get(editingId);

    if (!record) {

      closeEditor();
      return;

    }

    if (!confirm(
      "この予定を削除しますか？"
    )) {
      return;
    }

    const path = eventPath(
      record.scope,
      record.id
    );

    perform(async current => {

      await remove(
        ref(db, path)
      );

      if (current !== generation) return;

      closeEditor();
      refresh();

    });

  };

  window.saveNames = function() {

    if (!writable()) {

      alert("接続状態を確認してください。");

      return;

    }

    const name = cleanName(
      $("myName").value,
      "自分"
    );

    const uid = account.uid;

    const profilePath = member()
      ? "pairs/" + pairId +
        "/profiles/" + uid + "/name"
      : "";

    perform(async current => {

      await set(
        ref(db, "users/" + uid + "/name"),
        name
      );

      if (current !== generation) return;

      if (profilePath) {

        await set(
          ref(db, profilePath),
          name
        );

      }

      if (current !== generation) return;

      alert("名前を保存しました。");

    });

  };

  // 旧バックアップ機能による
  // 共有データの意図しない上書きを防止
  window.backup = function() {

    alert(
      "共有モードのバックアップ機能は準備中です。"
    );

  };

  window.restore = function(event) {

    if (event?.target) {
      event.target.value = "";
    }

    alert(
      "共有モードの復元機能は準備中です。"
    );

  };

  $("restoreFile").addEventListener(

    "change",

    event => {

      event.stopImmediatePropagation();

      event.target.value = "";

      alert(
        "共有モードの復元機能は準備中です。"
      );

    },

    true

  );

  // 非公開予定に鍵マークを付ける
  const originalRenderRows =
    window.renderEventRows;

  window.renderEventRows = function(
    root, events, showDate
  ) {

    const display = events.map(item => {

      const record = eventMap.get(item.id);

      if (record?.scope !== "private") {
        return item;
      }

      return {

        ...item,

        title: "🔒 " + item.title

      };

    });

    originalRenderRows(
      root,
      display,
      showDate
    );

  };

  // カレンダーの非公開予定にも鍵を表示
  const originalRenderCalendar =
    window.renderCalendar;

  window.renderCalendar = function() {

    const original = state.events;

    try {

      state.events = original.map(item => {

        const record = eventMap.get(item.id);

        return record?.scope === "private"

          ? {
              ...item,
              title: "🔒 " + item.title
            }

          : item;

      });

      originalRenderCalendar();

    } finally {

      state.events = original;

    }

  };

  // 認証前は旧端末内データを表示しない
  state = fresh();

  render();

  showStatus();

})();
