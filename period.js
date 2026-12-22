
(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const style = document.createElement("style");

  style.textContent = `
    .period-label {
      font-size:12px;
      color:var(--muted);
      margin-top:5px;
    }

    #calendar {
      display:grid;
      grid-template-columns:1fr;
      gap:3px;
    }

    .period-week {
      display:grid;
      grid-template-columns:repeat(7,minmax(0,1fr));
      gap:3px;
      position:relative;
      isolation:isolate;
    }

    .period-week .day {
      align-self:stretch;
      height:100%;
      display:flex;
      flex-direction:column;
    }

    .period-bar {
      z-index:2;
      min-width:0;
      height:19px;
      padding:2px 4px;
      border-radius:4px;
      font-size:10px;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
      text-align:left;
      align-self:start;
      margin:0;
    }

    .period-bar.continue-left {
      border-top-left-radius:0;
      border-bottom-left-radius:0;
    }

    .period-bar.continue-right {
      border-top-right-radius:0;
      border-bottom-right-radius:0;
    }
  `;

  document.head.append(style);

  const startDate = $("eventDate");

  const startLabel = document.querySelector(
    'label[for="eventDate"]'
  );

  startLabel.textContent = "開始日";

  const startPreview = document.createElement("div");
  startPreview.className = "period-label";

  startDate.after(startPreview);

  const endArea = document.createElement("div");

  endArea.innerHTML = `
    <label for="eventEndDate">終了日</label>
    <input type="date" id="eventEndDate" required>
    <div id="endDatePreview" class="period-label"></div>
  `;

  startPreview.after(endArea);

  const endDate = $("eventEndDate");

  function japaneseDate(value) {
    if (!validDate(value)) return "";

    const d = new Date(value + "T12:00:00");

    return d.getFullYear() + "/" +
      (d.getMonth() + 1) + "/" +
      d.getDate() + "（" +
      "日月火水木金土"[d.getDay()] + "）";
  }

  function updateDates() {
    endDate.min = startDate.value;

    startPreview.textContent =
      japaneseDate(startDate.value);

    $("endDatePreview").textContent =
      japaneseDate(endDate.value);
  }

  let previousStart = "";

  startDate.addEventListener("change", () => {
    if (!endDate.value ||
        endDate.value === previousStart ||
        endDate.value < startDate.value) {
      endDate.value = startDate.value;
    }

    previousStart = startDate.value;
    updateDates();
  });

  endDate.addEventListener("change", updateDates);

  function getEnd(item) {
    return item.endDate || item.date;
  }

  function setDates(start, end) {
    startDate.value = start;
    endDate.value = end || start;
    previousStart = start;
    updateDates();
  }

  const originalValidState = window.validState;

  window.validState = function(data) {
    if (!data || !Array.isArray(data.events)) {
      return false;
    }

    for (const item of data.events) {
      if (!item) return false;

      const end = getEnd(item);

      if (!validDate(item.date) ||
          !validDate(end) ||
          end < item.date) {
        return false;
      }

      if (!item.allDay) {
        if (!validTime(item.start) ||
            !validTime(item.end)) {
          return false;
        }

        if (end === item.date &&
            item.end <= item.start) {
          return false;
        }
      }
    }

    const compatible = {
      ...data,
      events: data.events.map(item => {
        if (!item.allDay &&
            getEnd(item) > item.date) {
          return {
            ...item,
            start:"00:00",
            end:"23:59"
          };
        }

        return item;
      })
    };

    return originalValidState(compatible);
  };

  window.formatDate = japaneseDate;

  window.eventsOn = function(date) {
    return sortedEvents(
      state.events.filter(item =>
        item.date <= date &&
        getEnd(item) >= date
      )
    );
  };

  const originalTimeLabel = window.timeLabel;

  window.timeLabel = function(item) {
    if (getEnd(item) === item.date) {
      return originalTimeLabel(item);
    }

    if (item.allDay) {
      return japaneseDate(item.date) +
        " 〜 " +
        japaneseDate(getEnd(item)) +
        "・終日";
    }

    return japaneseDate(item.date) +
      " " + item.start +
      " 〜 " +
      japaneseDate(getEnd(item)) +
      " " + item.end;
  };

  const previousOpenEditor = window.openEditor;

  window.openEditor = function(id = null) {
    previousOpenEditor(id);

    if ($("editor").hidden) return;

    const item = id
      ? state.events.find(e => e.id === id)
      : null;

    setDates(
      startDate.value,
      item ? getEnd(item) : startDate.value
    );
  };

  window.renderCalendar = function() {
    const root = $("calendar");

    root.replaceChildren();

    const year = cursor.getFullYear();
    const month = cursor.getMonth();

    $("monthLabel").textContent =
      year + "年" + (month + 1) + "月";

    $("legendMine").textContent =
      state.names.mine;

    $("legendPartner").textContent =
      state.names.partner;

    const first = new Date(year,month,1);
    const offset = first.getDay();

    const last = new Date(
      year,month + 1,0
    ).getDate();

    const weeks = Math.ceil(
      (offset + last) / 7
    );

    for (let w = 0; w < weeks; w++) {
      const week = document.createElement("div");

      week.className = "period-week";

      const dates = [];
      const cells = [];

      for (let col = 0; col < 7; col++) {
        const day = w * 7 + col - offset + 1;

        const cell = document.createElement("button");

        cell.type = "button";
        cell.className = "day";

        cell.style.gridColumn = String(col + 1);
        cell.style.gridRow = "1";

        if (day < 1 || day > last) {
          cell.classList.add("blank");
          dates.push(null);
        } else {
          const date = dateString(
            new Date(year,month,day)
          );

          dates.push(date);

          if (date === selectedDate) {
            cell.classList.add("selected");
          }

          if (date === today()) {
            cell.classList.add("today");
          }

          const number = document.createElement("span");

          number.className = "day-number";

          if (col === 0) {
            number.classList.add("sunday");
          }

          if (col === 6) {
            number.classList.add("saturday");
          }

          number.textContent = day;

          cell.append(number);

          cell.onclick = () => {
            selectedDate = date;
            renderCalendar();
            renderDay();
          };
        }

        cells.push(cell);
        week.append(cell);
      }

      const occupied = [];

      const events = sortedEvents(
        state.events.filter(item =>
          dates.some(date =>
            date &&
            item.date <= date &&
            getEnd(item) >= date
          )
        )
      );

      events.sort((a,b) =>
        Number(getEnd(b) > b.date) -
        Number(getEnd(a) > a.date)
      );

      for (const item of events) {
        const columns = [];

        dates.forEach((date,col) => {
          if (date &&
              item.date <= date &&
              getEnd(item) >= date) {
            columns.push(col);
          }
        });

        if (!columns.length) continue;

        const left = columns[0];
        const right = columns[columns.length - 1];

        let lane = 0;

        while (
          occupied[lane] &&
          columns.some(col => occupied[lane][col])
        ) {
          lane++;
        }

        if (!occupied[lane]) {
          occupied[lane] = Array(7).fill(false);
        }

        columns.forEach(col => {
          occupied[lane][col] = true;
        });

        const bar = document.createElement("button");

        bar.type = "button";
        bar.className = "period-bar " + item.owner;

        if (item.date < dates[left]) {
          bar.classList.add("continue-left");
        }

        if (getEnd(item) > dates[right]) {
          bar.classList.add("continue-right");
        }

        const title = item.title;

        bar.textContent =
          item.id.startsWith("private_") &&
          !title.startsWith("🔒 ")
            ? "🔒 " + title
            : title;

        bar.style.gridColumn =
          (left + 1) + " / " + (right + 2);

        bar.style.gridRow = "1";

        bar.style.marginTop =
          (34 + lane * 22) + "px";

        bar.onclick = () => {
          selectedDate = dates[left];
          renderCalendar();
          renderDay();
          openEditor(item.id);
        };

        week.append(bar);
      }

      const height = Math.max(
        82,
        40 + occupied.length * 22
      );

      cells.forEach(cell => {
        cell.style.minHeight = height + "px";
      });

      root.append(week);
    }
  };

  window.CalendarPeriod = {
    getEnd,
    setDates,
    updateDates,
    japaneseDate
  };

})();
