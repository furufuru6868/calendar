
import { auth, db } from "./shared.js";

import {
  ref, set, remove, onValue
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

  function notify(message) {
    if (typeof window.calendarToast === "function") {
      window.calendarToast(message);
    } else {
      alert(message);
    }
  }

  const style = document.createElement("style");

  style.textContent = `
    #syncStatus {
      font-size:12px;
      padding:10px 14px;
      margin-bottom:10px;
      border-radius:12px;
      background:var(--card);
      color:var(--muted);
      overflow-wrap:anywhere;
    }

    #visibilityArea {
      margin:12px 0;
    }

    #visibilityArea select {
      width:100%;
    }

    #syncNotice {
      font-size:12px;
      line-height:1.7;
      color:var(--muted);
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
    <label for="eventVisibility">公開範囲</label>

    <select id="eventVisibility">
      <option value="shared">共有する</option>
      <option value="private">自分だけ（非公開）</option>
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
    return verified() && !!pair && !!pairId &&
      (pair.owner === account.uid ||
       pair.partner === account.uid);
  }

  function ready() {
    return verified() && privateReady && pairReady;
  }

  function writable() {
    return ready() && connected && !busy &&
      !!window.CalendarPeriod &&
      !!$("eventEndDate");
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
    if (typeof name !== "string") return fallback;

    return name.trim().slice(0,30) || fallback;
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

    } else if (!verified()) {
      status.textContent =
        "予定を表示するにはログインとメール認証が必要です。";

    } else if (!connected) {
      status.textContent =
        "オフライン・再接続待ち";

    } else if (!ready()) {
      status.textContent =
        "予定を読み込み中...";

    } else if (!window.CalendarPeriod) {
      status.textContent =
        "期間機能を読み込んでいます...";

    } else if (member()) {
      status.textContent = pair.partner
        ? "● 共有カレンダー接続中"
        : "● 接続中・相手の参加待ち";

    } else {
      status.textContent =
        "● 接続中・非公開予定のみ利用可能";
    }

    $("addButton").disabled = !writable();
  }

  function validPeriod(item) {
    if (!validDate(item.date) ||
        !validDate(item.endDate) ||
        item.endDate < item.date) {
      return false;
    }

    if (!item.allDay) {
      if (!validTime(item.start) ||
          !validTime(item.end)) {
        return false;
      }

      if (item.endDate === item.date &&
          item.end <= item.start) {
        return false;
      }
    }

    const test = fresh();

    const compatible = {
      ...item
    };

    if (!item.allDay &&
        item.endDate > item.date) {
      compatible.start = "00:00";
      compatible.end = "23:59";
    }

    test.events = [compatible];

    return validState(test);
  }

  function safeEvent(raw,id,scope) {
    if (!raw || typeof raw !== "object" ||
        !validKey(id)) return null;

    let owner = "mine";

    if (scope === "shared") {
      if (raw.owner === "both") {
        owner = "both";

      } else if (
        raw.owner === "owner" ||
        raw.owner === "partner"
      ) {
        const role = pair.owner === account.uid
          ? "owner" : "partner";

        owner = raw.owner === role
          ? "mine" : "partner";

      } else {
        return null;
      }
    }

    const item = {
      id: scope + "_" + id,
      title: raw.title,
      date: raw.date,
      endDate: raw.endDate ?? raw.date,
      owner,
      allDay: raw.allDay,
      start: raw.start,
      end: raw.end,
      place: raw.place,
      memo: raw.memo
    };

    if (!validPeriod(item)) return null;

    eventMap.set(item.id,{id,scope,item});

    return item;
  }

  function refresh() {
    eventMap = new Map();

    const next = fresh();

    if (verified()) {
      next.names.mine = cleanName(
        member()
          ? pair.profiles?.[account.uid]?.name || ownName
          : ownName,
        "自分"
      );

      const other = partnerUid();

      next.names.partner = cleanName(
        other ? pair?.profiles?.[other]?.name : "",
        "相手"
      );
    }

    if (ready()) {
      for (const [id,raw] of Object.entries(
        privateEvents || {}
      )) {
        const item = safeEvent(raw,id,"private");

        if (item) next.events.push(item);
      }

      if (member()) {
        for (const [id,raw] of Object.entries(
          pair.events || {}
        )) {
          const item = safeEvent(raw,id,"shared");

          if (item) next.events.push(item);
        }
      }
    }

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

  function listenPair(id,current) {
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
      ref(db,"pairs/" + pairId),

      snapshot => {
        if (current !== generation ||
            revision !== pairGeneration) return;

        const data = snapshot.val();

        if (!data ||
            (data.owner !== account?.uid &&
             data.partner !== account?.uid)) {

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
            revision !== pairGeneration) return;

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
    ref(db,".info/connected"),

    snapshot => {
      connected = snapshot.val() === true;

      showStatus();
    }
  );

  onIdTokenChanged(auth,user => {
    if (account && user &&
        account.uid === user.uid &&
        privateReady && user.emailVerified) {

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
        ref(db,"privateEvents/" + user.uid),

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
        ref(db,"users/" + user.uid),

        snapshot => {
          if (current !== generation) return;

          const data = snapshot.val() || {};

          ownName = cleanName(data.name,"自分");

          const id = validPairId(data.pairId)
            ? data.pairId : "";

          if (id !== pairId || !pairReady) {
            listenPair(id,current);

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
    "change",updateVisibility
  );

  const originalOpenEditor = window.openEditor;

  window.openEditor = function(id = null) {
    if (!writable()) {
      alert(
        "ログイン状態とインターネット接続を確認してください。"
      );

      return;
    }

    const record = id ? eventMap.get(id) : null;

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

    $("eventVisibility").disabled = !!record;

    updateVisibility();

    if (record) {
      $("syncNotice").textContent +=
        " 公開範囲は登録後に変更できません。";
    }
  };

  function eventPath(scope,id) {
    if (!validKey(id)) {
      throw new Error("予定IDが不正です。");
    }

    if (scope === "private") {
      return "privateEvents/" + account.uid + "/" + id;
    }

    if (scope === "shared" && member()) {
      return "pairs/" + pairId + "/events/" + id;
    }

    throw new Error(
      "共有カレンダーに参加していません。"
    );
  }

  function cloudOwner(value,scope) {
    if (scope === "private") return "mine";

    if (value === "both") return "both";

    const myRole = pair.owner === account.uid
      ? "owner" : "partner";

    if (value === "mine") return myRole;

    return myRole === "owner"
      ? "partner" : "owner";
  }

  async function perform(action) {
    if (!writable()) {
      alert("接続状態を確認してから操作してください。");

      return;
    }

    busy = true;

    const current = generation;
    const revision = pairGeneration;

    showStatus("保存中...");

    try {
      await action(() =>
        current === generation &&
        revision === pairGeneration
      );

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
        ? eventMap.get(editingId) : null;

      if (editingId && !record) {
        alert("この予定は既に削除されています。");

        closeEditor();

        return;
      }

      const scope = record?.scope ||
        $("eventVisibility").value;

      if (scope === "shared" && !member()) {
        alert("共有カレンダーに参加してください。");

        return;
      }

      const allDay = $("allDay").checked;

      const data = {
        title: $("eventTitle").value.trim(),

        owner: scope === "private"
          ? "mine" : $("eventOwner").value,

        date: $("eventDate").value,

        endDate: $("eventEndDate").value,

        allDay,

        start: allDay ? "" : $("startTime").value,

        end: allDay ? "" : $("endTime").value,

        place: $("eventPlace").value.trim(),

        memo: $("eventMemo").value.trim()
      };

      if (!validDate(data.date) ||
          !validDate(data.endDate)) {
        alert("開始日と終了日を入力してください。");

        return;
      }

      if (data.endDate < data.date) {
        alert("終了日は開始日以降にしてください。");

        return;
      }

      if (!allDay &&
          data.date === data.endDate &&
          data.end <= data.start) {

        alert("終了時間は開始時間より後にしてください。");

        return;
      }

      const id = record?.id || crypto.randomUUID();

      if (!validPeriod({...data,id})) {
        alert(
          "予定名・日付・時間などの入力内容を確認してください。"
        );

        return;
      }

      const path = eventPath(scope,id);

      const payload = {
        ...data,

        owner: cloudOwner(data.owner,scope),

        updatedAt: Date.now(),

        updatedBy: account.uid
      };

      perform(async isCurrent => {
        await set(ref(db,path),payload);

        if (!isCurrent()) return;

        selectedDate = data.date;

        cursor = new Date(data.date + "T12:00:00");

        cursor.setDate(1);

        closeEditor();

        refresh();

        showPage("calendarPage");

        notify(
          record
            ? "予定を変更しました"
            : "予定を追加しました"
        );
      });
    },

    true
  );

  window.deleteEvent = function() {
    if (!writable() || !editingId) return;

    const record = eventMap.get(editingId);

    if (!record) {
      closeEditor();

      return;
    }

    if (!confirm("この予定を削除しますか？")) return;

    const path = eventPath(record.scope,record.id);

    perform(async isCurrent => {
      await remove(ref(db,path));

      if (!isCurrent()) return;

      closeEditor();

      refresh();

      notify("予定を削除しました");
    });
  };

  window.saveNames = function() {
    if (!writable()) {
      alert("接続状態を確認してください。");

      return;
    }

    const name = cleanName(
      $("myName").value,"自分"
    );

    const uid = account.uid;

    const profilePath = member()
      ? "pairs/" + pairId + "/profiles/" + uid + "/name"
      : "";

    perform(async isCurrent => {
      await set(ref(db,"users/" + uid + "/name"),name);

      if (!isCurrent()) return;

      if (profilePath) {
        await set(ref(db,profilePath),name);
      }

      if (!isCurrent()) return;

      notify("名前を保存しました");
    });
  };

  window.backup = function() {
    alert("共有モードのバックアップ機能は準備中です。");
  };

  window.restore = function(event) {
    if (event?.target) event.target.value = "";

    alert("共有モードの復元機能は準備中です。");
  };

  $("restoreFile").addEventListener(
    "change",

    event => {
      event.stopImmediatePropagation();

      event.target.value = "";

      alert("共有モードの復元機能は準備中です。");
    },

    true
  );

  const originalRenderRows = window.renderEventRows;

  window.renderEventRows = function(root,events,showDate) {
    const display = events.map(item => {
      const record = eventMap.get(item.id);

      if (record?.scope !== "private") return item;

      return {
        ...item,
        title: "🔒 " + item.title
      };
    });

    originalRenderRows(root,display,showDate);
  };

  window.CalendarSyncV050 = {
    refresh
  };

  state = fresh();

  render();

  showStatus();

})();
