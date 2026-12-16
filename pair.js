
import { auth, db } from "./shared.js";

import {
  ref,
  get,
  set,
  remove,
  onValue,
  runTransaction
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";

import {
  onIdTokenChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  let user = null;
  let pairId = "";
  let pairData = null;
  let unsubscribe = null;
  let busy = false;
  let generation = 0;

  const validId = id =>
    typeof id === "string" &&
    /^[a-f0-9]{64}$/.test(id);

  const card = document.createElement("div");

  card.className = "card";
  card.id = "pairCard";

  card.innerHTML = `
    <h2 class="section-title">
      共有カレンダー
    </h2>

    <p id="pairStatus" class="setting-text">
      ログインしてください。
    </p>

    <div id="pairActions" hidden>

      <button id="createPair"
        class="primary-btn">
        共有カレンダーを作成
      </button>

      <label for="inviteInput">
        招待リンク
      </label>

      <input id="inviteInput"
        placeholder="招待リンクを貼り付け">

      <button id="joinPair"
        class="secondary-btn">
        共有カレンダーに参加
      </button>

    </div>

    <div id="pairMember" hidden>

      <p id="pairMembers"
        class="setting-text"></p>

      <button id="copyInvite"
        class="secondary-btn">
        招待リンクをコピー
      </button>

      <button id="shareInvite"
        class="secondary-btn">
        招待リンクを共有
      </button>

    </div>

    <p id="pairMessage"
      class="setting-text"
      role="status"></p>
  `;

  $("authCard").after(card);

  function message(text) {
    $("pairMessage").textContent = text;
  }

  function generateId() {
    return Array.from(
      crypto.getRandomValues(
        new Uint8Array(32)
      ),
      n => n.toString(16).padStart(2, "0")
    ).join("");
  }

  function inviteUrl() {
    const url = new URL(location.href);

    url.search = "";
    url.hash = "invite=" + pairId;

    return url.href;
  }

  function parseInvite(value) {
    const text = value.trim();

    if (validId(text)) return text;

    try {
      const url = new URL(text);

      if (url.origin !== location.origin) {
        return "";
      }

      const id = new URLSearchParams(
        url.hash.slice(1)
      ).get("invite");

      return validId(id) ? id : "";

    } catch {
      return "";
    }
  }

  function verified() {
    return !!user && user.emailVerified;
  }

  function renderPair() {
    $("pairActions").hidden =
      !verified() || !!pairId;

    $("pairMember").hidden =
      !verified() || !pairId;

    if (!user) {
      $("pairStatus").textContent =
        "ログインしてください。";
      return;
    }

    if (!user.emailVerified) {
      $("pairStatus").textContent =
        "メール認証を完了してください。";
      return;
    }

    if (!pairId) {
      $("pairStatus").textContent =
        "共有カレンダーに未参加";
      return;
    }

    if (!pairData) {
      $("pairStatus").textContent =
        "共有データを確認中...";
      return;
    }

    const joined = !!pairData.partner;

    $("pairStatus").textContent =
      joined ? "共有中" : "相手の参加待ち";

    $("pairMembers").textContent =
      joined
        ? "参加人数：2 / 2人"
        : "参加人数：1 / 2人";

    $("copyInvite").hidden = joined;
    $("shareInvite").hidden = joined;
  }

  function clearSubscription() {
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }

    pairData = null;
  }

  function subscribePair(id) {
    clearSubscription();

    const current = generation;

    unsubscribe = onValue(
      ref(db, "pairs/" + id),

      snapshot => {
        if (current !== generation) return;

        const data = snapshot.val();

        if (!data ||
            (data.owner !== user?.uid &&
             data.partner !== user?.uid)) {

          pairData = null;
          message("共有データを確認できません。");
          renderPair();
          return;
        }

        pairData = data;
        renderPair();

      },

      error => {
        if (current !== generation) return;

        pairData = null;

        message(
          "共有データを取得できません。" +
          error.code
        );

        renderPair();
      }
    );
  }

  async function run(action) {
    if (busy || !verified()) return;

    busy = true;

    const current = generation;
    const account = user;

    card.querySelectorAll("button")
      .forEach(b => b.disabled = true);

    message("処理中...");

    try {

      await action(account, current);

    } catch (error) {

      if (current === generation) {
        message(
          "処理できませんでした。" +
          (error.code || error.message || "")
        );
      }

    } finally {

      busy = false;

      card.querySelectorAll("button")
        .forEach(b => b.disabled = false);

      renderPair();
    }
  }

  async function rememberPair(
    id, account, current
  ) {
    if (current !== generation ||
        auth.currentUser?.uid !== account.uid) {
      throw new Error(
        "アカウントが変更されました。"
      );
    }

    // 保存に失敗した場合の復旧用
    localStorage.setItem(
      "calendar_pair_pending_" + account.uid,
      id
    );

    await set(
      ref(db, "users/" + account.uid + "/pairId"),
      id
    );

    if (current !== generation) return;

    localStorage.removeItem(
      "calendar_pair_pending_" + account.uid
    );

    pairId = id;

    subscribePair(id);
    renderPair();
  }

  $("createPair").onclick = () => {

    run(async (account, current) => {

      if (pairId) return;

      const existing = await get(
        ref(db, "users/" + account.uid + "/pairId")
      );

      if (validId(existing.val())) {
        pairId = existing.val();
        subscribePair(pairId);
        message("既存の共有カレンダーを開きました。");
        return;
      }

      if (!confirm(
        "共有カレンダーを作成しますか？"
      )) {
        message("");
        return;
      }

      const id = generateId();

      localStorage.setItem(
        "calendar_pair_pending_" + account.uid,
        id
      );

      await set(
        ref(db, "pairs/" + id + "/owner"),
        account.uid
      );

      await rememberPair(
        id, account, current
      );

      message(
        "作成しました。招待リンクを相手に送ってください。"
      );

    });

  };

  $("joinPair").onclick = () => {

    run(async (account, current) => {

      if (pairId) return;

      const id = parseInvite(
        $("inviteInput").value
      );

      if (!validId(id)) {
        message("正しい招待リンクを入力してください。");
        return;
      }

      const existing = await get(
        ref(db, "users/" + account.uid + "/pairId")
      );

      if (validId(existing.val())) {
        pairId = existing.val();
        subscribePair(pairId);
        message("既に共有カレンダーに参加しています。");
        return;
      }

      if (!confirm(
        "この共有カレンダーに参加しますか？"
      )) {
        message("");
        return;
      }

      localStorage.setItem(
        "calendar_pair_pending_" + account.uid,
        id
      );

      try {

        await set(
          ref(db, "pairs/" + id + "/partner"),
          account.uid
        );

      } catch (error) {

        // 既に参加済みの場合のみ復旧
        const snapshot = await get(
          ref(db, "pairs/" + id)
        );

        const data = snapshot.val();

        if (!data ||
            (data.owner !== account.uid &&
             data.partner !== account.uid)) {
          throw error;
        }
      }

      await rememberPair(
        id, account, current
      );

      $("inviteInput").value = "";

      history.replaceState(
        null, "",
        location.pathname + location.search
      );

      message("共有カレンダーに参加しました。");

    });

  };

  $("copyInvite").onclick = async () => {

    if (!pairId || pairData?.partner) return;

    try {

      await navigator.clipboard.writeText(
        inviteUrl()
      );

      message("招待リンクをコピーしました。");

    } catch {

      prompt("招待リンクをコピーしてください。", inviteUrl());

    }

  };

  $("shareInvite").onclick = async () => {

    if (!pairId || pairData?.partner) return;

    try {

      if (navigator.share) {

        await navigator.share({
          title: "共有カレンダー",
          url: inviteUrl()
        });

      } else {

        await navigator.clipboard.writeText(
          inviteUrl()
        );

        message("招待リンクをコピーしました。");
      }

    } catch (error) {

      if (error.name !== "AbortError") {
        prompt("招待リンク", inviteUrl());
      }

    }

  };

  onIdTokenChanged(auth, async account => {

    if (user?.uid === account?.uid &&
        pairId && account?.emailVerified) {

      user = account;
      renderPair();
      return;
    }

    generation++;

    const current = generation;

    clearSubscription();

    user = account;
    pairId = "";

    message("");
    renderPair();

    if (!verified()) return;

    try {

      const snapshot = await get(
        ref(db, "users/" + account.uid + "/pairId")
      );

      if (current !== generation) return;

      const saved = snapshot.val();

      if (validId(saved)) {

        pairId = saved;
        subscribePair(saved);

      } else {

        const pending = localStorage.getItem(
          "calendar_pair_pending_" + account.uid
        );

        if (validId(pending)) {

          try {

            const recovered = await get(
              ref(db, "pairs/" + pending)
            );

            const data = recovered.val();

            if (current !== generation) return;

            if (data &&
                (data.owner === account.uid ||
                 data.partner === account.uid)) {

              await rememberPair(
                pending, account, current
              );
            }

          } catch {
            // 未成立の招待は復旧しない
          }

        }

      }

      if (current !== generation) return;

      const invited = new URLSearchParams(
        location.hash.slice(1)
      ).get("invite");

      if (validId(invited) && !pairId) {

        $("inviteInput").value = inviteUrlFromId(
          invited
        );

        showPage("settingsPage");

        message(
          "招待リンクを確認しました。参加ボタンを押してください。"
        );

      }

      renderPair();

    } catch (error) {

      if (current !== generation) return;

      message(
        "共有情報を取得できません。" +
        (error.code || "")
      );

    }

  });

  function inviteUrlFromId(id) {

    const url = new URL(location.href);

    url.search = "";
    url.hash = "invite=" + id;

    return url.href;

  }

  if (validId(
    new URLSearchParams(
      location.hash.slice(1)
    ).get("invite")
  )) {
    showPage("settingsPage");
  }

  // 次の予定同期機能から使用する接続情報
  window.CalendarPair = {

    getUser: () => user,

    getPairId: () => pairId,

    getPairData: () => pairData,

    isReady: () =>
      verified() &&
      !!pairId &&
      !!pairData &&
      (pairData.owner === user.uid ||
       pairData.partner === user.uid)

  };

})();
