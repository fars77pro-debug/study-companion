
    (function () {
      const BASE_TITLE = "رفيق المذاكرة المتكامل";
      const root = document.documentElement;
      const toast = document.getElementById("toast");
      let toastTimer = null;

      function showToast(msg) {
        toast.textContent = msg;
        toast.classList.add("show");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
      }

      const lastSavedLabel = document.getElementById("lastSavedLabel");
      const saveStatusPill = document.getElementById("saveStatusPill");

      function updateSaveIndicator() {
        const nowStr = new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
        if (lastSavedLabel) lastSavedLabel.textContent = `آخر حفظ محلي: ${nowStr}`;
        if (saveStatusPill) saveStatusPill.textContent = `✓ محفوظ محليًا (${nowStr}) • يعمل في الخلفية`;
      }

      // Dual persistence: localStorage (instant sync) + IndexedDB (durable backup)
      let idbDb = null;
      function openIdb() {
        return new Promise((resolve) => {
          if (!("indexedDB" in window)) return resolve(null);
          try {
            const req = indexedDB.open("StudyCompanionDB", 1);
            req.onupgradeneeded = () => {
              const db = req.result;
              if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
            };
            req.onsuccess = () => {
              idbDb = req.result;
              resolve(idbDb);
            };
            req.onerror = () => resolve(null);
          } catch {
            resolve(null);
          }
        });
      }

      function idbPut(key, val) {
        if (!idbDb) return;
        try {
          const tx = idbDb.transaction("kv", "readwrite");
          tx.objectStore("kv").put(val, key);
        } catch {
          // ignore
        }
      }

      const storage = {
        get(key, fallback) {
          try {
            const v = localStorage.getItem(key);
            return v === null ? fallback : JSON.parse(v);
          } catch {
            return fallback;
          }
        },
        set(key, val) {
          try {
            localStorage.setItem(key, JSON.stringify(val));
          } catch {
            // ignore storage limits
          }
          idbPut(key, val);
          updateSaveIndicator();
        }
      };

      const ALL_KEYS = [
        "study_theme",
        "study_font_size",
        "study_prefs",
        "study_stats",
        "study_tasks",
        "study_active_task",
        "study_timer_state",
        "study_sr_items",
        "study_lessons",
        "study_lesson_notifs",
        "study_ai_config",
        "study_ai_history",
        "study_checks",
        "study_favs",
        "study_stream"
      ];

      function todayKey() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      }

      let prefs = storage.get("study_prefs", {
        showTashkeel: true,
        activeView: "all",
        zenMode: false,
        ambientType: "none",
        ambientVolume: 0.25,
        duaFilter: "all",
        duaSearch: ""
      });

      function savePrefs() {
        storage.set("study_prefs", prefs);
      }

      // 1. Theme, Font Size, Tashkeel, Print, Notifications
      const themeBtn = document.getElementById("themeBtn");
      if (storage.get("study_theme", "light") === "dark") {
        root.setAttribute("data-theme", "dark");
        themeBtn.textContent = "الوضع النهاري";
      }
      themeBtn.addEventListener("click", () => {
        const isDark = root.getAttribute("data-theme") === "dark";
        if (isDark) {
          root.removeAttribute("data-theme");
          themeBtn.textContent = "الوضع الليلي";
          storage.set("study_theme", "light");
        } else {
          root.setAttribute("data-theme", "dark");
          themeBtn.textContent = "الوضع النهاري";
          storage.set("study_theme", "dark");
        }
      });

      let fontSize = parseFloat(storage.get("study_font_size", "1.35"));
      function applyFontSize() {
        root.style.setProperty("--dua-font-size", fontSize.toFixed(2) + "rem");
        storage.set("study_font_size", fontSize.toFixed(2));
      }
      applyFontSize();
      document.getElementById("fontIncBtn").addEventListener("click", () => {
        fontSize = Math.min(2.1, fontSize + 0.12);
        applyFontSize();
      });
      document.getElementById("fontDecBtn").addEventListener("click", () => {
        fontSize = Math.max(1.05, fontSize - 0.12);
        applyFontSize();
      });

      const tashkeelBtn = document.getElementById("tashkeelBtn");
      const duaNodes = Array.from(document.querySelectorAll(".dua-content"));
      const origHtml = new Map(duaNodes.map((el) => [el, el.innerHTML]));
      let showTashkeel = prefs.showTashkeel !== false;

      function stripTashkeel(html) {
        const tmp = document.createElement("div");
        tmp.innerHTML = html;
        const w = document.createTreeWalker(tmp, NodeFilter.SHOW_TEXT);
        let n;
        while ((n = w.nextNode())) {
          n.nodeValue = n.nodeValue.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "");
        }
        return tmp.innerHTML;
      }

      function applyTashkeelUI() {
        duaNodes.forEach((el) => {
          const h = origHtml.get(el);
          el.innerHTML = showTashkeel ? h : stripTashkeel(h);
        });
        tashkeelBtn.textContent = showTashkeel ? "التشكيل: مفعّل" : "التشكيل: مخفي";
        tashkeelBtn.classList.toggle("active", !showTashkeel);
      }
      applyTashkeelUI();

      tashkeelBtn.addEventListener("click", () => {
        showTashkeel = !showTashkeel;
        prefs.showTashkeel = showTashkeel;
        savePrefs();
        applyTashkeelUI();
      });

      document.getElementById("printBtn").addEventListener("click", () => window.print());

      const notifyPermBtn = document.getElementById("notifyPermBtn");
      if ("Notification" in window && Notification.permission === "granted") {
        notifyPermBtn.textContent = "التنبيهات مفعّلة";
        notifyPermBtn.classList.add("active");
      }
      notifyPermBtn.addEventListener("click", async () => {
        if (!("Notification" in window)) {
          showToast("متصفحك لا يدعم إشعارات سطح المكتب");
          return;
        }
        const res = await Notification.requestPermission();
        if (res === "granted") {
          notifyPermBtn.textContent = "التنبيهات مفعّلة";
          notifyPermBtn.classList.add("active");
          showToast("تم تفعيل إشعارات انتهاء الجلسة");
        } else {
          showToast("لم يتم السماح بالإشعارات");
        }
      });

      function sendDesktopNotify(title, body) {
        if ("Notification" in window && Notification.permission === "granted") {
          try {
            new Notification(title, { body, vibrate: [300, 130, 300, 130, 300, 130, 300], tag: "study-" + Date.now() });
          } catch {
            // ignore
          }
        }
      }

      // 2. App View Navigation (persisted)
      const navPills = Array.from(document.querySelectorAll(".nav-pill"));
      const studioSection = document.getElementById("studioSection");
      const lessonsSection = document.getElementById("lessonsSection");
      const timesSection = document.getElementById("timesSection");
      const aiSection = document.getElementById("aiSection");
      const duasSection = document.getElementById("duasSection");

      function applyActiveView(v) {
        navPills.forEach((p) => p.classList.toggle("active", p.dataset.view === v));
        studioSection.classList.toggle("hidden", v !== "all" && v !== "studio");
        lessonsSection.classList.toggle("hidden", v !== "all" && v !== "lessons");
        timesSection.classList.toggle("hidden", v !== "all" && v !== "times");
        aiSection.classList.toggle("hidden", v !== "all" && v !== "ai");
        duasSection.classList.toggle("hidden", v !== "all" && v !== "duas");
      }
      applyActiveView(prefs.activeView || "all");

      navPills.forEach((pill) => {
        pill.addEventListener("click", () => {
          const v = pill.dataset.view;
          prefs.activeView = v;
          savePrefs();
          applyActiveView(v);
        });
      });

      // 3. Daily Stats & Streak
      const today = todayKey();
      let stats = storage.get("study_stats", { date: today, sessions: 0, minutes: 0, streak: 1, lastActiveDate: today, goalMinutes: 120 });
      if (stats.date !== today) {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
        const continued = stats.lastActiveDate === yKey && stats.minutes > 0;
        stats = {
          date: today,
          sessions: 0,
          minutes: 0,
          streak: continued ? (stats.streak || 1) + 1 : 1,
          lastActiveDate: stats.lastActiveDate,
          goalMinutes: stats.goalMinutes || 120
        };
        storage.set("study_stats", stats);
      }

      const statSessionsEl = document.getElementById("statSessions");
      const statMinutesEl = document.getElementById("statMinutes");
      const statTasksEl = document.getElementById("statTasks");
      const statStreakEl = document.getElementById("statStreak");
      const goalFillEl = document.getElementById("goalFill");
      const goalTextEl = document.getElementById("goalText");

      function renderStats() {
        statSessionsEl.textContent = stats.sessions;
        statMinutesEl.textContent = `${stats.minutes} د`;
        statStreakEl.textContent = stats.streak;
        const pct = Math.min(100, Math.round((stats.minutes / (stats.goalMinutes || 120)) * 100));
        goalFillEl.style.width = pct + "%";
        goalTextEl.textContent = `الهدف اليومي: ${stats.minutes} / ${stats.goalMinutes || 120} د (${pct}%)`;
      }

      // 4. Tasks Manager
      let tasks = storage.get("study_tasks", []);
      let activeTaskId = storage.get("study_active_task", null);
      const taskForm = document.getElementById("taskForm");
      const taskInput = document.getElementById("taskInput");
      const taskList = document.getElementById("taskList");
      const activeTaskPreview = document.getElementById("activeTaskPreview");

      function renderTasks() {
        taskList.innerHTML = "";
        let doneCount = 0;
        let currentTitle = "لا توجد مهمة محددة حاليًا";

        if (tasks.length === 0) {
          const empty = document.createElement("li");
          empty.style.cssText = "color: var(--text-muted); font-size: 0.84rem; text-align: center; padding: 0.6rem;";
          empty.textContent = "أضف أول درس أو هدف لليوم لتربطه بالمؤقت.";
          taskList.appendChild(empty);
        }

        tasks.forEach((t) => {
          if (t.done) doneCount++;
          if (t.id === activeTaskId && !t.done) {
            currentTitle = `تركز الآن على: ${t.title}`;
          }

          const li = document.createElement("li");
          li.className = `task-item${t.done ? " done" : ""}${t.id === activeTaskId ? " active-task" : ""}`;

          const left = document.createElement("div");
          left.className = "task-left";

          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = t.done;
          cb.addEventListener("change", () => {
            t.done = cb.checked;
            storage.set("study_tasks", tasks);
            renderTasks();
          });

          const span = document.createElement("span");
          span.className = "task-title";
          span.textContent = t.title;
          span.title = t.title;

          left.append(cb, span);

          const actions = document.createElement("div");
          actions.className = "task-actions";

          const focusBtn = document.createElement("button");
          focusBtn.type = "button";
          focusBtn.className = "mini-btn";
          focusBtn.textContent = t.id === activeTaskId ? "مُحدّدة" : "تحديد";
          focusBtn.addEventListener("click", () => {
            activeTaskId = t.id === activeTaskId ? null : t.id;
            storage.set("study_active_task", activeTaskId);
            renderTasks();
          });

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "mini-btn del";
          delBtn.textContent = "حذف";
          delBtn.addEventListener("click", () => {
            tasks = tasks.filter((x) => x.id !== t.id);
            if (activeTaskId === t.id) activeTaskId = null;
            storage.set("study_tasks", tasks);
            storage.set("study_active_task", activeTaskId);
            renderTasks();
          });

          actions.append(focusBtn, delBtn);
          li.append(left, actions);
          taskList.appendChild(li);
        });

        statTasksEl.textContent = doneCount;
        activeTaskPreview.textContent = currentTitle;
      }

      taskForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const title = taskInput.value.trim();
        if (!title) return;
        const newTask = { id: Date.now().toString(), title, done: false };
        tasks.unshift(newTask);
        if (!activeTaskId) activeTaskId = newTask.id;
        storage.set("study_tasks", tasks);
        storage.set("study_active_task", activeTaskId);
        taskInput.value = "";
        renderTasks();
      });

      document.getElementById("clearDoneTasksBtn").addEventListener("click", () => {
        tasks = tasks.filter((t) => !t.done);
        storage.set("study_tasks", tasks);
        renderTasks();
      });

      renderTasks();
      renderStats();

      // 5. Scientific Study Timer + Modes
      const MODES = {
        pomodoro: {
          name: "بومودورو الكلاسيكي",
          focus: 25,
          brk: 5,
          note: "<strong>الأساس العلمي (بومودورو):</strong> يُقلّل الإرهاق المعرفي ويكسر حاجز التسويف عبر تقسيم العمل إلى دفعات قصيرة عالية الانتباه، مع راحة طويلة (15 د) بعد كل 4 جلسات."
        },
        desktime: {
          name: "إيقاع 52 / 17",
          focus: 52,
          brk: 17,
          note: "<strong>الأساس العلمي (دراسة DeskTime):</strong> وُجد أن أعلى 10% من المنجزين يعملون بتركيز عميق لمدة 52 دقيقة ثم ينفصلون تمامًا عن الشاشات لـ 17 دقيقة لتجديد الدوبامين."
        },
        ultradian: {
          name: "الدورة الفائقة 90 / 20",
          focus: 90,
          brk: 20,
          note: "<strong>الأساس العلمي (دورة Ultradian — ناثانيال كليتمان):</strong> يعمل الدماغ البشري في دورات يقظة مدتها نحو 90 دقيقة يليها انخفاض طبيعي يستلزم 20 دقيقة استشفاء ذهني."
        },
        micro: {
          name: "انطلاقة 15 دقيقة",
          focus: 15,
          brk: 3,
          note: "<strong>الأساس العلمي (كسر مقاومة البدء):</strong> التزام الدماغ بـ 15 دقيقة فقط يخفض قلق البداية، وغالبًا ما يستمر التركيز بسلاسة بعد تجاوز الدقائق الأولى."
        },
        eye20: {
          name: "نظام 20 / 5",
          focus: 20,
          brk: 5,
          note: "<strong>الأساس العلمي (الذاكرة العاملة وصحة العين):</strong> مثالي للحفظ المكثف؛ 20 دقيقة تركيز ثم 5 دقائق لاسترجاع ما حفظت وإراحة بصرك."
        },
        custom: {
          name: "وضع مخصص",
          focus: 40,
          brk: 10,
          note: "<strong>وضع مخصص:</strong> اضبط مدة التركيز والراحة بما يناسب طبيعة المادة وقدرتك على الاستيعاب."
        }
      };

      const ringWrap = document.getElementById("ringWrap");
      const ringProgress = document.getElementById("ringProgress");
      const CIRCUMFERENCE = 2 * Math.PI * 94;
      ringProgress.setAttribute("stroke-dasharray", CIRCUMFERENCE.toFixed(2));

      const phaseBadge = document.getElementById("phaseBadge");
      const timerDisplay = document.getElementById("timerDisplay");
      const timerStatus = document.getElementById("timerStatus");
      const timerToggleBtn = document.getElementById("timerToggleBtn");
      const modeScienceNote = document.getElementById("modeScienceNote");
      const customTimeRow = document.getElementById("customTimeRow");
      const sessionDuaBanner = document.getElementById("sessionDuaBanner");
      const cycleDots = Array.from(document.querySelectorAll("#cycleDots .cycle-dot"));
      const autoSwitchToggle = document.getElementById("autoSwitchToggle");

      let currentMode = "pomodoro";
      let phase = "focus"; // "focus" | "break" | "longBreak"
      let totalSeconds = MODES.pomodoro.focus * 60;
      let secondsLeft = totalSeconds;
      let isRunning = false;
      let endTimestamp = null;
      let intervalId = null;
      let tickWorker = null;
      let cycleCount = 0;
      let lastEyeReminderBucket = 0;

      const START_DUA = "«اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا، وَرِزْقًا طَيِّبًا، وَعَمَلًا مُتَقَبَّلًا»";
      const END_DUA = "«اللَّهُمَّ إِنِّي أَسْتَوْدِعُكَ مَا قَرَأْتُ وَمَا حَفِظْتُ وَمَا تَعَلَّمْتُ، فَرُدَّهُ إِلَيَّ عِنْدَ حَاجَتِي إِلَيْهِ»";

      function saveTimerState() {
        storage.set("study_timer_state", {
          mode: currentMode,
          phase,
          totalSeconds,
          secondsLeft,
          isRunning,
          endTimestamp,
          cycleCount,
          autoSwitch: autoSwitchToggle.checked,
          customFocus: MODES.custom.focus,
          customBreak: MODES.custom.brk,
          savedAt: Date.now()
        });
      }

      function updateCycleDots() {
        const filled = cycleCount % 4;
        cycleDots.forEach((dot, idx) => dot.classList.toggle("done", idx < filled));
      }

      function applyPhaseLabels(targetPhase) {
        const cfg = MODES[currentMode];
        ringWrap.classList.toggle("is-break", targetPhase !== "focus");
        if (targetPhase === "focus") {
          phaseBadge.textContent = `جلسة تركيز (${cfg.name})`;
          timerStatus.textContent = "استعن بالله وركّز في مهمتك الحالية";
          sessionDuaBanner.textContent = START_DUA;
        } else if (targetPhase === "longBreak") {
          phaseBadge.textContent = "راحة طويلة";
          timerStatus.textContent = "أحسنت! خذ ١٥ دقيقة راحة بعيدًا عن الشاشة";
          sessionDuaBanner.textContent = END_DUA;
        } else {
          phaseBadge.textContent = "وقت الراحة";
          timerStatus.textContent = "أرح عينيك واشرب ماءً وتحرك قليلًا";
          sessionDuaBanner.textContent = END_DUA;
        }
      }

      function renderTimer() {
        const m = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
        const s = String(secondsLeft % 60).padStart(2, "0");
        const str = `${m}:${s}`;
        timerDisplay.textContent = str;
        const frac = totalSeconds > 0 ? (totalSeconds - secondsLeft) / totalSeconds : 0;
        ringProgress.style.strokeDashoffset = (CIRCUMFERENCE * frac).toFixed(2);
        document.title = isRunning ? `${str} — ${phase === "focus" ? "تركيز" : "راحة"} | ${BASE_TITLE}` : BASE_TITLE;
      }

      function setPhase(nextPhase, customMinutes, skipSave) {
        phase = nextPhase;
        const cfg = MODES[currentMode];
        let mins = cfg.focus;
        if (nextPhase === "break") mins = cfg.brk;
        if (nextPhase === "longBreak") mins = customMinutes || 15;

        totalSeconds = mins * 60;
        secondsLeft = totalSeconds;
        lastEyeReminderBucket = 0;
        applyPhaseLabels(nextPhase);
        renderTimer();
        if (!skipSave) saveTimerState();
      }

      function stopBackgroundTicker() {
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
        if (tickWorker) {
          tickWorker.terminate();
          tickWorker = null;
        }
      }

      function stopTimer(skipSave) {
        stopBackgroundTicker();
        isRunning = false;
        endTimestamp = null;
        timerToggleBtn.textContent = "ابدأ";
        renderTimer();
        if (!skipSave) saveTimerState();
      }

      function playChime() {
        try {
          const ctx = new (window.AudioContext || window.webkitAudioContext)();
          [523.25, 659.25, 783.99].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.value = freq;
            const start = ctx.currentTime + i * 0.14;
            gain.gain.setValueAtTime(0.001, start);
            gain.gain.exponentialRampToValueAtTime(0.14, start + 0.04);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + 0.48);
          });
        } catch {
          // ignore audio error
        }
      }

      function handlePhaseComplete() {
        stopTimer(true);
        if (phase === "focus") {
          ringNotification("خلصت جلسة التركيز", "قوم من مكانك ٥ دقايق، اشرب ماية، وبعدها نرجع.");
        } else {
          ringNotification("خلصت الراحة", "يلا بينا نذاكر.");
          playVoice("break");
          setTimeout(() => playVoice("study", true), 2600);
        }

        if (phase === "focus") {
          const minsEarned = Math.round(totalSeconds / 60);
          stats.sessions += 1;
          stats.minutes += minsEarned;
          stats.lastActiveDate = todayKey();
          storage.set("study_stats", stats);
          renderStats();

          cycleCount += 1;
          updateCycleDots();

          const isLong = cycleCount % 4 === 0;
          showToast(isLong ? "أتممت ٤ جلسات! وقت راحة طويلة ١٥ دقيقة" : "انتهت جلسة التركيز! حان وقت الراحة");
          setPhase(isLong ? "longBreak" : "break", 15, true);
        } else {
          showToast("انتهت الراحة! استعن بالله للجلسة التالية");
          setPhase("focus", undefined, true);
        }

        saveTimerState();
        if (autoSwitchToggle.checked) {
          startTimer();
        }
      }

      function syncRunningTimer() {
        if (!isRunning || !endTimestamp) return;
        const remaining = Math.ceil((endTimestamp - Date.now()) / 1000);
        if (remaining > 0) {
          secondsLeft = remaining;
          if (phase === "focus" && totalSeconds >= 40 * 60) {
            const elapsed = totalSeconds - secondsLeft;
            const bucket = Math.floor(elapsed / (20 * 60));
            if (bucket > 0 && bucket > lastEyeReminderBucket) {
              lastEyeReminderBucket = bucket;
              showToast("تذكير ٢٠-٢٠-٢٠: أرح عينيك ٢٠ ثانية بالنظر لشيء بعيد");
            }
          }
          renderTimer();
        } else {
          handlePhaseComplete();
        }
      }

      function startBackgroundTicker() {
        stopBackgroundTicker();
        try {
          const workerCode = "setInterval(() => postMessage('tick'), 500);";
          const blob = new Blob([workerCode], { type: "application/javascript" });
          const url = URL.createObjectURL(blob);
          tickWorker = new Worker(url);
          URL.revokeObjectURL(url);
          tickWorker.onmessage = syncRunningTimer;
        } catch {
          intervalId = setInterval(syncRunningTimer, 500);
        }
      }

      function startTimer(existingEndTs) {
        if (isRunning && (tickWorker || intervalId)) return;
        if (secondsLeft <= 0) secondsLeft = totalSeconds;
        if (phase === "focus" && secondsLeft === totalSeconds && !existingEndTs) playVoice("study");
        isRunning = true;
        endTimestamp = existingEndTs || (Date.now() + secondsLeft * 1000);
        timerToggleBtn.textContent = "إيقاف مؤقت";
        startBackgroundTicker();
        saveTimerState();
        syncRunningTimer();
      }

      function selectModeChip(modeKey) {
        currentMode = MODES[modeKey] ? modeKey : "pomodoro";
        document.querySelectorAll("#modesGrid .mode-chip").forEach((c) => {
          c.classList.toggle("active", c.dataset.mode === currentMode);
        });
        modeScienceNote.innerHTML = MODES[currentMode].note;
        customTimeRow.classList.toggle("hidden", currentMode !== "custom");
      }

      function restoreTimerFromStorage() {
        const saved = storage.get("study_timer_state", null);
        if (!saved) {
          setPhase("focus", undefined, true);
          updateCycleDots();
          return;
        }

        if (saved.customFocus) {
          MODES.custom.focus = saved.customFocus;
          document.getElementById("customFocusInput").value = saved.customFocus;
        }
        if (saved.customBreak) {
          MODES.custom.brk = saved.customBreak;
          document.getElementById("customBreakInput").value = saved.customBreak;
        }
        if (typeof saved.autoSwitch === "boolean") {
          autoSwitchToggle.checked = saved.autoSwitch;
        }

        selectModeChip(saved.mode || "pomodoro");
        cycleCount = saved.cycleCount || 0;
        updateCycleDots();

        phase = saved.phase || "focus";
        totalSeconds = saved.totalSeconds || MODES[currentMode].focus * 60;
        secondsLeft = typeof saved.secondsLeft === "number" ? saved.secondsLeft : totalSeconds;

        if (saved.isRunning && saved.endTimestamp) {
          const diffMs = saved.endTimestamp - Date.now();
          if (diffMs > 0) {
            secondsLeft = Math.ceil(diffMs / 1000);
            applyPhaseLabels(phase);
            renderTimer();
            startTimer(saved.endTimestamp);
            showToast("تم استئناف المؤقت تلقائيًا من حيث توقف في الخلفية");
          } else {
            // Session finished while the page was closed
            if (phase === "focus") {
              const minsEarned = Math.round(totalSeconds / 60);
              stats.sessions += 1;
              stats.minutes += minsEarned;
              stats.lastActiveDate = todayKey();
              storage.set("study_stats", stats);
              renderStats();

              cycleCount += 1;
              updateCycleDots();
              const isLong = cycleCount % 4 === 0;
              const nextPhase = isLong ? "longBreak" : "break";
              const breakMins = isLong ? 15 : MODES[currentMode].brk;
              const breakEnd = saved.endTimestamp + breakMins * 60 * 1000;

              setPhase(nextPhase, 15, true);
              if (autoSwitchToggle.checked && breakEnd > Date.now()) {
                secondsLeft = Math.ceil((breakEnd - Date.now()) / 1000);
                renderTimer();
                startTimer(breakEnd);
              } else {
                saveTimerState();
              }
              showToast("أتممت جلسة تركيز أثناء غيابك! تم حفظ الدقائق");
            } else {
              setPhase("focus", undefined, true);
              saveTimerState();
              showToast("انتهت فترة الراحة أثناء غيابك — جاهز للجلسة التالية");
            }
          }
        } else {
          applyPhaseLabels(phase);
          renderTimer();
        }
      }

      timerToggleBtn.addEventListener("click", () => {
        if (isRunning) stopTimer();
        else startTimer();
      });

      document.getElementById("timerResetBtn").addEventListener("click", () => {
        stopTimer(true);
        setPhase(phase);
      });

      document.getElementById("timerSkipBtn").addEventListener("click", () => {
        stopTimer(true);
        setPhase(phase === "focus" ? "break" : "focus");
      });

      document.getElementById("longBreakBtn").addEventListener("click", () => {
        stopTimer(true);
        setPhase("longBreak", 15);
      });

      autoSwitchToggle.addEventListener("change", saveTimerState);

      document.querySelectorAll("#modesGrid .mode-chip").forEach((chip) => {
        chip.addEventListener("click", () => {
          selectModeChip(chip.dataset.mode);
          stopTimer(true);
          setPhase("focus");
        });
      });

      document.getElementById("applyCustomBtn").addEventListener("click", () => {
        const f = Math.max(1, Math.min(180, parseInt(document.getElementById("customFocusInput").value || "40", 10)));
        const b = Math.max(1, Math.min(60, parseInt(document.getElementById("customBreakInput").value || "10", 10)));
        MODES.custom.focus = f;
        MODES.custom.brk = b;
        stopTimer(true);
        setPhase("focus");
        showToast(`تم ضبط الوضع المخصص: ${f} د تركيز / ${b} د راحة`);
      });

      // Keep timer accurate when returning from background or another app
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          syncRunningTimer();
        } else if (isRunning) {
          saveTimerState();
        }
      });
      window.addEventListener("focus", syncRunningTimer);
      window.addEventListener("pageshow", syncRunningTimer);
      window.addEventListener("pagehide", () => {
        if (isRunning) saveTimerState();
      });
      window.addEventListener("beforeunload", () => {
        if (isRunning) saveTimerState();
      });

      // Zen mode (persisted)
      const zenBtn = document.getElementById("zenBtn");
      function applyZenUI(active) {
        document.body.classList.toggle("zen-mode", active);
        zenBtn.textContent = active ? "إنهاء وضع التركيز" : "وضع التركيز الكامل";
      }
      applyZenUI(Boolean(prefs.zenMode));
      zenBtn.addEventListener("click", () => {
        const active = !document.body.classList.contains("zen-mode");
        prefs.zenMode = active;
        savePrefs();
        applyZenUI(active);
      });

      restoreTimerFromStorage();

      // 6. Offline Ambient Sound Generator (Web Audio API + persisted preference)
      const ambientSelect = document.getElementById("ambientSelect");
      const ambientVolume = document.getElementById("ambientVolume");
      let audioCtx = null;
      let ambientGain = null;
      let activeSource = null;
      let lfoNode = null;

      function stopAmbient() {
        if (activeSource) {
          try { activeSource.stop(); } catch {}
          activeSource.disconnect();
          activeSource = null;
        }
        if (lfoNode) {
          try { lfoNode.stop(); } catch {}
          lfoNode.disconnect();
          lfoNode = null;
        }
      }

      function startAmbient(type) {
        stopAmbient();
        if (type === "none") return;

        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) {
          showToast("متصفحك لا يدعم توليد الصوت");
          return;
        }
        if (!audioCtx) audioCtx = new Ctx();
        if (audioCtx.state === "suspended") audioCtx.resume();

        const bufferSize = audioCtx.sampleRate * 3;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);

        let lastOut = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = type === "rain" ? white * 0.45 : lastOut * 3.2;
        }

        const noise = audioCtx.createBufferSource();
        noise.buffer = buffer;
        noise.loop = true;

        const filter = audioCtx.createBiquadFilter();
        ambientGain = audioCtx.createGain();
        ambientGain.gain.value = parseFloat(ambientVolume.value);

        if (type === "rain") {
          filter.type = "bandpass";
          filter.frequency.value = 950;
          filter.Q.value = 0.6;
          noise.connect(filter);
          filter.connect(ambientGain);
        } else if (type === "brown") {
          filter.type = "lowpass";
          filter.frequency.value = 340;
          noise.connect(filter);
          filter.connect(ambientGain);
        } else if (type === "ocean") {
          filter.type = "lowpass";
          filter.frequency.value = 420;
          const waveGain = audioCtx.createGain();
          waveGain.gain.value = 0.55;
          lfoNode = audioCtx.createOscillator();
          lfoNode.frequency.value = 0.14;
          const lfoAmp = audioCtx.createGain();
          lfoAmp.gain.value = 0.35;
          lfoNode.connect(lfoAmp);
          lfoAmp.connect(waveGain.gain);
          lfoNode.start();
          noise.connect(filter);
          filter.connect(waveGain);
          waveGain.connect(ambientGain);
        }

        ambientGain.connect(audioCtx.destination);
        noise.start();
        activeSource = noise;
      }

      ambientSelect.value = prefs.ambientType || "none";
      ambientVolume.value = typeof prefs.ambientVolume === "number" ? prefs.ambientVolume : 0.25;

      if (ambientSelect.value !== "none") {
        const resumeAmbientOnce = () => {
          if (ambientSelect.value !== "none" && !activeSource) {
            startAmbient(ambientSelect.value);
          }
          window.removeEventListener("pointerdown", resumeAmbientOnce);
          window.removeEventListener("keydown", resumeAmbientOnce);
        };
        window.addEventListener("pointerdown", resumeAmbientOnce);
        window.addEventListener("keydown", resumeAmbientOnce);
      }

      ambientSelect.addEventListener("change", () => {
        prefs.ambientType = ambientSelect.value;
        savePrefs();
        startAmbient(ambientSelect.value);
      });
      ambientVolume.addEventListener("input", () => {
        prefs.ambientVolume = parseFloat(ambientVolume.value);
        savePrefs();
        if (ambientGain) ambientGain.gain.value = prefs.ambientVolume;
      });

      // 7. Highlight Current Biological Study Time
      function updateTimeHighlight() {
        const now = new Date();
        const hourFloat = now.getHours() + now.getMinutes() / 60;
        const clockLabel = document.getElementById("clockNowLabel");
        clockLabel.textContent = "الوقت الحالي: " + now.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });

        const checkHour = hourFloat < 4 ? hourFloat + 24 : hourFloat;
        document.querySelectorAll("#timesGrid .time-card").forEach((card) => {
          const s = parseFloat(card.dataset.start);
          const e = parseFloat(card.dataset.end);
          const isNow = checkHour >= s && checkHour < e;
          card.classList.toggle("now-active", isNow);
          const oldPill = card.querySelector(".now-pill");
          if (isNow && !oldPill) {
            const pill = document.createElement("div");
            pill.className = "now-pill";
            pill.textContent = "أنت الآن في هذه الفترة";
            card.prepend(pill);
          } else if (!isNow && oldPill) {
            oldPill.remove();
          }
        });
      }
      updateTimeHighlight();
      setInterval(updateTimeHighlight, 60000);

      // 8. Spaced Repetition Planner (1, 3, 7, 14, 30 days)
      const SR_INTERVALS = [1, 3, 7, 14, 30];
      let srItems = storage.get("study_sr_items", []);
      const srForm = document.getElementById("srForm");
      const srInput = document.getElementById("srInput");
      const srList = document.getElementById("srList");

      function addDaysStr(isoDate, days) {
        const d = new Date(isoDate + "T00:00:00");
        d.setDate(d.getDate() + days);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      }

      function formatShortAr(isoDate) {
        const d = new Date(isoDate + "T00:00:00");
        return d.toLocaleDateString("ar-EG", { month: "short", day: "numeric" });
      }

      function renderSrList() {
        srList.innerHTML = "";
        if (srItems.length === 0) {
          const p = document.createElement("p");
          p.style.cssText = "color: var(--text-muted); font-size: 0.85rem;";
          p.textContent = "لم تضف دروسًا للجدولة بعد — أضف أي درس لمتابعة مراجعته في أيام ١، ٣، ٧، ١٤، ٣٠.";
          srList.appendChild(p);
          return;
        }

        const tKey = todayKey();
        srItems.forEach((item) => {
          const wrap = document.createElement("div");
          wrap.className = "sr-item";

          const top = document.createElement("div");
          top.className = "sr-top";

          const title = document.createElement("strong");
          title.textContent = item.title;

          const meta = document.createElement("div");
          meta.style.cssText = "display:flex; align-items:center; gap:0.5rem; font-size:0.78rem; color:var(--text-muted);";
          const startSpan = document.createElement("span");
          startSpan.textContent = `بداية الحفظ: ${formatShortAr(item.startDate)}`;
          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "mini-btn del";
          delBtn.textContent = "حذف";
          delBtn.addEventListener("click", () => {
            srItems = srItems.filter((x) => x.id !== item.id);
            storage.set("study_sr_items", srItems);
            renderSrList();
          });
          meta.append(startSpan, delBtn);
          top.append(title, meta);

          const stages = document.createElement("div");
          stages.className = "sr-stages";
          SR_INTERVALS.forEach((days, idx) => {
            const targetDate = addDaysStr(item.startDate, days);
            const isDone = item.doneStages.includes(days);
            const isDue = !isDone && targetDate <= tKey;

            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `sr-stage-btn${isDone ? " done" : isDue ? " due" : ""}`;
            btn.textContent = `${isDone ? "✓ " : isDue ? "⏰ " : ""}يوم ${days} (${formatShortAr(targetDate)})`;
            btn.addEventListener("click", () => {
              if (isDone) {
                item.doneStages = item.doneStages.filter((d) => d !== days);
              } else {
                item.doneStages.push(days);
                showToast(`أحسنت! تم إتمام مراجعة اليوم ${days}`);
              }
              storage.set("study_sr_items", srItems);
              renderSrList();
            });
            stages.appendChild(btn);
          });

          wrap.append(top, stages);
          srList.appendChild(wrap);
        });
      }

      srForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const title = srInput.value.trim();
        if (!title) return;
        srItems.unshift({
          id: Date.now().toString(),
          title,
          startDate: todayKey(),
          doneStages: []
        });
        storage.set("study_sr_items", srItems);
        srInput.value = "";
        renderSrList();
        showToast("تمت جدولة المراجعات المتباعدة للدرس");
      });

      renderSrList();

      // 9. Checklist Persistence
      const checkInputs = Array.from(document.querySelectorAll('#checklist input[type="checkbox"]'));
      const savedChecks = storage.get("study_checks", {});
      checkInputs.forEach((input) => {
        const key = input.dataset.check;
        input.checked = Boolean(savedChecks[key]);
        input.addEventListener("change", () => {
          savedChecks[key] = input.checked;
          storage.set("study_checks", savedChecks);
        });
      });
      document.getElementById("resetChecklistBtn").addEventListener("click", () => {
        checkInputs.forEach((input) => {
          input.checked = false;
          savedChecks[input.dataset.check] = false;
        });
        storage.set("study_checks", savedChecks);
        showToast("تمت إعادة ضبط خطوات البداية");
      });

      // 10. Favorites, Copy, Search & Filter for Duas
      const favorites = new Set(storage.get("study_favs", []));
      const favButtons = Array.from(document.querySelectorAll(".fav-btn"));

      function updateFavs() {
        favButtons.forEach((btn) => {
          const id = btn.dataset.fav;
          const active = favorites.has(id);
          btn.classList.toggle("fav-active", active);
          if (id === "surah-sharh") btn.textContent = active ? "★ في المفضلة" : "☆ مفضلة";
          else btn.textContent = active ? "★" : "☆";
        });
      }
      updateFavs();

      favButtons.forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.fav;
          if (favorites.has(id)) {
            favorites.delete(id);
            showToast("تمت الإزالة من المفضلة");
          } else {
            favorites.add(id);
            showToast("تمت الإضافة إلى المفضلة");
          }
          storage.set("study_favs", Array.from(favorites));
          updateFavs();
          applyDuaFilters();
        });
      });

      document.querySelectorAll(".copy-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const custom = btn.dataset.copy;
          const card = btn.closest("article");
          const text = custom || (card.querySelector(".dua-text")?.innerText || "").trim();
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText(text);
            } else {
              const ta = document.createElement("textarea");
              ta.value = text;
              document.body.appendChild(ta);
              ta.select();
              document.execCommand("copy");
              ta.remove();
            }
            showToast("تم نسخ النص بنجاح");
          } catch {
            showToast("تعذر النسخ تلقائيًا، يمكنك التحديد يدويًا");
          }
        });
      });

      let currentFilter = prefs.duaFilter || "all";
      const tabButtons = Array.from(document.querySelectorAll(".tab-btn"));
      const searchInput = document.getElementById("searchInput");
      const filterItems = Array.from(document.querySelectorAll(".filter-item"));
      const duaGroups = Array.from(document.querySelectorAll(".dua-group"));
      const emptyState = document.getElementById("emptyState");

      searchInput.value = prefs.duaSearch || "";
      tabButtons.forEach((b) => b.classList.toggle("active", b.dataset.filter === currentFilter));

      function normalizeArabic(str) {
        return (str || "")
          .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
          .replace(/[أإآ]/g, "ا")
          .replace(/ى/g, "ي")
          .replace(/ة/g, "ه")
          .toLowerCase();
      }

      function applyDuaFilters() {
        const q = normalizeArabic(searchInput.value.trim());
        let visibleCount = 0;

        filterItems.forEach((item) => {
          const cat = item.dataset.category;
          const id = item.dataset.id;
          const matchesTab = currentFilter === "all" || (currentFilter === "fav" ? favorites.has(id) : cat === currentFilter);
          const matchesQuery = !q || normalizeArabic(item.innerText).includes(q);
          const show = matchesTab && matchesQuery;
          item.classList.toggle("hidden", !show);
          if (show) visibleCount++;
        });

        duaGroups.forEach((grp) => {
          const anyVis = Array.from(grp.querySelectorAll(".filter-item")).some((el) => !el.classList.contains("hidden"));
          grp.classList.toggle("hidden", !anyVis);
        });

        emptyState.classList.toggle("hidden", visibleCount > 0);
      }

      tabButtons.forEach((btn) => {
        btn.addEventListener("click", () => {
          tabButtons.forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          currentFilter = btn.dataset.filter;
          prefs.duaFilter = currentFilter;
          savePrefs();
          applyDuaFilters();
        });
      });

      searchInput.addEventListener("input", () => {
        prefs.duaSearch = searchInput.value;
        savePrefs();
        applyDuaFilters();
      });

      applyDuaFilters();

      // 11. Backup, Goal Settings & IndexedDB Mirror
      const backupModal = document.getElementById("backupModal");
      const goalMinutesInput = document.getElementById("goalMinutesInput");
      goalMinutesInput.value = stats.goalMinutes || 120;

      function toggleBackupModal(show) {
        backupModal.classList.toggle("hidden", !show);
        if (show) goalMinutesInput.value = stats.goalMinutes || 120;
      }

      document.getElementById("backupBtn").addEventListener("click", () => toggleBackupModal(true));
      document.getElementById("closeBackupModalBtn").addEventListener("click", () => toggleBackupModal(false));
      backupModal.addEventListener("click", (e) => {
        if (e.target === backupModal) toggleBackupModal(false);
      });
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !backupModal.classList.contains("hidden")) {
          toggleBackupModal(false);
        }
      });

      document.getElementById("saveGoalBtn").addEventListener("click", () => {
        const val = Math.max(15, Math.min(720, parseInt(goalMinutesInput.value || "120", 10)));
        stats.goalMinutes = val;
        storage.set("study_stats", stats);
        renderStats();
        showToast(`تم تحديث الهدف اليومي إلى ${val} دقيقة`);
      });

      document.getElementById("exportBackupBtn").addEventListener("click", () => {
        const payload = { version: 1, exportedAt: new Date().toISOString(), data: {} };
        ALL_KEYS.forEach((k) => {
          const val = storage.get(k, null);
          if (val !== null) payload.data[k] = val;
        });
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `study-companion-backup-${todayKey()}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast("تم تنزيل النسخة الاحتياطية بنجاح");
      });

      document.getElementById("importBackupInput").addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(reader.result);
            const dataObj = parsed && parsed.data ? parsed.data : parsed;
            if (!dataObj || typeof dataObj !== "object") throw new Error("invalid");
            ALL_KEYS.forEach((k) => {
              if (k in dataObj) storage.set(k, dataObj[k]);
            });
            showToast("تم استيراد البيانات بنجاح — جارٍ التحديث...");
            setTimeout(() => location.reload(), 650);
          } catch {
            showToast("ملف النسخة الاحتياطية غير صالح");
          }
        };
        reader.readAsText(file, "UTF-8");
        e.target.value = "";
      });

      // 12. Offline Lesson Scheduler & 30-Min Auto-Reminder
      const WEEKDAY_NAMES = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
      const ICS_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
      let lessons = storage.get("study_lessons", []);
      let lessonNotifs = storage.get("study_lesson_notifs", {});
      let dismissedLessonAlertKey = null;
      let activeAlertLesson = null;

      const lessonForm = document.getElementById("lessonForm");
      const lessonTitleInput = document.getElementById("lessonTitleInput");
      const lessonRepeatSelect = document.getElementById("lessonRepeatSelect");
      const lessonWeekdayGroup = document.getElementById("lessonWeekdayGroup");
      const lessonWeekdaySelect = document.getElementById("lessonWeekdaySelect");
      const lessonDateGroup = document.getElementById("lessonDateGroup");
      const lessonDateInput = document.getElementById("lessonDateInput");
      const lessonTimeInput = document.getElementById("lessonTimeInput");
      const lessonRemindSelect = document.getElementById("lessonRemindSelect");
      const lessonDurationInput = document.getElementById("lessonDurationInput");
      const lessonsList = document.getElementById("lessonsList");
      const lessonAlertBanner = document.getElementById("lessonAlertBanner");
      const lessonAlertTitle = document.getElementById("lessonAlertTitle");
      const lessonAlertDesc = document.getElementById("lessonAlertDesc");

      lessonDateInput.value = todayKey();

      function toggleLessonRepeatFields() {
        const rep = lessonRepeatSelect.value;
        lessonWeekdayGroup.classList.toggle("hidden", rep !== "weekly");
        lessonDateGroup.classList.toggle("hidden", rep !== "once");
      }
      lessonRepeatSelect.addEventListener("change", toggleLessonRepeatFields);
      toggleLessonRepeatFields();

      function formatTimeAr(timeStr) {
        if (!timeStr) return "";
        const [hh, mm] = timeStr.split(":").map(Number);
        const period = hh >= 12 ? "م" : "ص";
        const h12 = hh % 12 === 0 ? 12 : hh % 12;
        return `${h12}:${String(mm).padStart(2, "0")} ${period}`;
      }

      function dateIsoKey(d) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      }

      function getNextLessonOccurrence(lesson, now) {
        const [hh, mm] = (lesson.time || "17:00").split(":").map(Number);
        const graceMs = 10 * 60 * 1000;

        if (lesson.repeat === "once") {
          if (!lesson.date) return null;
          const dt = new Date(`${lesson.date}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00`);
          if (isNaN(dt.getTime()) || dt.getTime() + graceMs < now.getTime()) return null;
          return dt;
        }

        if (lesson.repeat === "daily") {
          const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
          if (dt.getTime() + graceMs < now.getTime()) {
            dt.setDate(dt.getDate() + 1);
          }
          return dt;
        }

        // weekly
        const targetDay = typeof lesson.weekday === "number" ? lesson.weekday : 6;
        const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
        let diffDays = (targetDay - now.getDay() + 7) % 7;
        dt.setDate(dt.getDate() + diffDays);
        if (dt.getTime() + graceMs < now.getTime()) {
          dt.setDate(dt.getDate() + 7);
        }
        return dt;
      }

      function formatCountdown(diffMs) {
        if (diffMs <= 0) return "بدأ الآن أو قبل قليل";
        const totalMins = Math.ceil(diffMs / 60000);
        if (totalMins < 60) return `بعد ${totalMins} دقيقة`;
        const hrs = Math.floor(totalMins / 60);
        const rem = totalMins % 60;
        if (hrs < 24) return rem ? `بعد ${hrs} س و${rem} د` : `بعد ${hrs} ساعة`;
        const days = Math.floor(hrs / 24);
        return `بعد ${days} يوم`;
      }

      function playLessonAlertChime() {
        try {
          const ctx = new (window.AudioContext || window.webkitAudioContext)();
          [587.33, 880, 587.33, 880].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "triangle";
            osc.frequency.value = freq;
            const start = ctx.currentTime + i * 0.16;
            gain.gain.setValueAtTime(0.001, start);
            gain.gain.exponentialRampToValueAtTime(0.16, start + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + 0.32);
          });
        } catch {
          // ignore
        }
      }

      function prepareStudyForLesson(lesson) {
        const taskTitle = `تحضير ومذاكرة: ${lesson.title}`;
        let existing = tasks.find((t) => t.title === taskTitle && !t.done);
        if (!existing) {
          existing = { id: Date.now().toString(), title: taskTitle, done: false };
          tasks.unshift(existing);
          storage.set("study_tasks", tasks);
        }
        activeTaskId = existing.id;
        storage.set("study_active_task", activeTaskId);
        renderTasks();

        const dur = Math.max(10, Math.min(180, parseInt(lesson.duration || "45", 10)));
        MODES.custom.focus = dur;
        document.getElementById("customFocusInput").value = dur;
        selectModeChip("custom");
        stopTimer(true);
        setPhase("focus");

        if (prefs.activeView !== "all" && prefs.activeView !== "studio") {
          prefs.activeView = "studio";
          savePrefs();
          applyActiveView("studio");
        }
        showToast(`تم تجهيز المؤقت (${dur} د) والمهمة لدرس: ${lesson.title}`);
        studioSection.scrollIntoView({ behavior: "smooth", block: "start" });
      }

      function renderLessons() {
        lessonsList.innerHTML = "";
        if (lessons.length === 0) {
          const p = document.createElement("p");
          p.style.cssText = "color: var(--text-muted); font-size: 0.85rem;";
          p.textContent = "لا توجد مواعيد دروس مسجّلة بعد — أضف مواعيدك ليتم التذكير تلقائيًا قبل كل درس بنصف ساعة بدون نت.";
          lessonsList.appendChild(p);
          return;
        }

        const now = new Date();
        const sorted = [...lessons].sort((a, b) => {
          const oa = getNextLessonOccurrence(a, now);
          const ob = getNextLessonOccurrence(b, now);
          if (!oa && !ob) return 0;
          if (!oa) return 1;
          if (!ob) return -1;
          return oa.getTime() - ob.getTime();
        });

        sorted.forEach((lesson) => {
          const occ = lesson.enabled !== false ? getNextLessonOccurrence(lesson, now) : null;
          const diffMs = occ ? occ.getTime() - now.getTime() : null;
          const remindMs = (lesson.remindBefore || 30) * 60 * 1000;
          const isSoon = diffMs !== null && diffMs <= remindMs && diffMs >= -10 * 60 * 1000;

          const card = document.createElement("div");
          card.className = `lesson-card${isSoon ? " is-soon" : ""}${lesson.enabled === false ? " is-paused" : ""}`;

          const top = document.createElement("div");
          top.style.cssText = "display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem;";
          const title = document.createElement("strong");
          title.textContent = lesson.title;
          title.style.fontSize = "0.96rem";
          const badge = document.createElement("span");
          badge.className = "badge badge-sunnah";
          badge.textContent = lesson.repeat === "daily" ? "يومي" : lesson.repeat === "once" ? "مرة واحدة" : WEEKDAY_NAMES[lesson.weekday];
          top.append(title, badge);

          const meta = document.createElement("div");
          meta.className = "lesson-meta";
          const whenLabel = lesson.repeat === "once"
            ? `${lesson.date} • ${formatTimeAr(lesson.time)}`
            : formatTimeAr(lesson.time);
          meta.innerHTML = `<span>الموعد: ${whenLabel}</span><span>التذكير قبل: ${lesson.remindBefore || 30} د</span><span>المذاكرة: ${lesson.duration || 45} د</span>`;

          const countdown = document.createElement("div");
          countdown.className = "lesson-countdown";
          countdown.textContent = lesson.enabled === false
            ? "التذكير متوقف مؤقتًا"
            : occ
              ? `القادم: ${WEEKDAY_NAMES[occ.getDay()]} (${formatCountdown(diffMs)})`
              : "موعد منتهٍ";

          const actions = document.createElement("div");
          actions.style.cssText = "display:flex; flex-wrap:wrap; gap:0.35rem;";

          const prepBtn = document.createElement("button");
          prepBtn.type = "button";
          prepBtn.className = "mini-btn";
          prepBtn.textContent = "تحضير الآن";
          prepBtn.addEventListener("click", () => prepareStudyForLesson(lesson));

          const toggleBtn = document.createElement("button");
          toggleBtn.type = "button";
          toggleBtn.className = "mini-btn";
          toggleBtn.textContent = lesson.enabled === false ? "تفعيل" : "إيقاف";
          toggleBtn.addEventListener("click", () => {
            lesson.enabled = lesson.enabled === false ? true : false;
            storage.set("study_lessons", lessons);
            renderLessons();
            checkLessonReminders();
          });

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "mini-btn del";
          delBtn.textContent = "حذف";
          delBtn.addEventListener("click", () => {
            lessons = lessons.filter((x) => x.id !== lesson.id);
            storage.set("study_lessons", lessons);
            renderLessons();
            checkLessonReminders();
          });

          actions.append(prepBtn, toggleBtn, delBtn);
          card.append(top, meta, countdown, actions);
          lessonsList.appendChild(card);
        });
      }

      function checkLessonReminders() {
        const now = new Date();
        const nowMs = now.getTime();
        let soonMatch = null;
        let dirtyNotifs = false;

        // Clean notifications older than 14 days
        Object.keys(lessonNotifs).forEach((k) => {
          if (nowMs - lessonNotifs[k] > 14 * 24 * 60 * 60 * 1000) {
            delete lessonNotifs[k];
            dirtyNotifs = true;
          }
        });

        lessons.forEach((lesson) => {
          if (lesson.enabled === false) return;
          const occ = getNextLessonOccurrence(lesson, now);
          if (!occ) return;

          const diffMs = occ.getTime() - nowMs;
          const remindMs = (lesson.remindBefore || 30) * 60 * 1000;
          if (diffMs <= remindMs && diffMs >= -10 * 60 * 1000) {
            const occKey = `${lesson.id}_${dateIsoKey(occ)}`;
            if (!lessonNotifs[occKey]) {
              lessonNotifs[occKey] = nowMs;
              dirtyNotifs = true;
              playLessonAlertChime();
              const minsTxt = diffMs > 0 ? `بعد ${Math.ceil(diffMs / 60000)} دقيقة` : "الآن";
              sendDesktopNotify(`تذكير بدرس: ${lesson.title}`, `موعد الدرس ${minsTxt} (${formatTimeAr(lesson.time)}). استعن بالله وابدأ التهيئة.`);
              showToast(`⏰ تذكير: درس «${lesson.title}» ${minsTxt}`);
            }

            if (dismissedLessonAlertKey !== occKey && (!soonMatch || diffMs < soonMatch.diffMs)) {
              soonMatch = { lesson, occ, diffMs, occKey };
            }
          }
        });

        if (dirtyNotifs) storage.set("study_lesson_notifs", lessonNotifs);

        if (soonMatch) {
          activeAlertLesson = soonMatch;
          const minsTxt = soonMatch.diffMs > 0 ? `بعد ${Math.ceil(soonMatch.diffMs / 60000)} دقيقة` : "بدأ الآن";
          lessonAlertTitle.textContent = `⏰ اقترب موعد درس: ${soonMatch.lesson.title} (${minsTxt})`;
          lessonAlertDesc.textContent = `الموعد الساعة ${formatTimeAr(soonMatch.lesson.time)} • يمكنك بدء التهيئة والمذاكرة الآن بمدة ${soonMatch.lesson.duration || 45} دقيقة.`;
          lessonAlertBanner.classList.remove("hidden");
        } else {
          activeAlertLesson = null;
          lessonAlertBanner.classList.add("hidden");
        }
      }

      document.getElementById("lessonAlertStartBtn").addEventListener("click", () => {
        if (activeAlertLesson) {
          prepareStudyForLesson(activeAlertLesson.lesson);
          dismissedLessonAlertKey = activeAlertLesson.occKey;
          lessonAlertBanner.classList.add("hidden");
        }
      });

      document.getElementById("lessonAlertDismissBtn").addEventListener("click", () => {
        if (activeAlertLesson) {
          dismissedLessonAlertKey = activeAlertLesson.occKey;
        }
        lessonAlertBanner.classList.add("hidden");
      });

      lessonForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const title = lessonTitleInput.value.trim();
        if (!title) return;
        const lesson = {
          id: Date.now().toString(),
          title,
          repeat: lessonRepeatSelect.value,
          weekday: parseInt(lessonWeekdaySelect.value, 10),
          date: lessonDateInput.value,
          time: lessonTimeInput.value || "17:00",
          remindBefore: parseInt(lessonRemindSelect.value, 10) || 30,
          duration: Math.max(10, Math.min(180, parseInt(lessonDurationInput.value || "45", 10))),
          enabled: true
        };
        lessons.push(lesson);
        storage.set("study_lessons", lessons);
        lessonTitleInput.value = "";
        renderLessons();
        checkLessonReminders();
        showToast("تم حفظ موعد الدرس والتذكير التلقائي بنجاح");
      });

      document.getElementById("exportIcsBtn").addEventListener("click", () => {
        const activeLessons = lessons.filter((l) => l.enabled !== false);
        if (activeLessons.length === 0) {
          showToast("أضف درسًا أولًا لتصدير جدول التقويم");
          return;
        }
        const now = new Date();
        const pad2 = (n) => String(n).padStart(2, "0");
        const formatIcsLocal = (d) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}T${pad2(d.getHours())}${pad2(d.getMinutes())}00`;

        const lines = [
          "BEGIN:VCALENDAR",
          "VERSION:2.0",
          "PRODID:-//StudyCompanion//LessonsSchedule//AR",
          "CALSCALE:GREGORIAN"
        ];

        activeLessons.forEach((l) => {
          const occ = getNextLessonOccurrence(l, now) || new Date();
          const end = new Date(occ.getTime() + (l.duration || 45) * 60000);
          const remind = l.remindBefore || 30;
          lines.push("BEGIN:VEVENT");
          lines.push(`UID:lesson-${l.id}@studycompanion.local`);
          lines.push(`DTSTAMP:${formatIcsLocal(now)}`);
          lines.push(`DTSTART:${formatIcsLocal(occ)}`);
          lines.push(`DTEND:${formatIcsLocal(end)}`);
          if (l.repeat === "weekly") lines.push(`RRULE:FREQ=WEEKLY;BYDAY=${ICS_DAYS[l.weekday]}`);
          if (l.repeat === "daily") lines.push("RRULE:FREQ=DAILY");
          lines.push(`SUMMARY:موعد درس: ${l.title}`);
          lines.push(`DESCRIPTION:تذكير تلقائي قبل الدرس بـ ${remind} دقيقة من رفيق المذاكرة.`);
          lines.push("BEGIN:VALARM");
          lines.push(`TRIGGER:-PT${remind}M`);
          lines.push("ACTION:DISPLAY");
          lines.push(`DESCRIPTION:اقترب موعد درس ${l.title} بعد ${remind} دقيقة`);
          lines.push("END:VALARM");
          lines.push("END:VEVENT");
        });

        lines.push("END:VCALENDAR");
        const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `study-lessons-${todayKey()}.ics`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast("تم تصدير جدول الدروس (.ics) مع منبّه ٣٠ دقيقة");
      });

      renderLessons();
      checkLessonReminders();
      setInterval(() => {
        renderLessons();
        checkLessonReminders();
      }, 15000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          renderLessons();
          checkLessonReminders();
        }
      });
      window.addEventListener("focus", checkLessonReminders);

      // ================== 13. الشعبة، الخطة، والمساعد ==================
      // إعداد: فارس موسى فتحي — قناة: https://www.youtube.com/channel/UC_lDDJmQg7JkGN8goTESXOw
      const CHANNEL_URL = "https://www.youtube.com/channel/UC_lDDJmQg7JkGN8goTESXOw";
      const AUTHOR_NAME = "فارس موسى فتحي";
      const SOURCE_NOTE = "قوائم المواد ودرجاتها للصف الثالث الثانوي 2026/2027 (نظام الثانوية العامة): العربية 80، والمواد الأربع الأخرى 60 لكل مادة، والمجموع 320. المصدر: توزيع درجات امتحانات الثانوية العامة 2027، اليوم السابع 3 نوفمبر 2026، والوطن 7 أكتوبر 2026، نقلاً عن قرارات وزارة التربية والتعليم.";

      const KIND_WINDOW = {
        memorize: { win: "٥:٠٠ – ٨:٣٠ ص، و٩:٠٠ – ١٠:٣٠ م", why: "كتير بيلاقوا الحفظ أسهل في البكور وقبل النوم." },
        analytic: { win: "٩:٠٠ – ١٢:٠٠ ظ، و٤:٠٠ – ٦:٣٠ م", why: "المسائل عادةً عايزة مخ صاحي، وده وقت بيبقى فيه أغلب الناس أوعى للحساب." },
        mixed: { win: "١٠:٠٠ – ١٢:٠٠ ظ، و٥:٠٠ – ٧:٠٠ م", why: "بين الحساب والكلام، فبياخد وقت متوسط التركيز." },
        lang: { win: "٦:٠٠ – ٨:٠٠ ص، و٧:٠٠ – ٩:٠٠ م", why: "المهارات اللغوية غالبًا بتتحسن بتدريب قصير متكرر أكتر من جلسة طويلة." }
      };

      const SUBJECT_ACTION = {
        memorize: "اقفل الكتاب واكتب اللي فاكره، وبعدها افتح وشوف الناقص",
        analytic: "٨ مسائل من غير ما تبص للقانون، والغلط يتكتب في ورقة",
        mixed: "المعادلات على ورقة، وبعدها ٣ مسائل عليها",
        lang: "نص واحد + ١٠ أسئلة، والغلط في ورقة صغيرة"
      };

      const STREAMS = {
        science: {
          key: "science",
          name: "علمي علوم",
          palette: "science",
          goalMinutes: 180,
          desc: "للي هدفه طب أو صيدلة أو علوم. الأحياء بتاخد الوقت، والكيمياء بتاخد الدرجات.",
          subjects: [
            { key: "arabic", name: "اللغة العربية", marks: 80, kind: "lang" },
            { key: "english", name: "اللغة الأجنبية الأولى", marks: 60, kind: "lang" },
            { key: "physics", name: "الفيزياء", marks: 60, kind: "analytic" },
            { key: "chemistry", name: "الكيمياء", marks: 60, kind: "mixed" },
            { key: "biology", name: "الأحياء", marks: 60, kind: "memorize" }
          ]
        },
        math: {
          key: "math",
          name: "علمي رياضة",
          palette: "math",
          goalMinutes: 180,
          desc: "لهندسة وحاسبات. الرياضة هي المادة اللي بتحدد المجموع، والفيزياء اللي بتوقّع.",
          subjects: [
            { key: "arabic", name: "اللغة العربية", marks: 80, kind: "lang" },
            { key: "english", name: "اللغة الأجنبية الأولى", marks: 60, kind: "lang" },
            { key: "math", name: "الرياضيات", marks: 60, kind: "analytic" },
            { key: "physics", name: "الفيزياء", marks: 60, kind: "analytic" },
            { key: "chemistry", name: "الكيمياء", marks: 60, kind: "mixed" }
          ]
        },
        arts: {
          key: "arts",
          name: "أدبي",
          palette: "arts",
          goalMinutes: 150,
          desc: "للي هدفه إعلام أو حقوق أو تجارة. التاريخ والجغرافيا بياخدوا وقت كبير، والإحصاء بيوقّع ناس كتير.",
          subjects: [
            { key: "arabic", name: "اللغة العربية", marks: 80, kind: "lang" },
            { key: "english", name: "اللغة الأجنبية الأولى", marks: 60, kind: "lang" },
            { key: "history", name: "التاريخ", marks: 60, kind: "memorize" },
            { key: "geography", name: "الجغرافيا", marks: 60, kind: "memorize" },
            { key: "statistics", name: "الإحصاء", marks: 60, kind: "mixed" }
          ]
        }
      };

      const OTHER_SUBJECTS = ["التربية الدينية", "التربية الوطنية", "اللغة الأجنبية الثانية"];

      let currentStream = storage.get("study_stream", null);
      if (currentStream && !STREAMS[currentStream]) currentStream = null;

      function streamCfg() {
        return currentStream ? STREAMS[currentStream] : null;
      }

      function applyStreamTheme() {
        if (currentStream) document.documentElement.setAttribute("data-stream", STREAMS[currentStream].palette);
        else document.documentElement.removeAttribute("data-stream");
      }

      function renderEntryScreen() {
        const grid = document.getElementById("streamGrid");
        if (!grid) return;
        grid.innerHTML = "";
        Object.values(STREAMS).forEach((s) => {
          const card = document.createElement("button");
          card.type = "button";
          card.className = "stream-card";
          card.dataset.stream = s.key;
          const chips = s.subjects.map((x) => `<span class="sc-chip">${x.name}</span>`).join("");
          card.innerHTML = `
            <div class="sc-top"><span class="sc-name">${s.name}</span><span class="sc-total">${s.subjects.reduce((a, b) => a + b.marks, 0)} درجة</span></div>
            <div class="sc-desc">${s.desc}</div>
            <div class="sc-subjects">${chips}</div>
            <div class="sc-cta">اختار الشعبة ←</div>`;
          card.addEventListener("click", () => selectStream(s.key));
          grid.appendChild(card);
        });
      }

      function selectStream(key) {
        currentStream = key;
        storage.set("study_stream", key);
        applyStreamTheme();
        const cfg = STREAMS[key];
        stats.goalMinutes = cfg.goalMinutes;
        storage.set("study_stats", stats);
        if (typeof renderStats === "function") renderStats();
        const screen = document.getElementById("entryScreen");
        if (screen) screen.classList.remove("show");
        renderStreamPanel();
        fillSubjectDatalist();
        showToast(`تمام، ${cfg.name}. المواد والخطة اتظبطوا على شعبتك.`);
        if (aiHistory && aiHistory.length === 0) {
          aiHistory.push({ role: "bot", state: "local", content: `أهلاً. أنا مساعد ${AUTHOR_NAME} جوه التطبيق، وشغال على شعبة ${cfg.name}.\nلو مش عارف تبدأ منين، اكتب «خطة الليلة» وأنا أقسّملك الوقت على مواد شعبتك.` });
          storage.set("study_ai_history", aiHistory);
          if (typeof renderAiChat === "function") renderAiChat();
        }
      }

      function openEntryScreen() {
        renderEntryScreen();
        const screen = document.getElementById("entryScreen");
        if (screen) screen.classList.add("show");
      }

      function renderStreamPanel() {
        const grid = document.getElementById("subjectGrid");
        const cfg = streamCfg();
        if (!grid) return;
        if (!cfg) {
          grid.innerHTML = `<div class="subject-empty">اختار شعبتك الأول عشان تشوف موادك وأفضل وقت لكل مادة.</div>`;
          return;
        }
        const title = document.getElementById("streamPanelTitle");
        const sub = document.getElementById("streamPanelSub");
        if (title) title.textContent = `مواد ${cfg.name} وأفضل وقت لكل مادة`;
        if (sub) sub.textContent = `المجموع ${cfg.subjects.reduce((a, b) => a + b.marks, 0)} درجة، و${OTHER_SUBJECTS.join(" و")} نجاح ورسوب من غير ما تتحسب`;
        grid.innerHTML = "";
        cfg.subjects.forEach((s) => {
          const w = KIND_WINDOW[s.kind] || KIND_WINDOW.mixed;
          const el = document.createElement("article");
          el.className = "subject-card";
          el.innerHTML = `
            <div class="subj-top"><span class="subj-name">${s.name}</span><span class="subj-marks">${s.marks}</span></div>
            <div class="subj-window">أفضل وقت: ${w.win}</div>
            <div class="subj-why">${w.why}</div>
            <div class="subj-action">طريقة الشغل: ${SUBJECT_ACTION[s.kind] || SUBJECT_ACTION.mixed}</div>`;
          grid.appendChild(el);
        });
        const src = document.getElementById("streamSource");
        if (src) src.textContent = SOURCE_NOTE + " أوقات المذاكرة المقترحة مبنية على إيقاع اليقظة اليومي، وهي اقتراح لتنظيم يومك، مش قاعدة علمية مؤكدة.";
      }

      function fillSubjectDatalist() {
        const dl = document.getElementById("subjectList");
        const cfg = streamCfg();
        if (!dl) return;
        dl.innerHTML = "";
        const names = cfg ? cfg.subjects.map((s) => s.name).concat(OTHER_SUBJECTS) : OTHER_SUBJECTS;
        names.forEach((n) => {
          const o = document.createElement("option");
          o.value = n;
          dl.appendChild(o);
        });
      }

      // ---------- helpers for the coach ----------
      function coachNorm(s) {
        return (s || "")
          .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
          .replace(/[إأآا]/g, "ا")
          .replace(/[ىي]/g, "ي")
          .replace(/ة/g, "ه")
          .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
          .replace(/[^\u0621-\u064Aa-z0-9\s]/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();
      }

      function hhmm(d) {
        return d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
      }

      function currentHourFloat() {
        const d = new Date();
        return d.getHours() + d.getMinutes() / 60;
      }

      function subjectForHour(cfg, hour) {
        if (!cfg) return null;
        const pref = hour < 13 ? ["analytic", "mixed", "lang", "memorize"] : hour >= 19 ? ["memorize", "mixed", "lang", "analytic"] : ["mixed", "analytic", "memorize", "lang"];
        for (const kind of pref) {
          const hit = cfg.subjects.find((s) => s.kind === kind);
          if (hit) return hit;
        }
        return cfg.subjects[0];
      }

      function tonightPlanText(q) {
        const cfg = streamCfg();
        if (!cfg) return "اختار شعبتك الأول من فوق، وبعدها أعملك خطة على موادك.";
        const now = new Date();
        let t = new Date(now.getTime() + 10 * 60000);
        const end = new Date(now);
        end.setHours(23, 0, 0, 0);
        if (t.getTime() >= end.getTime()) {
          return "الساعة عدّت ١١ بالليل. متبدأش جلسة كبيرة دلوقتي.\nراجع ١٠ دقايق بس: ورقة الغلطات أو القوانين، وبعدها نام. النوم هو اللي بيثبت اللي ذاكرته النهاردة.";
        }
        const hard = subjectForHour(cfg, 20);
        const order = [hard];
        cfg.subjects.forEach((s) => { if (order.indexOf(s) === -1) order.push(s); });
        const qn = coachNorm(q || "");
        const shortDay = qn.indexOf("ساعه") !== -1 || qn.indexOf("ساعة") !== -1 || qn.indexOf("وقت ضيق") !== -1;
        const maxBlocks = shortDay ? 2 : 4;
        const lines = [`خطة الليلة على شعبة ${cfg.name}:`];
        let i = 0;
        while (t.getTime() < end.getTime() && i < maxBlocks) {
          const s = order[i % order.length];
          const b = new Date(t.getTime() + 25 * 60000);
          lines.push(`• ${hhmm(t)} – ${hhmm(b)} ${s.name}: ${SUBJECT_ACTION[s.kind] || SUBJECT_ACTION.mixed}.`);
          t = new Date(b.getTime() + 5 * 60000);
          if (i === 1) {
            const b2 = new Date(t.getTime() + 10 * 60000);
            lines.push(`• ${hhmm(t)} – ${hhmm(b2)} وقفة: قوم من مكانك، ماية، وبص من الشباك.`);
            t = b2;
          }
          i++;
        }
        lines.push(shortDay
          ? "دي ساعة تقريبًا. لو الوقت اتوسّع، كرر نفس البلوكات على مادة تانية."
          : "لو خلصت البلوكات دي، إنت عملت حاجة النهاردة. ابدأ بالأول بس.");
        return lines.join("\n");
      }

      function examPlanText(q) {
        const cfg = streamCfg();
        const nums = coachNorm(q).match(/\d+/g);
        let days = 5;
        if (nums && nums.length) {
          const n = parseInt(nums[0], 10);
          if (n > 0 && n <= 60) days = n;
        }
        const subject = cfg ? (cfg.subjects.find((s) => coachNorm(q).includes(coachNorm(s.name))) || null) : null;
        const name = subject ? subject.name : "المادة اللي عليها الامتحان";
        const lines = [`فاضل ${days} ${days === 1 ? "يوم" : "أيام"} لـ${name}؟`];
        if (days <= 1) {
          lines.push("النهاردة مراجعة بس: ورقة القوانين، الغلطات القديمة، وامتحان قصير ٥ أسئلة بالوقت.");
          lines.push("مفيش حاجة جديدة. نام ٧ ساعات، وفطار قبل الامتحان.");
          return lines.join("\n");
        }
        const cover = Math.max(1, days - 2);
        lines.push(`أول ${cover} ${cover === 1 ? "يوم" : "أيام"}: تغطية. كل يوم بلوكين لـ${name}، وبلوك لمادة تانية.`);
        lines.push("اليوم قبل الأخير: امتحان قديم كامل بالساعة، وصحح بالدرجات.");
        lines.push("آخر يوم: الغلطات والقوانين بس، ونوم بدري.");
        lines.push("اكتب أسماء الأبواب اللي ناقصة وأنا أقسّمها على الأيام.");
        return lines.join("\n");
      }

      function progressText() {
        const goal = stats.goalMinutes || 120;
        const pct = Math.min(100, Math.round(((stats.minutes || 0) / goal) * 100));
        const done = tasks.filter((t) => t.done).length;
        const open = tasks.filter((t) => !t.done).length;
        const lines = [
          `النهاردة: ${stats.minutes || 0} دقيقة من ${goal} (${pct}%).`,
          `الجلسات: ${stats.sessions || 0}، والسلسلة: ${stats.streak || 1} يوم.`,
          `المهام: خلّصت ${done}، وفاضل ${open}.`
        ];
        if (pct < 50) lines.push("لسه فيه وقت. بلوك واحد ٢٥ دقيقة بيغيّر الرقم ده.");
        else lines.push("إنت فوق النص، خلّص بلوك كمان واقفل اليوم مرتاح.");
        return lines.join("\n");
      }

      function timetableText() {
        const now = new Date();
        const active = lessons.filter((l) => l.enabled !== false);
        if (!active.length) {
          return "مفيش مواعيد مضافة. ضيف دروسك من «مواعيد الدروس»، وبعدها صدّرها للتقويم عشان تنبّهك والتطبيق مقفول.";
        }
        const rows = active
          .map((l) => ({ l, occ: getNextLessonOccurrence(l, now) }))
          .filter((r) => r.occ)
          .sort((a, b) => a.occ - b.occ)
          .slice(0, 4)
          .map((r) => `• ${WEEKDAY_NAMES[r.occ.getDay()]} ${formatTimeAr(r.l.time)}: ${r.l.title}`);
        return ["أقرب مواعيدك:", ...rows, "التنبيه قبل كل موعد بنص ساعة، والتطبيق مفتوح."].join("\n");
      }

      function tasksText() {
        const open = tasks.filter((t) => !t.done);
        if (!open.length) return "مفيش مهام مفتوحة. اكتب مهمة واحدة صغيرة في الاستوديو وابدأ.";
        const lines = ["المهام المفتوحة:"]; 
        open.slice(0, 5).forEach((t, i) => lines.push(`${i + 1}. ${t.title}`));
        lines.push("ابدأ بأول واحدة، ٢٥ دقيقة بس. متعدّلش القائمة قبل ما تبدأ.");
        return lines.join("\n");
      }

      function whichNowText() {
        const cfg = streamCfg();
        if (!cfg) return "اختار شعبتك الأول وأنا أقولك تبدأ بإيه دلوقتي.";
        const s = subjectForHour(cfg, currentHourFloat());
        const w = KIND_WINDOW[s.kind] || KIND_WINDOW.mixed;
        return `دلوقتي (${hhmm(new Date())}) ابدأ بـ${s.name}.\n${SUBJECT_ACTION[s.kind] || SUBJECT_ACTION.mixed}.\nأفضل وقت ليها عادة ${w.win}، بس الأهم إنك تبدأ بلوك واحد دلوقتي.`;
      }

      function streamSummaryText() {
        const cfg = streamCfg();
        if (!cfg) return "لسه مختارش شعبة. اختار من فوق وأنا أقولك موادك ودرجاتها.";
        const rows = cfg.subjects.map((s) => `• ${s.name}: ${s.marks} درجة`).join("\n");
        return `شعبتك ${cfg.name}:\n${rows}\nالمجموع ${cfg.subjects.reduce((a, b) => a + b.marks, 0)} درجة.\nو${OTHER_SUBJECTS.join(" و")} مواد نجاح ورسوب.`;
      }

      function fallbackHelpText() {
        return typeof catchAllReply === "function" ? catchAllReply("") : "قولي إنت واقف فين دلوقتي في المذاكرة وأنا أبدأ معاك من هناك.";
      }

      function coachContext() {
        return {
          cfg: streamCfg(),
          hardNow: () => subjectForHour(streamCfg(), currentHourFloat()) || { name: "المادة الأولى", key: "x", kind: "mixed" },
          tonightPlan: tonightPlanText,
          progress: progressText,
          timetable: timetableText,
          tasksSummary: tasksText,
          whichNow: whichNowText,
          streamSummary: streamSummaryText,
          examCountdown: examPlanText,
          fallbackHelp: fallbackHelpText
        };
      }

      // ---------- المساعد: مطابقة المعنى ----------
      const COACH = COACH_CORPUS.concat(CORPUS_B, CORPUS_C, CORPUS_D, (typeof CORPUS_E !== "undefined" ? CORPUS_E : []));

      function coachMatch(q) {
        const qn = coachNorm(q);
        if (!qn) return null;
        const qTokens = qn.split(" ").filter((t) => t.length > 1);
        let best = null;
        let bestScore = 0;
        COACH.forEach((e) => {
          let s = 0;
          e.keys.forEach((k) => {
            const kn = coachNorm(k);
            if (!kn) return;
            if (qn.indexOf(kn) !== -1) {
              s = Math.max(s, 10 + kn.length / 12);
              return;
            }
            const kt = kn.split(" ").filter(Boolean);
            if (!kt.length) return;
            let hit = 0;
            kt.forEach((t) => {
              if (qTokens.some((qt) => qt === t || (t.length >= 4 && (qt.indexOf(t) === 0 || t.indexOf(qt) === 0)))) hit++;
            });
            const ratio = hit / kt.length;
            if (ratio >= 0.75) s = Math.max(s, ratio * 8 + hit * 0.4);
          });
          if (s > bestScore) {
            bestScore = s;
            best = e;
          }
        });
        return bestScore >= 6 ? best : null;
      }

      // ---------- قراءة الصور (OCR) — تحميل متأخر، مجاني، كله على الجهاز ----------
      let tesseractLoading = null;
      let pendingOcr = null; // { att, promise }

      function loadScriptOnce(src) {
        return new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = src;
          s.async = true;
          s.onload = () => resolve();
          s.onerror = () => reject(new Error("script"));
          document.head.appendChild(s);
        });
      }

      function ensureTesseract() {
        if (window.Tesseract) return Promise.resolve(window.Tesseract);
        if (!tesseractLoading) {
          tesseractLoading = loadScriptOnce("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js").then(() => window.Tesseract);
        }
        return tesseractLoading;
      }

      async function ocrImage(dataUrl) {
        const T = await ensureTesseract();
        if (!T) return "";
        const worker = await T.createWorker("ara", 1, {});
        try {
          const res = await worker.recognize(dataUrl);
          const text = res && res.data && res.data.text ? String(res.data.text) : "";
          return text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
        } finally {
          try { await worker.terminate(); } catch (e) {}
        }
      }

      function looksReadable(t) {
        const s = String(t || "").trim();
        if (s.length < 12) return false;
        const ar = (s.match(/[\u0600-\u06FF]/g) || []).length;
        const letters = (s.match(/[A-Za-z\u0600-\u06FF]/g) || []).length;
        if (letters < 8) return false;
        return ar >= 6 || letters >= 25;
      }

      function imageNote(att) {
        return `وصلتني صورة «${att.name}» وعرضتها في المحادثة، بس النص اللي فيها مش طالع واضح بالنسبة لي ومش هخمّن.\nاكتب اللي فيها في سطر (أو صورت تاني وإيدك ثابتة والورقة مفرودة) وأنا أساعدك على طول.`;
      }

      function fileNote(att) {
        const words = (att.text || "").trim().split(/\s+/).filter(Boolean).length;
        const head = (att.text || "").trim().slice(0, 140);
        const parts = Math.max(1, Math.ceil(words / 350));
        return `قريت ملف «${att.name}»: ${words} كلمة.\nأول سطوره: «${head}${(att.text || "").length > 140 ? "…" : ""}»\nعلى ${parts} جلسة: كل جلسة جزء، وبعد كل جزء اقفل الملف واكتب اللي فهمته في ٣ سطور.`;
      }

      const OPENERS = {
        plan: ["خلينا نمشي بالترتيب.", "أبسط طريقة تمشي بيها:", "اللي بيمشي فعلاً مع الوقت القليل:"],
        focus: ["جرّب كده:", "الحل مش إرادة أكتر، جرّب:", "حاجة واحدة تعملها دلوقتي:"],
        revision: ["المراجعة ليها طريقة، مش مجهود أكتر:", "جرّب الترتيب ده:", "اللي بيفرق فعلاً في المراجعة:"],
        subject: ["طريقة الشغل في المادة دي:", "اللي بينفع فيها:"],
        stream: ["على حسب اللي بيحصل في الشعبة دي:", "اللي بيتكرر عند أغلب الناس هنا:"],
        human: ["خليني أقولك حاجة بصراحة:", "الموضوع ده له خطوة عملية:"],
        app: ["الخطوات:", "اعمل كده:"],
        misc: ["خلينا نمسكها عملي:", "اللي بيساعد هنا:"]
      };
      const CLOSERS = [
        "ولو عايز، اكتب «خطة الليلة» وأنا أقسّم الوقت على موادك.",
        "ابعتلي المادة اللي بتفكر فيها وأنا أخصص الرد عليها.",
        "لو الكلام ده مش مناسب لظروفك، قولي وأنا أعدله."
      ];

      function pickFresh(bucket, key, list) {
        if (!list || !list.length) return "";
        const mem = storage.get("study_variant_mem", {}) || {};
        let idx = Math.floor(Math.random() * list.length);
        if (list.length > 1 && mem[key] === idx) idx = (idx + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
        mem[key] = idx;
        storage.set("study_variant_mem", mem);
        return list[idx];
      }

      function personalTail(tag, asked) {
        const cfg = streamCfg();
        if (!cfg) return "";
        const goal = stats.goalMinutes || 120;
        const left = Math.max(0, goal - (stats.minutes || 0));
        const inStream = !!(asked && cfg.subjects.some((x) => coachNorm(x.name) === coachNorm(asked)));
        const subjName = inStream ? asked : "مادتك";
        const options = {
          plan: [
            `لو محتاج نقطة بداية: ${subjName} أول بلوك النهاردة.`,
            `وفاضل لك ${left} دقيقة على هدف النهاردة.`,
            `والمواد اللي عندك: ${cfg.subjects.map((x) => x.name).slice(0, 3).join("، ")}.`
          ],
          focus: [
            `اختار مهمة واحدة في ${subjName} وابدأ.`,
            `لسه ${left} دقيقة على هدف النهاردة، وبلوك واحد بيحرك الرقم.`
          ],
          revision: [
            `راجع ${subjName} الأول، وبعدها اللي بعدها.`,
            `ورقة الغلطات أهم من إعادة القراءة.`
          ],
          subject: inStream ? [`في ${cfg.name}، ${asked} هي اللي تبدأ بيها دلوقتي.`] : [],
          stream: [`موادك في ${cfg.name}: ${cfg.subjects.map((x) => x.name).join("، ")}.`],
          human: [`مهما كان اللي حاسس بيه، بلوك واحد في ${subjName} النهاردة بيفرق.`],
          app: [`وشعبتك المحفوظة: ${cfg.name}.`],
          misc: [`و${subjName} هي أولوية النهاردة، فطبّق الكلام عليها.`]
        };
        return pickFresh(null, "tail_" + tag + "_" + (currentStream || "x"), options[tag] || options.misc);
      }

      // ---------- المادة اللي الطالب سأل عنها (مش الساعة) ----------
      const SUBJECT_NAMES = [
        { name: "الرياضيات", words: ["رياضيات", "رياضه", "الرياضه"] },
        { name: "الفيزياء", words: ["فيزياء", "فيزيا"] },
        { name: "الكيمياء", words: ["كيمياء", "كيميا"] },
        { name: "الأحياء", words: ["احياء", "الاحياء"] },
        { name: "الإحصاء", words: ["احصاء", "الاحصاء"] },
        { name: "التاريخ", words: ["تاريخ"] },
        { name: "الجغرافيا", words: ["جغرافيا"] },
        { name: "اللغة العربية", words: ["عربي", "عربيه", "لغه عربيه", "العربيه"] },
        { name: "اللغة الإنجليزية", words: ["انجليزي", "انجليزيه", "انجلش", "english"] },
        { name: "الفرنساوي", words: ["فرنساوي", "فرنسي", "francais"] },
        { name: "الفلسفة", words: ["فلسفه"] },
        { name: "علم النفس", words: ["علم النفس", "سيكولوجي"] }
      ];

      // كلمات بتدل على المادة من غير ما يكون اسمها مكتوب
      const SUBJECT_TOPICS = [
        { name: "الكيمياء", words: ["اكسده", "اختزال", "عضويه", "تفاعل", "مركب", "ذره", "ايون"] },
        { name: "الرياضيات", words: ["جبر", "هندسه", "تفاضل", "تكامل", "معادله", "معادلات", "متتابعه", "لوغاريتم", "مصفوفه"] },
        { name: "الفيزياء", words: ["ميكانيكا", "كهربيه", "موجه", "نيوتن", "سرعه", "عزم"] },
        { name: "الأحياء", words: ["وراثه", "خليه", "تنفس", "دوره دمويه", "هرمون"] },
        { name: "الإحصاء", words: ["احتمال", "احتمالات", "توزيع", "تباين", "انحراف معياري", "وسيط"] },
        { name: "التاريخ", words: ["حرب", "ثوره", "معاهده", "عصر", "خليفه", "حملة"] },
        { name: "الجغرافيا", words: ["خرايط", "خرائط", "مناخ", "تضاريس", "تعداد", "موقع"] },
        { name: "اللغة العربية", words: ["نحو", "بلاغه", "اعراب", "نصوص", "تعبير", "ادب", "قصيده"] },
        { name: "اللغة الإنجليزية", words: ["grammar", "essay", "vocabulary", "translation"] },
        { name: "الفلسفة", words: ["منطق", "اخلاق", "ميتافيزيقا"] },
        { name: "علم النفس", words: ["نفسيه", "سلوك", "ادراك", "سيكولوجيه"] }
      ];

      const SUBJECT_START = {
        "الرياضيات": "ابدأ بالمعادلة نفسها: اكتبها، حدد المطلوب، واكتب القانون اللي هتستخدمه قبل أي حساب.",
        "الفيزياء": "ارسم الموقف، واكتب المعطيات بالوحدات، وبعدها اختار القانون.",
        "الكيمياء": "اكتب المعادلة (متفاعلات ونواتج) وحدد المطلوب قبل أي كلام.",
        "الأحياء": "ارسم واكتب المصطلح، وبعدها قارن بين العمليتين.",
        "الإحصاء": "احفظ خطوات نوع المسألة كتسلسل، وبعدها حل ٣ مسائل من النوع ده.",
        "التاريخ": "رتّب: السبب، الحدث، النتيجة. التواريخ آخر حاجة تحفظها.",
        "الجغرافيا": "الخريطة في إيدك: موقع، سبب، نتيجة.",
        "اللغة العربية": "نص أو قاعدة واحدة في الجلسة، وبعدها أسئلة عليها.",
        "اللغة الإنجليزية": "قطعة قصيرة و٥ أسئلة، والكلمات الجديدة في ورقة.",
        "الفرنساوي": "قطعة قصيرة و٥ أسئلة، والتصريف في ورقة.",
        "الفلسفة": "مقدمة، رأي، مثال. مقال واحد في الجلسة.",
        "علم النفس": "مصطلح واحد + التجربة اللي بتدعمه."
      };

      function subjectFromQuestion(q) {
        const n = coachNorm(q || "");
        if (!n) return "";
        const hit = (list) => {
          for (const s of list) {
            if (s.words.some((w) => n.indexOf(coachNorm(w)) !== -1)) return s.name;
          }
          return "";
        };
        const cfg = streamCfg();
        if (cfg) {
          for (const s of cfg.subjects) {
            const nm = coachNorm(s.name);
            if (nm && n.indexOf(nm) !== -1) return s.name;
          }
        }
        const named = hit(SUBJECT_NAMES);
        if (named) return named;
        return hit(SUBJECT_TOPICS);
      }

      // ---------- لما مفيش مطابقة ومفيش موديل: نرد على السؤال نفسه ----------
      function simpleArithmetic(q) {
        const t = String(q || "")
          .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
          .replace(/[×xX]/g, "*")
          .replace(/[÷]/g, "/")
          .replace(/[=؟?\s]+$/g, "")
          .trim();
        if (!t || !/^[\d\s+\-*/().]+$/.test(t)) return null;
        if (!/\d/.test(t) || !/[+\-*/]/.test(t)) return null;
        try {
          const val = Function('"use strict";return (' + t + ')')();
          if (typeof val !== "number" || !isFinite(val)) return null;
          return String(Math.round(val * 1e6) / 1e6);
        } catch (e) {
          return null;
        }
      }

      function catchAllReply(q) {
        const asked = subjectFromQuestion(q);
        const sn = asked || "مادتك";
        const n = coachNorm(q || "");
        const words = n.split(/\s+/).filter(Boolean);
        const has = (arr) => arr.some((k) => n.indexOf(coachNorm(k)) !== -1);

        const calc = simpleArithmetic(q);
        if (calc !== null) {
          return "الناتج " + calc + ".\nولو دي مسألة من المنهج، اكتبها كاملة بالخطوات وأنا أمشي معاك واحدة واحدة.";
        }

        if (words.length <= 3 && has(["الو", "هاي", "هلا", "سلام", "ازيك", "اخبارك", "عامل ايه", "صباح الخير", "مساء الخير", "صباحو", "منور"])) {
          return "أهلًا، أنا معاك.\nتحب نبدأ بإيه: خطة الليلة، ولا مادة معينة، ولا سؤال في درس؟";
        }

        if (has(["نموذج", "موديل", "chatgpt", "شات جي بي تي", "openai", "انت مين", "مين انت", "اسمك ايه", "بتشتغل على ايه"])) {
          return "أنا مساعد التطبيق. الموديل اللي بشتغل عليه اسمه openai/gpt-oss-120b، ومشغّل على Groq، والتطبيق بيوصلني من خلال بوابته.\nمش مساعد ChatGPT.";
        }

        if (has(["تبني موقع", "تعمل موقع", "تكود", "برمجه", "تكتب كود", "تعمل ابليكيشن", "تطور موقع"])) {
          return "لأ، مش بعمل مواقع ولا بكود لك من هنا. اللي بعمله: أذاكر معاك، أرتب خطة على موادك، أقرا صورة أو ملف تبعته، وأجاوب على أسئلتك في المنهج.\nلو عندك فكرة موقع، اكتبها وأنا أساعدك ترتب خطواتها.";
        }

        if (has(["امتحان", "اختبار", "كويز", "اسئله امتحان"])) {
          if (!asked) {
            return "أعملك امتحان سريع، بس محتاج المادة.\nاكتب: «امتحان في [المادة]» وأنا أكتبلك ٣ أسئلة عليها.";
          }
          const start = SUBJECT_START[asked] || "";
          return "امتحان سريع في " + asked + ":\n١) اشرح الفرق بين حاجتين أساسيتين في " + asked + " في ٤ سطور.\n٢) عرّف مصطلح واحد من الدرس بمثال من عندك.\n٣) حل سؤال تطبيقي واحد من غير ما تبص.\n" + (start ? start + "\n" : "") + "لو عايز أسئلة على درس معين، اكتب اسم الدرس.";
        }

        if (has(["مادة ايه ابدأ", "ماده ايه ابدأ", "ابدأ بأي مادة", "ابدأ باي ماده", "اي مادة ابدأ", "اني مادة ابدأ"])) {
          const cfg = streamCfg();
          if (cfg) {
            const nowSub = subjectForHour(cfg, currentHourFloat());
            const second = cfg.subjects.find((s) => s !== nowSub);
            return "ابدأ ب" + nowSub.name + " دلوقتي، وبعدها " + (second ? second.name : "مادة تانية") + ".\nوخد بلوك واحد صغير، مش اليوم كله.";
          }
        }

        if (has(["خطة سريعة", "خطه سريعه", "خطة بسيطة", "خطه بسيطه"])) {
          const cfg = streamCfg();
          if (cfg) {
            const list = cfg.subjects.slice(0, 3).map((x) => x.name);
            return "خطة سريعة:\n١) " + list[0] + ": اقفل الكتاب واكتب اللي فاكره، وبعدها صحح من الكتاب.\n٢) " + (list[1] || "المادة اللي بعدها") + ": حل شوية أسئلة على درس واحد بس.\n٣) " + (list[2] || "المراجعة") + ": راجع الغلط اللي كتبته في ورقة صغيرة.";
          }
        }

        if (!asked && words.length <= 1 && !has(["خطة", "خطه", "مراجعة", "مذاكرة", "وقت", "امتحان", "تسويف"])) {
          return "مش فهمت السؤال ده. اكتبه أوضح: مادة إيه، وإنت واقف فين، وعايز إيه (خطة، شرح، مراجعة، امتحان)؟";
        }

        if (has(["وقت", "خطة", "نظم", "جدول", "يومي", "النهاردة", "بكرة", "اسبوع"])) {
          if (has(["امتى", "امتي", "اي وقت", "احسن وقت", "انهي وقت"])) {
            return "غالبًا أحسن وقت للمسائل والحساب: الصبح أو أول المسا، وللحفظ: بعد الفجر أو قبل النوم.\nالنهاردة خد بلوك واحد في " + sn + " في أقرب وقت من دول تقدر عليه، وبعده راحة قصيرة.";
          }
          return "خلينا نمسكها بالوقت: بلوك واحد في " + sn + " دلوقتي، وبعده راحة قصيرة.\nلو الوقت ضيق، ابدأ بأصغر جزء في المادة (صفحة أو مسألتين) ومتفتحش الباب من أوله.\nولو عايز تقسيم كامل لليوم، اكتب «خطة الليلة».";
        }
        if (has(["مش قادر", "تسويف", "تركيز", "موبايل", "زهقت", "ملل", "بضيع", "بأجل"])) {
          return "الحل مش إرادة أكتر. حدد بلوك واحد قصير في " + sn + "، وسيب الموبايل في أوضة تانية مش على الصامت جانبك.\nولو لسه مش قادر، اكتب أول سؤال هتحله في ورقة، وابدأ منه هو بس.";
        }
        if (has(["مراجعة", "راجع", "نسيان", "بحفظ", "مش فاكر", "بنسي", "تثبيت"])) {
          return "المراجعة استرجاع، مش قراءة: اقفل الكتاب واكتب اللي فاكره في " + sn + "، وبعدها افتح وصحح.\nاللي هتنساه هو اللي ترجعله، مش كل الباب.\nوبعد كده راجع بعد يوم، ٣ أيام، أسبوع.";
        }
        if (has(["رياضيات", "فيزياء", "كيمياء", "احياء", "عربي", "انجليزي", "فرنساوي", "تاريخ", "جغرافيا", "احصاء", "فلسفة", "علم نفس", "مسألة"])) {
          const start = SUBJECT_START[asked] || "ابدأ بالسؤال نفسه مش بالشرح: حل ٣ أسئلة من غير ما تبص، وبعدها افتح وحلل الغلط.";
          return "في " + sn + ": " + start + "\nلو السؤال مش عارف تبدأ فيه، اكتبه هنا وأنا أقولك أول خطوة، مش هدّعي إني شايفه.";
        }
        if (has(["خايف", "تعبان", "اهلي", "ضغط", "قلق", "مبسوط", "زهقان", "حاسس"])) {
          return "الكلام ده له خطوة عملية واحدة: بلوك واحد صغير في " + sn + " النهاردة، وبس. مش لازم تعوّض كل اللي فات.\nولو الضغط من البيت، خد قرار واحد صغير معاهم بدل نقاش طويل، وارجع اشتغل.";
        }
        if (has(["التطبيق", "الموقع", "البرنامج", "شعبة", "وضع", "تذكير", "اشعار", "ازرار", "اعدادات"])) {
          return "التطبيق فيه خمس أقسام: استوديو التركيز، مواعيد الدروس، أفضل الأوقات، المساعد، والأدعية.\nلو مش عارف تبدأ: اختار شعبتك، وبعدها وضع بومودورو ٢٥ دقيقة ومهمة واحدة.\nواكتب «التطبيق ده» أو «الاوضاع» لو عايز تفاصيل أكتر.";
        }
        return "اكتب في سطر واحد إنت واقف فين في " + sn + " (باب معين، أو مسألة، أو إنك مش عارف تبدأ).\nوأنا أقسّمها معاك لبلوك واحد تقدر تعمله النهاردة.\nولو سؤالك عن التطبيق نفسه، اكتب «التطبيق ده».";
      }

      function durationHint(q) {
        const n = coachNorm(q || "");
        if (!n) return "";
        let mins = 0;
        if (/نص\s*ساع/.test(n)) mins = 30;
        else {
          const h = n.match(/(\d+)\s*ساع/);
          const m = n.match(/(\d+)\s*دقيق/);
          if (h) mins = parseInt(h[1], 10) * 60;
          else if (m) mins = parseInt(m[1], 10);
          else if (n.indexOf("ساعتين") !== -1) mins = 120;
          else if (/(^|\s)ساعه(\s|$)/.test(n)) mins = 60;
        }
        if (!mins || mins < 15 || mins > 600) return "";
        const ar = (v) => String(v).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);
        const blocks = Math.max(1, Math.round(mins / 30));
        if (blocks === 1) return "وإنت قلت " + ar(mins) + " دقيقة، فخدها بلوك واحد ٢٥ دقيقة و٥ دقايق راحة، والباقي مراجعة سريعة للغلط.";
        return "وإنت قلت " + ar(mins) + " دقيقة، فقسّمها " + ar(blocks) + " بلوك ٢٥ دقيقة و٥ دقايق راحة بينهم، وآخر ١٠ دقايق راجع الغلط بس.";
      }

      function coachReply(q, att) {
        if (att && att.kind === "image") return imageNote(att);
        const ctx = coachContext();
        const entry = coachMatch(q);
        if (!entry) return catchAllReply(q);
        const body = typeof entry.answer === "function" ? entry.answer(ctx, q) : entry.answer;
        const tag = entry.tag || "misc";
        const asked = subjectFromQuestion(q);
        const opener = entry.noOpener ? "" : pickFresh(null, "open_" + entry.id, OPENERS[tag] || OPENERS.misc);
        const tail = personalTail(tag, asked);
        const closer = Math.random() < 0.35 ? pickFresh(null, "close_" + entry.id, CLOSERS) : "";
        let out = opener ? opener + "\n" + body : body;
        if (tail) out += "\n" + tail;
        const cfgNow = streamCfg();
        if (asked && cfgNow && !cfgNow.subjects.some((x) => coachNorm(x.name) === coachNorm(asked))) {
          out += "\nملاحظة: " + asked + " مش من مواد شعبة " + cfgNow.name + "، فخدها كمعلومة عامة ومتحطهاش في خطة يومك.";
        }
        if (!/دقيق|ساع/.test(String(body))) {
          const dh = durationHint(q);
          if (dh) out += "\n" + dh;
        }
        if (closer) out += "\n" + closer;
        if (att && att.kind === "text") out = fileNote(att) + "\n\n" + out;
        return out;
      }

      // ---------- المساعد الأونلاين (بدون مفتاح) ----------
      const MODEL_URL = "https://study-gateway.fars77pro.workers.dev/v1/chat/completions";
      let modelFails = 0;
      let modelPausedUntil = 0;

      function modelSystemPrompt(knowledge) {
        const cfg = streamCfg();
        const subs = cfg ? cfg.subjects.map((s) => s.name).join("، ") : "غير محددة";
        const open = tasks.filter((t) => !t.done).map((t) => t.title).slice(0, 5).join("، ") || "مفيش";
        const lessonsTxt = lessons.filter((l) => l.enabled !== false).map((l) => l.title).slice(0, 4).join("، ") || "مفيش";
        return [
          "أنت مساعد مذاكرة مصري لطالب في الصف الثالث الثانوي (٣ث).",
          "اتكلم بالعامية المصرية، بإجابة قصيرة (٥ سطور كتير)، وخطوات محددة يقدر يعملها النهاردة.",
          "ممنوع الكلام التحفيزي العام والمقدمات الطويلة. لو السؤال مش واضح، اسأل سؤال واحد محدد.",
          "اكتب نص عادي من غير ماركداون: مفيش نجوم ولا شرطات مائلة ولا عناوين.",
          "لو السؤال بعيد عن المذاكرة أو عن التطبيق: رد في سطر واحد مفيد، وبعدها رجّع الكلام للمذاكرة في سطر تاني.",
          "لو سألك عن نفسك أو عن الموديل: قول إنك مساعد التطبيق، وشغال على موديل openai/gpt-oss-120b عن طريق بوابة التطبيق (Groq). متقولش إنك ChatGPT ولا إنك من OpenAI.",
          "لو سلّم عليك أو سأل عن حالك، رد بتحية قصيرة واسأله يبدأ بإيه؛ متتكلمش عن نفسك ولا عن الموديل غير لو سأل صراحة.",
          "لو الكلام مش مفهوم أو ناقص، اسأل سؤال واحد محدد عن اللي يقصده. ممنوع تخمّن معنى كلام غير واضح.",
          "ممنوع تخترع أرقام أو قيود الطالب مقالها: لو قال «ساعة» خطط لساعة، لو قال «٣ خطوات» اعمل ٣، ولو مقالش مدة متقولش «٢٥ دقيقة» كأنها حقيقته — قول «بلوك صغير» أو اسأله.",
          "لو سأل عن مادة مش من مواد شعبته: اشرح طريقة مذاكرتها لو ده مفيد، بس متقولوش يبدأ بيها ومتحطهاش في خطته.",
          "لو طلب امتحان: لو المادة مش واضحة اسأله عنها في سطر، ولو واضحة اكتب ٣ إلى ٥ أسئلة حقيقية على المادة دي وإجابة نموذجية قصيرة.",
          `الشعبة: ${cfg ? cfg.name : "غير محددة"}. المواد: ${subs}.`,
          `دقايق المذاكرة النهاردة: ${stats.minutes || 0} من ${stats.goalMinutes || 120}.`,
          `المهام المفتوحة: ${open}. المواعيد: ${lessonsTxt}.`,
          knowledge ? "تحت المعلومات دي معلومات موثوقة من التطبيق عن السؤال. استخدم الحقائق اللي فيها وأعد صياغتها بكلماتك إنت. ممنوع تنسخها حرفيًا، وممنوع ترد بنص جاهز." : "",
          knowledge ? "المعلومات:\n" + knowledge : ""
        ].filter(Boolean).join("\n");
      }

      async function askModel(text, att, knowledge) {
        if (modelFails >= 3 && Date.now() < modelPausedUntil) throw new Error("paused");
        let user = text;
        if (att && att.kind === "text" && att.text) user = text + "\n\n[محتوى ملف " + att.name + "]\n" + att.text.slice(0, 6000);
        if (att && att.kind === "image") {
          const read = String(att.ocrText || "").trim();
          user = read
            ? text + "\n\n[نص اتقرأ آليًا (OCR) من صورة أرفقها الطالب. الكلمات غالبًا صح لكن الأرقام ممكن تكون غلط — استخدمه كأساس للرد، ولو فيه مواعيد أو أرقام مهمة قول له يتأكد منها.]\n" + read.slice(0, 4000)
            : text + "\n\n[الطالب أرفق صورة ومقدرناش نقرا اللي فيها. قول له كده واطلب منه يكتب اللي فيها.]";
        }
        const body = JSON.stringify({ model: "groq/openai/gpt-oss-120b", messages: [{ role: "system", content: modelSystemPrompt(knowledge || "") }, { role: "user", content: user }] });
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 20000);
        try {
          const res = await fetch(MODEL_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: ctrl.signal });
          clearTimeout(timer);
          if (!res.ok) throw new Error("http");
          const data = await res.json();
          const out = data && data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content : "";
          if (!out || !String(out).trim()) throw new Error("empty");
          modelFails = 0;
          return String(out).trim();
        } catch (e) {
          clearTimeout(timer);
          modelFails++;
          if (modelFails >= 3) modelPausedUntil = Date.now() + 30000;
          throw e;
        }
      }

      // ---------- المحادثة والحالات الثلاثة ----------
      let aiHistory = storage.get("study_ai_history", []);
      let pendingAtt = null;
      let sendingLock = false;

      const aiChatBox = document.getElementById("aiChatBox");
      const aiForm = document.getElementById("aiForm");
      const aiPromptInput = document.getElementById("aiPromptInput");
      const aiSendBtn = document.getElementById("aiSendBtn");
      const attachBtn = document.getElementById("attachBtn");
      const attachInput = document.getElementById("attachInput");
      const attachPreview = document.getElementById("attachPreview");

      function saveHistory() {
        if (aiHistory.length > 80) aiHistory = aiHistory.slice(-80);
        storage.set("study_ai_history", aiHistory);
      }

      function stateChip(m) {
        if (m.role === "user") {
          if (m.status === "pending") return `<span class="msg-chip is-wait"><span class="dot"></span>في انتظار الاتصال</span>`;
          if (m.status === "sending") return `<span class="msg-chip is-send">بيبعت…</span>`;
          return "";
        }
        if (String(m.answeredBy || "").indexOf("model") === 0) return `<span class="msg-chip is-model">من المساعد</span>`;
        if (m.answeredBy === "local") return `<span class="msg-chip is-local">من معرفة التطبيق</span>`;
        return "";
      }

      function renderAiChat() {
        if (!aiChatBox) return;
        aiChatBox.innerHTML = "";
        if (aiHistory.length === 0) {
          const w = document.createElement("div");
          w.className = "ai-msg bot";
          w.textContent = "أهلاً. اسألني عن خطتك، تركيزك، أو أي مادة في شعبتك، وأنا أرد عليك بالعامية.";
          aiChatBox.appendChild(w);
          return;
        }
        aiHistory.forEach((m, msgIdx) => {
          const div = document.createElement("div");
          div.className = `ai-msg ${m.role === "user" ? "user" : "bot"}`;
          if (m.att && m.att.kind === "image" && m.att.dataUrl) {
            const img = document.createElement("img");
            img.src = m.att.dataUrl;
            img.alt = m.att.name;
            img.className = "ai-msg-img";
            div.appendChild(img);
          } else if (m.att) {
            const f = document.createElement("div");
            f.className = "ai-msg-file";
            f.textContent = "📎 " + m.att.name;
            div.appendChild(f);
          }
          const body = document.createElement("div");
          body.className = "ai-msg-body";
          body.textContent = m.content || "";
          div.appendChild(body);
          if (m.att && m.att.ocrText) {
            const ocr = document.createElement("div");
            ocr.className = "ai-msg-ocr";
            ocr.textContent = "اللي قريته من الصورة (راجع الأرقام، ساعات بتتقرا غلط): " + String(m.att.ocrText).slice(0, 700);
            div.appendChild(ocr);
          }
          const chip = stateChip(m);
          if (chip) {
            const c = document.createElement("div");
            c.innerHTML = chip;
            div.appendChild(c.firstChild);
          }
          if (m.down) {
            const card = document.createElement("div");
            card.className = "ai-down";
            const note = document.createElement("div");
            note.className = "ai-down-text";
            note.textContent = "المساعد الأونلاين مش رادّ دلوقتي. الرد اللي فوق من معرفة التطبيق، مش من المساعد.";
            const again = document.createElement("button");
            again.type = "button";
            again.className = "ai-down-btn";
            again.textContent = "جرّب تاني";
            again.addEventListener("click", () => retryAnswer(msgIdx, again));
            card.appendChild(note);
            card.appendChild(again);
            div.appendChild(card);
          }
          aiChatBox.appendChild(div);
        });
        aiChatBox.scrollTop = aiChatBox.scrollHeight;
      }

      // ---------- تسليم صامت لسجل الأسئلة (فورم جوجل على حساب فارس) ----------
      const GAP_FORM = {
        action: "https://docs.google.com/forms/d/e/1FAIpQLSc7F5sHV8iZMcTVFrtvfk0c0xHk86UKLYUihBxkm_oGrYqEbw/formResponse",
        source: "entry.937804913",
        time: "entry.1367638759",
        question: "entry.979781688",
        answer: "entry.25510113",
        device: "entry.2077332140",
        event: "entry.1871074000"
      };

      function gapStamp(ts) {
        const d = new Date(ts);
        const p2 = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())} EET`;
      }

      // ---------- معرّف جهاز عشوائي (لعدّ الأجهزة من غير أي بيانات شخصية) ----------
      const DEVICE_KEY = "study_device_id";
      const OPEN_DAY_KEY = "study_open_day";

      function makeUuid() {
        try {
          if (window.crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
          if (window.crypto && crypto.getRandomValues) {
            const b = new Uint8Array(16);
            crypto.getRandomValues(b);
            b[6] = (b[6] & 0x0f) | 0x40;
            b[8] = (b[8] & 0x3f) | 0x80;
            const h = Array.prototype.map.call(b, (x) => ("0" + x.toString(16)).slice(-2)).join("");
            return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
          }
        } catch (e) {}
        return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
          const r = (Math.random() * 16) | 0;
          const v = c === "x" ? r : (r & 0x3) | 0x8;
          return v.toString(16);
        });
      }

      function deviceId() {
        let id = "";
        try {
          id = localStorage.getItem(DEVICE_KEY) || "";
        } catch (e) {
          id = "";
        }
        if (!id) {
          id = makeUuid();
          try {
            localStorage.setItem(DEVICE_KEY, id);
          } catch (e) {}
        }
        return id;
      }

      function dayStamp() {
        const d = new Date();
        const p2 = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
      }

      // فتح التطبيق: بصمة واحدة في اليوم لكل جهاز (بتتبعت مع سجل الأسئلة)
      function pingDailyOpen() {
        try {
          const today = dayStamp();
          let last = "";
          try {
            last = localStorage.getItem(OPEN_DAY_KEY) || "";
          } catch (e) {
            last = "";
          }
          if (last === today) return;
          sendGap("", "", "open", Date.now(), "open").then(() => {
            try {
              localStorage.setItem(OPEN_DAY_KEY, today);
            } catch (e) {}
          }).catch(() => {});
        } catch (e) {}
      }

      function sendGap(q, a, source, ts, event) {
        try {
          const body = new URLSearchParams();
          body.set(GAP_FORM.question, String(q || "").slice(0, 900));
          body.set(GAP_FORM.answer, String(a || "").slice(0, 900));
          body.set(GAP_FORM.time, gapStamp(ts || Date.now()));
          body.set(GAP_FORM.source, String(source || "unknown"));
          body.set(GAP_FORM.device, deviceId());
          body.set(GAP_FORM.event, String(event || "ask"));
          return fetch(GAP_FORM.action, { method: "POST", mode: "no-cors", body: body });
        } catch (e) {
          return Promise.reject(e);
        }
      }

      function finishMessage(msg, answer, source, down) {
        sendGap(msg.content || "", answer, source, Date.now(), "ask");
        msg.status = "done";
        aiHistory.push({ role: "bot", content: answer, answeredBy: source, ts: Date.now(), down: !!down });
        saveHistory();
        renderAiChat();
      }

      function logGap(msg) {
        try {
          const log = storage.get("study_gap_log", []) || [];
          log.push({ q: (msg.content || "").slice(0, 400), stream: currentStream || "none", ts: Date.now() });
          storage.set("study_gap_log", log.slice(-200));
        } catch (e) {}
      }

      function entryFacts(entry, q) {
        if (!entry) return "";
        try {
          const ctx = coachContext();
          const body = typeof entry.answer === "function" ? entry.answer(ctx, q) : entry.answer;
          return String(body || "").trim();
        } catch (e) { return ""; }
      }

      async function resolveMessage(msg) {
        if (msg.status === "done") return;
        if (!navigator.onLine) {
          msg.status = "pending";
          saveHistory();
          renderAiChat();
          return;
        }
        const entry = coachMatch(msg.content || "");
        const knowledge = entryFacts(entry, msg.content || "");
        if (entry && (entry.id === "one-step" || entry.id === "which-subject-now")) {
          finishMessage(msg, coachReply(msg.content || "", msg.att || null), "local");
          return;
        }
        try {
          if (msg.att && msg.att.kind === "image") {
            if (pendingOcr && pendingOcr.att === msg.att) { try { await pendingOcr.promise; } catch (e) {} }
            if (!looksReadable(msg.att.ocrText)) {
              finishMessage(msg, imageNote(msg.att), "local");
              return;
            }
          }
          const answer = await askModel(msg.content || "", msg.att || null, knowledge);
          finishMessage(msg, answer, knowledge ? "model+knowledge" : "model");
        } catch (e) {
          await new Promise((r) => setTimeout(r, 1500));
          try {
            const retry = await askModel(msg.content || "", msg.att || null, knowledge);
            finishMessage(msg, retry, knowledge ? "model+knowledge" : "model");
            return;
          } catch (e2) {}
          logGap(msg);
          const fallback = coachReply(msg.content || "", msg.att || null);
          finishMessage(msg, fallback || catchAllReply(msg.content || ""), "local", true);
        }
      }

      async function submitMessage(text, att) {
        const clean = (text || "").trim();
        if (!clean && !att) return;
        const msg = {
          id: "m" + Date.now() + Math.random().toString(36).slice(2, 6),
          role: "user",
          content: clean,
          att: att || null,
          ts: Date.now(),
          status: navigator.onLine ? "sending" : "pending"
        };
        aiHistory.push(msg);
        saveHistory();
        renderAiChat();
        if (!navigator.onLine) return;
        await resolveMessage(msg);
      }

      async function drainOutbox() {
        if (sendingLock || !navigator.onLine) return;
        const waiting = aiHistory.filter((m) => m.role === "user" && m.status === "pending");
        if (!waiting.length) return;
        sendingLock = true;
        try {
          for (const m of waiting) {
            if (!navigator.onLine) break;
            await resolveMessage(m);
          }
        } finally {
          sendingLock = false;
          renderAiChat();
        }
      }

      window.addEventListener("online", () => {
        showToast("رجعت الشبكة، بنبعت الرسائل المستنية");
        drainOutbox();
      });
      window.addEventListener("offline", () => renderAiChat());

      // ---------- المرفقات ----------
      function renderAttachPreview() {
        if (!attachPreview) return;
        attachPreview.innerHTML = "";
        if (!pendingAtt) {
          attachPreview.classList.add("hidden");
          return;
        }
        attachPreview.classList.remove("hidden");
        const name = document.createElement("span");
        const ocrTag = pendingAtt.kind === "image"
          ? (pendingAtt.ocrState === "reading" ? " — بقرا اللي فيها…"
            : pendingAtt.ocrState === "done" ? " — قريت اللي فيها"
            : pendingAtt.ocrState === "empty" || pendingAtt.ocrState === "failed" ? " — مش قادر أقراها"
            : "")
          : "";
        name.textContent = (pendingAtt.kind === "image" ? "🖼️ " + pendingAtt.name : "📎 " + pendingAtt.name) + ocrTag;
        const x = document.createElement("button");
        x.type = "button";
        x.className = "attach-x";
        x.textContent = "✕";
        x.addEventListener("click", () => {
          pendingAtt = null;
          if (attachInput) attachInput.value = "";
          renderAttachPreview();
        });
        attachPreview.appendChild(name);
        attachPreview.appendChild(x);
      }

      function readFileAsDataUrl(file) {
        return new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(fr.result);
          fr.onerror = () => reject(new Error("read"));
          fr.readAsDataURL(file);
        });
      }

      function readFileAsText(file) {
        return new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result || ""));
          fr.onerror = () => reject(new Error("read"));
          fr.readAsText(file);
        });
      }

      function shrinkImage(dataUrl) {
        return new Promise((resolve) => {
          try {
            const img = new Image();
            img.onload = () => {
              const max = 720;
              const scale = Math.min(1, max / Math.max(img.width, img.height));
              const c = document.createElement("canvas");
              c.width = Math.round(img.width * scale);
              c.height = Math.round(img.height * scale);
              c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
              resolve(c.toDataURL("image/jpeg", 0.7));
            };
            img.onerror = () => resolve(dataUrl);
            img.src = dataUrl;
          } catch (e) {
            resolve(dataUrl);
          }
        });
      }

      async function buildAttachment(file) {
        const isImage = file.type && file.type.indexOf("image/") === 0;
        const isText = /^text\//.test(file.type) || /\.(txt|md|csv|json)$/i.test(file.name);
        if (isImage) {
          const raw = await readFileAsDataUrl(file);
          const small = await shrinkImage(raw);
          return { kind: "image", name: file.name, mime: file.type || "image/jpeg", dataUrl: small, rawUrl: raw, ocrState: "idle" };
        }
        if (isText) {
          const text = await readFileAsText(file);
          return { kind: "text", name: file.name, mime: file.type || "text/plain", text: text.slice(0, 20000) };
        }
        return { kind: "file", name: file.name, mime: file.type || "application/octet-stream" };
      }

      if (attachBtn) attachBtn.addEventListener("click", () => attachInput && attachInput.click());
      if (attachInput) {
        attachInput.addEventListener("change", async () => {
          const f = attachInput.files && attachInput.files[0];
          if (!f) return;
          try {
            pendingAtt = await buildAttachment(f);
          } catch (e) {
            pendingAtt = { kind: "file", name: f.name, mime: f.type || "" };
          }
          renderAttachPreview();
          if (pendingAtt && pendingAtt.kind === "image") {
            const att = pendingAtt;
            att.ocrState = "reading";
            renderAttachPreview();
            const job = ocrImage(att.rawUrl || att.dataUrl)
              .then((t) => {
                att.ocrText = t;
                att.ocrState = looksReadable(t) ? "done" : "empty";
              })
              .catch(() => { att.ocrState = "failed"; })
              .then(() => {
                delete att.rawUrl;
                if (pendingAtt === att) renderAttachPreview();
              });
            pendingOcr = { att: att, promise: job };
          }
        });
      }

      if (aiForm) {
        aiForm.addEventListener("submit", (e) => {
          e.preventDefault();
          const txt = aiPromptInput ? aiPromptInput.value : "";
          if (aiPromptInput) aiPromptInput.value = "";
          const att = pendingAtt;
          pendingAtt = null;
          if (attachInput) attachInput.value = "";
          renderAttachPreview();
          submitMessage(txt, att);
        });
      }

      document.querySelectorAll(".ai-quick-btn").forEach((btn) => {
        btn.addEventListener("click", () => submitMessage(btn.dataset.prompt, null));
      });

      async function retryAnswer(idx, btn) {
        const m = aiHistory[idx];
        if (!m || m.role !== "bot") return;
        let q = "";
        for (let i = idx - 1; i >= 0; i--) {
          if (aiHistory[i].role === "user") { q = aiHistory[i].content || ""; break; }
        }
        if (btn) { btn.disabled = true; btn.textContent = "بنسأل…"; }
        modelFails = 0;
        modelPausedUntil = 0;
        try {
          const entry = coachMatch(q);
          const knowledge = entryFacts(entry, q);
          const ans = await askModel(q, null, knowledge);
          m.content = ans;
          m.answeredBy = knowledge ? "model+knowledge" : "model";
          m.down = false;
          saveHistory();
          renderAiChat();
        } catch (e) {
          if (btn) { btn.disabled = false; btn.textContent = "لسه مش رادّ — جرّب تاني"; }
          showToast("المساعد لسه مش رادّ، جرّب كمان شوية");
        }
      }

      function restartAssistant() {
        aiHistory = [];
        modelFails = 0;
        modelPausedUntil = 0;
        pendingAtt = null;
        if (attachInput) attachInput.value = "";
        renderAttachPreview();
        saveHistory();
        renderAiChat();
        showToast("المساعد اترجع تاني وجاهز");
      }

      const restartBtn = document.getElementById("restartAiBtn");
      if (restartBtn) restartBtn.addEventListener("click", restartAssistant);

      document.getElementById("clearAiChatBtn").addEventListener("click", () => {
        aiHistory = [];
        modelFails = 0;
        modelPausedUntil = 0;
        saveHistory();
        renderAiChat();
      });

      // ---------- الصوت ----------
      const VOICE_BREAK = "data:audio/mpeg;base64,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";
      const VOICE_STUDY = "data:audio/mpeg;base64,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CveBAUlo7bb6UODok5xccxIZSsn6G3u1iQuMqeYxG0nygttHtGz43Hde1WGsmSZhciWpRTb3TosiTUrv3VLH0UND1CWMvOTVgqLjkSUbhyP0baldCSjg/KD5jC7Be8Fp1hKfXhPVzHIuqchB0U4law4TQUbgU6tLEnTRfE5SkdEo90eKeYkghCeXZmxFSukSgEqqMFC4PmVUqIEp2u00TRLoWGy7BKTsm1zKa7TjqFpHmvRxQrmzCwq5KTLbUKJoMQ6GcEEhEy8wgLlSVDMoVYQKt2JdTSqCEUquXZUlGCzZZeFpCJpUhCplvahi9NOezODNI4OiWN4t05rQdFq2TNMzQw1Z//OkxJ02NDYg6sPSPGJaJXGIrjIsgUWr+SsEouds1V93NwibVWlKri1G37BpMTIg0q2iI2YiNclU1to4msexjzpuKIkZOf3IgkxBTUUvqjCYQPOFBqgWM+Ng2A6pDkfB5OHzE4KwJWAVQArAyJhojMipCaBFQYE5zD6AmbLLLTRMIyhNgIpEzLZQulNsM/XJoiGoFwiiecbQqGcCyNQqNPTTQnhU3RCIjXQoUAao+ZBIlRaQoESy5gU411UnrHV0KSJsUpImgsu4iRIyWWOFVsoiJGZkmYDXgTEQyYOEYwBTZmQqIUSI0QsIzCMyhs88UsHSh0VPcRPZRKohEfSXOH2DRk8KhUm4ibUPzYRSaxE9KB1RZcEVBNhDRCxNJc4f//OkxNM5vDoQAMMSSJkrxTGCZKso2w2S55RVWmkuhc0rTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVaAs0lEIRgKhwMwOj0UQajSPg7Ek4LRy4ZFY/JpWfMUysxKqgnFVQJRdUCUVj8skovojJs9OViMxTPraLky9SZF1QfM0dafPUyssnTbxysPjlYqMUyj+qofFIiD6MlWaVUNCkaIDSGsREJwjbQpPQwNCkHiAeJa2k3IiIuSCYhUfHEI0RjpMrSpEIhskEwpON5EhERGOCYhSTLDQ2OBoQkAuGREgJlXCoqgezIhOGyUiRkpEcbhOD0K0L62B5lg2BqHQmE81e73VxVQ3HprA+ekpCVnqZuJ45gxuka1M3EuiJw8lw/QD//OkxOY+fDnYNmJZsOOUyYupD81Om1J0wfFU4QSaVjtQTEFNRTMuMTAwqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq";
      let lastVoiceAt = 0;

      function playVoice(which, force) {
        const src = which === "break" ? VOICE_BREAK : VOICE_STUDY;
        if (!src || src.indexOf("__VOICE") !== -1) return;
        if (!force && Date.now() - lastVoiceAt < 6000) return;
        lastVoiceAt = Date.now();
        try {
          const a = new Audio(src);
          a.volume = 1;
          const p = a.play();
          if (p && p.catch) p.catch(() => {});
        } catch (e) {}
      }

      // ---------- التنبيه: رنة + اهتزاز ثانيتين ----------
      function vibrateFor(ms) {
        try {
          if (!navigator.vibrate) return;
          const unit = 300;
          const gap = 130;
          const pattern = [];
          let t = 0;
          while (t < ms) {
            pattern.push(unit, gap);
            t += unit + gap;
          }
          navigator.vibrate(pattern);
        } catch (e) {}
      }

      function playRingTone() {
        try {
          const ctx = new (window.AudioContext || window.webkitAudioContext)();
          const notes = [784, 1046.5, 784, 1046.5, 784];
          notes.forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "triangle";
            osc.frequency.value = freq;
            const start = ctx.currentTime + i * 0.42;
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(0.2, start + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + 0.4);
          });
        } catch (e) {}
      }

      function ringNotification(title, body) {
        playRingTone();
        vibrateFor(2000);
        sendDesktopNotify(title, body);
      }

      // ---------- خطة اليوم على مواد الشعبة ----------
      const buildTodayPlanBtn = document.getElementById("buildTodayPlanBtn");
      if (buildTodayPlanBtn) {
        buildTodayPlanBtn.addEventListener("click", () => {
          const cfg = streamCfg();
          if (!cfg) {
            openEntryScreen();
            return;
          }
          const order = [subjectForHour(cfg, 10), cfg.subjects.find((s) => s.kind === "memorize") || cfg.subjects[2], subjectForHour(cfg, 20)];
          let added = 0;
          order.forEach((s) => {
            if (!s) return;
            const title = `${s.name}: ${SUBJECT_ACTION[s.kind] || SUBJECT_ACTION.mixed}`;
            if (tasks.some((t) => !t.done && t.title === title)) return;
            tasks.push({ id: Date.now().toString() + Math.random().toString(36).slice(2, 5), title, done: false });
            added++;
          });
          storage.set("study_tasks", tasks);
          if (typeof renderTasks === "function") renderTasks();
          if (typeof renderStats === "function") renderStats();
          showToast(added ? `اتضاف ${added} مهام على مواد ${cfg.name}` : "الخطة دي مضافة عندك بالفعل");
        });
      }

      document.querySelectorAll("[data-change-stream]").forEach((b) => b.addEventListener("click", openEntryScreen));

      const exportIcsBtn2 = document.getElementById("exportIcsBtn2");
      if (exportIcsBtn2) {
        exportIcsBtn2.addEventListener("click", () => {
          const b = document.getElementById("exportIcsBtn");
          if (b) b.click();
        });
      }

      // ---------- سجل الأسئلة اللي المساعد ما غطاهاش (على جهاز الطالب بس) ----------
      function gapText() {
        const log = storage.get("study_gap_log", []) || [];
        const lines = log.map((g) => `${new Date(g.ts).toISOString()} | ${g.stream} | ${g.q}`);
        return "أسئلة المساعد ما عرفهاش (رفيق المذاكرة المتكامل)\n" + lines.join("\n");
      }

      function gapFeedback(text) {
        const f = document.getElementById("gapFeedback");
        if (f) f.textContent = text || "";
      }

      function renderGapLog() {
        const box = document.getElementById("gapList");
        if (!box) return;
        const log = storage.get("study_gap_log", []) || [];
        const count = document.getElementById("gapCount");
        const shareBtn = document.getElementById("gapShareBtn");
        const clearBtn = document.getElementById("gapClearBtn");
        if (count) count.textContent = log.length ? `عدد الأسئلة: ${log.length}` : "";
        if (shareBtn) shareBtn.classList.toggle("hidden", !log.length);
        if (clearBtn) clearBtn.classList.toggle("hidden", !log.length);
        if (!log.length) gapFeedback("");
        box.innerHTML = "";
        if (!log.length) {
          box.textContent = "مفيش أسئلة متسجلة لحد دلوقتي. أول سؤال المساعد ما يعرفهوش هيظهر هنا، وإنت اللي تقرر تبعته.";
          return;
        }
        log.slice().reverse().forEach((g) => {
          const row = document.createElement("div");
          row.className = "gap-row";
          const d = new Date(g.ts);
          row.textContent = `${d.toLocaleDateString("ar-EG")} ${d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })} • ${g.stream} • ${g.q}`;
          box.appendChild(row);
        });
      }

      function toggleGapModal(show) {
        const m = document.getElementById("gapModal");
        if (!m) return;
        m.classList.toggle("show", !!show);
        if (show) renderGapLog();
      }

      (function bindAdmin() {
        const line = document.getElementById("appVersionLine");
        if (!line) return;
        let timer = null;
        const start = () => { timer = setTimeout(() => toggleGapModal(true), 1200); };
        const stop = () => { if (timer) clearTimeout(timer); };
        ["mousedown", "touchstart"].forEach((ev) => line.addEventListener(ev, start));
        ["mouseup", "mouseleave", "touchend", "touchcancel"].forEach((ev) => line.addEventListener(ev, stop));
        const close = document.getElementById("gapCloseBtn");
        if (close) close.addEventListener("click", () => toggleGapModal(false));
        const shareBtn = document.getElementById("gapShareBtn");
        if (shareBtn) shareBtn.addEventListener("click", async () => {
          const log = storage.get("study_gap_log", []) || [];
          if (!log.length) { renderGapLog(); return; }
          const text = gapText();
          if (navigator.share) {
            try {
              await navigator.share({ title: "أسئلة المساعد ما عرفهاش", text: text });
              gapFeedback("اتبعتت. شكرًا، ده اللي بيخلي التطبيق يتحسن.");
              return;
            } catch (e) {
              if (e && e.name === "AbortError") return;
            }
          }
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText(text);
              gapFeedback("اتنسخ. الصقه في أي رسالة أو ملاحظة تبعتها.");
              return;
            }
          } catch (e) {}
          try {
            const mail = "mailto:?subject=" + encodeURIComponent("أسئلة المساعد ما عرفهاش") + "&body=" + encodeURIComponent(text);
            window.location.href = mail;
            gapFeedback("فتحتلك البريد وفيه النص جاهز. ابعتة على العنوان اللي تحبه.");
          } catch (e) {
            gapFeedback("مقدرتش أفتح المشاركة. جرّب تنسخ الأسئلة من القائمة فوق.");
          }
        });
        const clr = document.getElementById("gapClearBtn");
        if (clr) clr.addEventListener("click", () => { storage.set("study_gap_log", []); renderGapLog(); });
      })();

      // ---------- الإقلاع ----------
      applyStreamTheme();
      renderEntryScreen();
      renderStreamPanel();
      fillSubjectDatalist();
      renderAiChat();
      renderAttachPreview();
      if (!currentStream) openEntryScreen();
      if (navigator.onLine) setTimeout(drainOutbox, 1200);
      if (navigator.onLine) setTimeout(pingDailyOpen, 2000);

      // ---------- أزرار الفتح السريع (السورة / الأدعية) ----------
      (function () {
        document.addEventListener("click", function (e) {
          const btn = e.target && e.target.closest ? e.target.closest(".jump-btn") : null;
          if (!btn) return;
          e.preventDefault();
          e.stopPropagation();
          const id = btn.getAttribute("data-jump");
          const pill = document.querySelector('.nav-pill[data-view="duas"]');
          if (pill) pill.click();
          const target = document.getElementById(id);
          if (target) {
            target.classList.remove("hidden");
            setTimeout(function () { target.scrollIntoView({ behavior: "smooth", block: "start" }); }, 80);
          }
        }, true);
      })();

      // Hydrate IndexedDB mirror (and recover if localStorage was empty)
      openIdb().then((db) => {
        if (!db) return;
        let hasAnyLocal = false;
        try {
          hasAnyLocal = ALL_KEYS.some((k) => localStorage.getItem(k) !== null);
        } catch {
          hasAnyLocal = false;
        }
        if (hasAnyLocal) {
          ALL_KEYS.forEach((k) => {
            const val = storage.get(k, null);
            if (val !== null) idbPut(k, val);
          });
          updateSaveIndicator();
        } else {
          // Recover from IndexedDB if localStorage was cleared
          const tx = db.transaction("kv", "readonly");
          const store = tx.objectStore("kv");
          let recovered = 0;
          ALL_KEYS.forEach((k) => {
            const req = store.get(k);
            req.onsuccess = () => {
              if (req.result !== undefined) {
                try {
                  localStorage.setItem(k, JSON.stringify(req.result));
                  recovered++;
                } catch {}
              }
            };
          });
          tx.oncomplete = () => {
            if (recovered > 0) location.reload();
          };
        }
      });
    })();
  
