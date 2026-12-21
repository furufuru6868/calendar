
(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const themes = {
    beige: {
      name: "ナチュラルベージュ",
      colors: ["#f5efe6","#fffdf9","#a58b6f","#655446","#998b7c","#e8dfd3","#faf7f2","#f0e5d7"]
    },
    lavender: {
      name: "ラベンダー",
      colors: ["#eee8f7","#fdfaff","#aa94c8","#625174","#9383a6","#ded4ec","#f6f1fc","#e3d7f3"]
    },
    pink: {
      name: "ピンク",
      colors: ["#f8e7ec","#fffafd","#cf9eaf","#805b69","#a18490","#eed4dd","#fcf1f5","#f2d6e1"]
    },
    blue: {
      name: "スカイブルー",
      colors: ["#e5eff8","#f9fcff","#8eafcf","#4e6882","#8198ad","#d2e1ef","#f0f6fc","#d4e5f5"]
    },
    green: {
      name: "セージグリーン",
      colors: ["#e7eee3","#fbfdf9","#91ab85","#50694b","#83947d","#d4dfce","#f1f6ee","#d8e5d1"]
    },
    mono: {
      name: "モノトーン",
      colors: ["#ededed","#ffffff","#888888","#444444","#777777","#dddddd","#f6f6f6","#dddddd"]
    }
  };

  const style = document.createElement("style");

  style.textContent = `
    .day:not(.blank) {
      background: var(--day-bg, #faf7f2);
    }

    .day.selected {
      background: var(--selected-bg, #f0e5d7);
    }

    #calendar {
      touch-action: pan-y;
      will-change: transform;
    }

    #calendarPage .card {
      overflow: hidden;
    }

    .theme-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-top: 15px;
    }

    .theme-option {
      padding: 12px 4px;
      border: 2px solid transparent;
      border-radius: 13px;
      background: var(--bg);
      font-size: 11px;
    }

    .theme-option.active {
      border-color: var(--accent);
    }

    .theme-preview {
      display: flex;
      justify-content: center;
      gap: 5px;
      margin-bottom: 8px;
    }

    .theme-preview span {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 1px solid #88888822;
    }

    #calendarToast {
      position: fixed;
      top: calc(14px + env(safe-area-inset-top));
      right: 12px;
      max-width: calc(100vw - 24px);
      z-index: 9999;
      padding: 13px 17px;
      border-radius: 13px;
      background: var(--card);
      color: var(--text);
      border: 1px solid var(--line);
      box-shadow: 0 5px 22px #00000018;
      font-size: 13px;
      opacity: 0;
      transform: translateY(-15px);
      transition: opacity .25s, transform .25s;
      pointer-events: none;
    }

    #calendarToast.visible {
      opacity: 1;
      transform: translateY(0);
    }

    @media (prefers-reduced-motion: reduce) {
      #calendarToast {
        transition: none;
      }
    }
  `;

  document.head.append(style);

  // 操作ログ

  const toast = document.createElement("div");

  toast.id = "calendarToast";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");

  document.body.append(toast);

  let toastTimer;

  function showToast(message) {
    clearTimeout(toastTimer);

    toast.textContent = "✓ " + message;
    toast.classList.add("visible");

    toastTimer = setTimeout(() => {
      toast.classList.remove("visible");
    }, 3000);
  }

  window.calendarToast = showToast;

  // 着せ替え

  const themeCard = document.createElement("div");

  themeCard.className = "card";

  themeCard.innerHTML = `
    <h3 class="section-title">着せ替え</h3>
    <p class="setting-text">
      好きなカラーを選択できます。
      この端末だけに反映されます。
    </p>
    <div class="theme-grid"></div>
  `;

  $("settingsPage").prepend(themeCard);

  const grid = themeCard.querySelector(".theme-grid");

  function applyTheme(key, notify = false) {
    const theme = themes[key] || themes.beige;

    const variables = [
      "--bg",
      "--card",
      "--accent",
      "--text",
      "--muted",
      "--line",
      "--day-bg",
      "--selected-bg"
    ];

    variables.forEach((variable, index) => {
      document.documentElement.style.setProperty(
        variable,
        theme.colors[index]
      );
    });

    document.querySelector(
      'meta[name="theme-color"]'
    )?.setAttribute("content", theme.colors[0]);

    grid.querySelectorAll("button").forEach(button => {
      const active = button.dataset.theme === key;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });

    if (notify) {
      try {
        localStorage.setItem("calendar_theme", key);
        showToast("着せ替えを変更しました");
      } catch {
        showToast("着せ替えを変更しました（今回のみ）");
      }
    }
  }

  Object.entries(themes).forEach(([key, theme]) => {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "theme-option";
    button.dataset.theme = key;

    button.innerHTML = `
      <div class="theme-preview">
        <span style="background:${theme.colors[0]}"></span>
        <span style="background:${theme.colors[2]}"></span>
      </div>
      ${theme.name}
    `;

    button.onclick = () => applyTheme(key, true);

    grid.append(button);
  });

  let savedTheme = "beige";

  try {
    savedTheme = localStorage.getItem(
      "calendar_theme"
    ) || "beige";
  } catch {}

  applyTheme(
    Object.hasOwn(themes, savedTheme)
      ? savedTheme
      : "beige"
  );

  // 月のスワイプ

  const calendar = $("calendar");

  let startX = 0;
  let startY = 0;
  let tracking = false;
  let horizontal = false;
  let animating = false;
  let suppressClickUntil = 0;

  function resetSwipe() {
    tracking = false;
    horizontal = false;
    calendar.style.transition = "";
    calendar.style.transform = "";
  }

  calendar.addEventListener("touchstart", event => {
    if (animating || event.touches.length !== 1) {
      resetSwipe();
      return;
    }

    startX = event.touches[0].clientX;
    startY = event.touches[0].clientY;

    tracking = true;
    horizontal = false;

    calendar.style.transition = "none";

  }, { passive: true });

  calendar.addEventListener("touchmove", event => {
    if (!tracking) return;

    if (event.touches.length !== 1) {
      resetSwipe();
      return;
    }

    const dx = event.touches[0].clientX - startX;
    const dy = event.touches[0].clientY - startY;

    if (!horizontal) {
      if (Math.abs(dy) > 12 &&
          Math.abs(dy) > Math.abs(dx)) {
        resetSwipe();
        return;
      }

      if (Math.abs(dx) > 12 &&
          Math.abs(dx) > Math.abs(dy) * 1.3) {
        horizontal = true;
      }
    }

    if (horizontal) {
      if (event.cancelable) event.preventDefault();

      calendar.style.transform =
        `translateX(${dx * 0.65}px)`;
    }

  }, { passive: false });

  calendar.addEventListener("touchend", event => {
    if (!tracking) return;

    const dx =
      event.changedTouches[0].clientX - startX;

    const wasHorizontal = horizontal;

    tracking = false;
    horizontal = false;

    if (wasHorizontal) {
      suppressClickUntil = Date.now() + 400;
    }

    if (wasHorizontal && Math.abs(dx) > 50) {
      const direction = dx < 0 ? 1 : -1;

      if (matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches) {
        moveMonth(direction);
        resetSwipe();
        return;
      }

      animating = true;

      calendar.style.transition =
        "transform .15s ease-out";

      calendar.style.transform =
        `translateX(${direction * -100}%)`;

      setTimeout(() => {
        moveMonth(direction);

        calendar.style.transition = "none";

        calendar.style.transform =
          `translateX(${direction * 100}%)`;

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            calendar.style.transition =
              "transform .22s ease-out";

            calendar.style.transform =
              "translateX(0)";

            setTimeout(() => {
              animating = false;
              resetSwipe();
            }, 230);
          });
        });
      }, 150);

    } else {
      resetSwipe();
    }

  }, { passive: true });

  calendar.addEventListener(
    "touchcancel",
    resetSwipe
  );

  calendar.addEventListener("click", event => {
    if (Date.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  // バージョン表示

  const version = document.querySelector(
    "header div small"
  );

  if (version) {
    version.textContent = "Ver.0.3.0";
  }
  // 着せ替えメニューの折りたたみ

  const themeToggle = document.createElement("button");

  themeToggle.type = "button";

  themeToggle.style.cssText = `
    display:flex;
    align-items:center;
    justify-content:space-between;
    width:100%;
    padding:10px 0;
    background:transparent;
    border:none;
    color:var(--text);
    font-size:15px;
    font-weight:600;
    text-align:left;
  `;

  function updateThemeToggle() {
    const active = grid.querySelector(".active");
    const key = active?.dataset.theme || "beige";
    const theme = themes[key] || themes.beige;

    themeToggle.innerHTML = `
      <span>
        着せ替えを変更
        <small style="
          display:block;
          font-size:11px;
          font-weight:400;
          color:var(--muted);
          margin-top:4px;
        ">現在：${theme.name}</small>
      </span>
      <span style="
        display:flex;
        align-items:center;
        gap:12px;
      ">
        <span style="
          width:18px;
          height:18px;
          border-radius:50%;
          background:${theme.colors[2]};
        "></span>
        <span>${grid.hidden ? "⌄" : "⌃"}</span>
      </span>
    `;

    themeToggle.setAttribute(
      "aria-expanded",
      String(!grid.hidden)
    );
  }

  themeCard.querySelector("h3")?.remove();
  themeCard.querySelector("p")?.remove();

  themeCard.prepend(themeToggle);

  grid.hidden = true;

  style.textContent += `
    .theme-grid[hidden] {
      display:none !important;
    }
  `;

  themeToggle.onclick = () => {
    grid.hidden = !grid.hidden;
    updateThemeToggle();
  };

  grid.addEventListener("click", event => {
    if (!event.target.closest(".theme-option")) return;

    grid.hidden = true;
    updateThemeToggle();
  });

  updateThemeToggle();
})();
