
import {
  initializeApp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  reload
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import {
  getDatabase
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyAa2-esv-hui3LqJR_joiqRu6iU4Y0NBfg",
  authDomain: "calendar-8441c.firebaseapp.com",
  databaseURL: "https://calendar-8441c-default-rtdb.asia-southeast1.firebasedatabase.app/",
  projectId: "calendar-8441c",
  storageBucket: "calendar-8441c.firebasestorage.app",
  messagingSenderId: "145133030956",
  appId: "1:145133030956:web:7e45b7683b6d5d11384b89"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

auth.languageCode = "ja";

const style = document.createElement("style");

style.textContent = `
#authCard {
  background: var(--card);
  border-radius: 20px;
  padding: 20px;
  margin-bottom: 14px;
}

#authCard h2 {
  font-size: 17px;
  margin: 0 0 16px;
}

#authCard p {
  font-size: 13px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}

#authCard button:disabled {
  opacity: .5;
}

#authMessage {
  font-size: 13px;
  line-height: 1.7;
  margin-top: 12px;
  white-space: pre-wrap;
}

.auth-status {
  display: inline-block;
  font-size: 12px;
  background: var(--bg);
  padding: 7px 12px;
  border-radius: 20px;
}

.auth-link {
  display: block;
  background: transparent;
  color: var(--accent);
  width: 100%;
  padding: 12px;
  font-size: 13px;
}
`;

document.head.append(style);

const card = document.createElement("div");

card.id = "authCard";

card.innerHTML = `
<h2>アカウント</h2>

<div id="authLoading">
  接続中...
</div>

<div id="authGuest" hidden>

  <form id="authForm">

    <label for="authEmail">
      メールアドレス
    </label>

    <input
      id="authEmail"
      type="email"
      autocomplete="email"
      placeholder="メールアドレス"
      required
    >

    <label for="authPassword">
      パスワード
    </label>

    <input
      id="authPassword"
      type="password"
      autocomplete="current-password"
      placeholder="パスワード"
      required
    >

    <button
      type="submit"
      class="primary-btn"
      id="loginButton"
    >
      ログイン
    </button>

  </form>

  <button
    class="secondary-btn"
    id="registerButton"
  >
    新規アカウント登録
  </button>

  <button
    class="auth-link"
    id="resetButton"
  >
    パスワードを忘れた方
  </button>

</div>

<div id="authMember" hidden>

  <span
    class="auth-status"
    id="authStatus"
  ></span>

  <p id="memberEmail"></p>

  <div id="verificationArea" hidden>

    <p>
      メールアドレスの確認が必要です。
      届いた確認メールのリンクを開いてください。
    </p>

    <button
      class="secondary-btn"
      id="verifyButton"
    >
      確認メールを再送
    </button>

    <button
      class="primary-btn"
      id="refreshButton"
    >
      メール確認完了
    </button>

  </div>

  <div id="verifiedArea" hidden>

    <p>
      アカウント認証が完了しています。
    </p>

    <p>
      共有カレンダー機能は
      次のアップデートで利用できます。
    </p>

  </div>

  <button
    class="secondary-btn"
    id="logoutButton"
  >
    ログアウト
  </button>

</div>

<div
  id="authMessage"
  role="status"
  aria-live="polite"
></div>
`;

const settingsPage =
  document.getElementById("settingsPage");

settingsPage.prepend(card);

const $ = id =>
  document.getElementById(id);

let busy = false;

function message(text, error = false) {
  $("authMessage").textContent = text;

  $("authMessage").style.color =
    error ? "#b96b6b" : "#655446";
}

function errorMessage(error) {

  const messages = {
    "auth/invalid-email":
      "メールアドレスを確認してください。",

    "auth/invalid-credential":
      "メールアドレスまたはパスワードが違います。",

    "auth/wrong-password":
      "メールアドレスまたはパスワードが違います。",

    "auth/user-not-found":
      "メールアドレスまたはパスワードが違います。",

    "auth/email-already-in-use":
      "このメールアドレスは既に登録されています。",

    "auth/weak-password":
      "より安全なパスワードを設定してください。",

    "auth/too-many-requests":
      "時間をおいて再度お試しください。",

    "auth/network-request-failed":
      "インターネット接続を確認してください。",

    "auth/operation-not-allowed":
      "Firebaseの認証設定を確認してください。",

    "auth/unauthorized-domain":
      "Firebaseの承認済みドメインを確認してください。"
  };

  return messages[error.code] ||
    "処理に失敗しました。" +
    (error.code || "");
}

async function run(action) {

  if (busy) return;

  busy = true;

  card.querySelectorAll("button")
    .forEach(b => b.disabled = true);

  message("処理中...");

  try {

    await action();

  } catch (error) {

    message(errorMessage(error), true);

  } finally {

    busy = false;

    card.querySelectorAll("button")
      .forEach(b => b.disabled = false);

  }
}

function renderAuth(user) {

  $("authLoading").hidden = true;

  $("authGuest").hidden = !!user;

  $("authMember").hidden = !user;

  if (!user) {

    $("memberEmail").textContent = "";
    return;

  }

  $("memberEmail").textContent =
    user.email || "";

  $("authStatus").textContent =
    user.emailVerified
      ? "認証済み"
      : "メール確認待ち";

  $("verificationArea").hidden =
    user.emailVerified;

  $("verifiedArea").hidden =
    !user.emailVerified;

}

$("authForm").addEventListener(
  "submit",
  event => {

    event.preventDefault();

    run(async () => {

      const email =
        $("authEmail").value.trim();

      const password =
        $("authPassword").value;

      await signInWithEmailAndPassword(
        auth,
        email,
        password
      );

      $("authPassword").value = "";

      message("ログインしました。");

    });

  }
);

$("registerButton").onclick = () => {

  run(async () => {

    const email =
      $("authEmail").value.trim();

    const password =
      $("authPassword").value;

    if (!email ||
        !$("authEmail").checkValidity()) {

      message(
        "メールアドレスを入力してください。",
        true
      );

      return;
    }

    if (password.length < 8) {

      message(
        "パスワードは8文字以上にしてください。",
        true
      );

      return;
    }

    if (!confirm(
      "このメールアドレスで登録しますか？"
    )) {

      message("");
      return;
    }

    const result =
      await createUserWithEmailAndPassword(
        auth,
        email,
        password
      );

    $("authPassword").value = "";

    try {

      await sendEmailVerification(
        result.user
      );

      message(
        "登録しました。確認メールを送信しました。"
      );

    } catch (error) {

      message(
        "登録は完了しました。確認メールの再送をお試しください。",
        true
      );

    }

  });

};

$("verifyButton").onclick = () => {

  run(async () => {

    if (!auth.currentUser) return;

    await sendEmailVerification(
      auth.currentUser
    );

    message("確認メールを再送しました。");

  });

};

$("refreshButton").onclick = () => {

  run(async () => {

    const user = auth.currentUser;

    if (!user) return;

    await reload(user);

    await user.getIdToken(true);

    renderAuth(user);

    message(
      user.emailVerified
        ? "メールアドレスの確認が完了しました。"
        : "まだ確認されていません。メールをご確認ください。",
      !user.emailVerified
    );

  });

};

$("resetButton").onclick = () => {

  run(async () => {

    const email =
      $("authEmail").value.trim();

    if (!email ||
        !$("authEmail").checkValidity()) {

      message(
        "メールアドレスを入力してください。",
        true
      );

      return;
    }

    try {

      await sendPasswordResetEmail(
        auth,
        email
      );

    } catch (error) {

      if (error.code !== "auth/user-not-found") {
        throw error;
      }

    }

    message(
      "登録済みのアドレスであれば、再設定メールが送信されます。"
    );

  });

};

$("logoutButton").onclick = () => {

  run(async () => {

    await signOut(auth);

    $("authPassword").value = "";

    message("ログアウトしました。");

  });

};

onAuthStateChanged(
  auth,
  user => renderAuth(user),
  error => {

    $("authLoading").hidden = true;

    message(errorMessage(error), true);

  }
);

export { auth, db };
