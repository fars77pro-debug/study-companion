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
          setTimeout(() => playVoice("study"), 2600);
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

const COACH_CORPUS = [
  { id: "split-tonight", tag: "plan", keys: ["ازاي اقسم الليلة بين مادتين", "اقسم الليله", "عندي مادتين النهاردة", "اقسم الوقت بين", "مادتين في يوم واحد", "نظم بين مادتين"], answer: (ctx) => {
      const cfg = ctx.cfg;
      if (!cfg) return "اختار شعبتك الأول من فوق، وبعدها أقسّم الليلة على مادتين من موادك بالاسم.";
      const first = ctx.hardNow();
      const second = cfg.subjects.find((s) => s.key !== first.key) || first;
      return `متقسمهمش بالنص. خد ${first.name} في أول بلوك ٢٥ دقيقة وإنت فايق، وبعدها ${second.name} ٢٥ دقيقة، وبعد الراحة ارجع لـ${first.name} تاني.\nيعني: ${first.name}، ${second.name}، ${first.name}. كل بلوك ٢٥ و٥ راحة، وبعد ٤ بلوكات خد ١٥ دقيقة وقفة كاملة.\nلو ${first.name} هي اللي بتأجلها، ابدأ بيها ٢٠ دقيقة بس وبعدها هتكمل لوحدك.`;
    } },
  { id: "week-plan", tag: "plan", keys: ["ازاي اعمل خطة اسبوع", "خطة اسبوعية", "انظم اسبوعي", "خطة الاسبوع", "برنامج اسبوعي"], answer: () => {
      return "خطة الأسبوع بتتبني بالعكس: حدد المادة اللي عليها امتحان أو تسليم أول، وحطها في أول الأسبوع مش آخره.\nكل يوم ٣ بلوكات كبار (٢٥ دقيقة) لمادتين مختلفين، ومادة واحدة خفيفة للمراجعة.\nسيب يوم واحد في الأسبوع فيه مراجعة بس، من غير محتوى جديد. اليوم ده هو اللي بينقذك قبل الامتحان.";
    } },
  { id: "last-five-days", tag: "plan", keys: ["فاضل خمس ايام للامتحان", "خمس ايام", "اخر خمس ايام", "قرب الامتحان", "فاضل ايام", "الامتحان قرب", "بعد كام يوم امتحان"], answer: () => {
      return "الخمس أيام متتقسمش بالتساوي. أول ٣ أيام تغطية: كل يوم مادتين، بلوك لكل باب من الأبواب اللي عليها درجات.\nاليوم الرابع: امتحان قديم كامل بالساعة، وقف على الدرجة اللي جبتها.\nاليوم الخامس: الغلطات بس + القوانين والتعريفات. مفيش حاجة جديدة، ونوم بدري. السهرة دي بتضيّع أكتر مما بتضيف.";
    } },
  { id: "night-before", tag: "plan", keys: ["ليلة الامتحان", "قبل الامتحان بيوم", "اخر ليلة", "بليل قبل الامتحان", "اعمل ايه قبل الامتحان"], answer: () => {
      return "ليلة الامتحان مفيش حاجة جديدة. راجع اللي إنت عارفه: القوانين، التعريفات، والغلطات اللي عملتها قبل كده.\nساعتين بالكتير، وبعدها نام. النوم ٧ ساعات قبل الامتحان بيفرق في الدرجة أكتر من ساعتين مذاكرة زيادة.\nجهز شنطتك وكارنيه الامتحان والآلة بدري، واقفل الموبايل.";
    } },
  { id: "comeback-week", tag: "plan", keys: ["ضيعت اسبوع", "بقالي اسبوع مبذاكرش", "رجعت تاني ازاي", "وقفت مذاكرة", "قطعت مذاكرة", "مذاكرتش من فترة"], answer: () => {
      return "متقررش تعوّض الأسبوع كله في يوم. ده اللي بيرجعك تقف تاني.\nاختار مادة واحدة النهاردة وبلوك واحد ٢٥ دقيقة على أول درس ناقص. خلاص، ده هدف اليوم.\nبكرة بلوكين. بعده تلاتة. الأسبوع اللي بعده تكون رجعت لطبيعتك، والأسبوع اللي ضاع بيدوب في المراجعة.";
    } },
  { id: "plan-around-school", tag: "plan", keys: ["عندي مدرسة", "بعد المدرسة", "الدروس والمدرسة", "وقت المدرسة", "بذاكر امتى مع المدرسة"], answer: () => {
      return "بعد المدرسة ساعة راحة ونومة ٣٠ دقيقة، وبعدها بلوك واحد بس قبل الدروس. مش أكتر، لأن مخك بعد ٧ ساعات مدرسة مش هيديك تركيز حقيقي.\nالبلوك الكبير خليه بعد المغرب، والمراجعة الخفيفة قبل النوم.\nلو عندك دروس لحد ٩، خلي البلوك بتاعك ٨:٤٥ لمدة ٢٥ دقيقة بعد ما ترجع، مش أكتر.";
    } },
  { id: "how-many-hours", tag: "plan", keys: ["كام ساعة اذاكر", "عدد ساعات المذاكرة", "الساعات الكافية", "مذاكرة كام ساعة", "ساعات كتير"], answer: () => {
      return "٣ ساعات تركيز حقيقي أحسن من ٧ ساعات موبايل جنب الكتاب.\nابنِها ٤ بلوكات ٢٥ دقيقة الصبح أو بعد المغرب، وبلوك مراجعة بالليل.\nعدّ البلوكات اللي خلصتها بتركيز، مش الساعات اللي قعدتها على المكتب.";
    } },
  { id: "breaks-how", tag: "plan", keys: ["الراحة كام دقيقة", "اخد بريك قد ايه", "الفواصل بين المذاكرة", "بريك", "استراحة"], answer: () => {
      return "٥ دقايق كل ٢٥ دقيقة، و١٥ دقيقة كل ٤ جلسات. الراحة الطويلة تكون من غير موبايل، وإلا مش راحة.\nقوم من مكانك، اشرب ماية، بص من الشباك على حاجة بعيدة. ده اللي بيرجّع تركيزك.";
    } },
  { id: "order-tonight", tag: "plan", keys: ["ابدأ بايه", "اني مادة الاول", "ابدأ بمادة ايه", "الترتيب بين المواد", "ايه الاول وايه التاني"], answer: (ctx) => {
      const cfg = ctx.cfg;
      if (!cfg) return "اختار شعبتك الأول، وأنا أقولك الترتيب على موادك بالاسم.";
      const h = currentHourFloat();
      const hard = ctx.hardNow();
      const soft = cfg.subjects.find((s) => s.kind === "memorize") || cfg.subjects.find((s) => s.key !== hard.key) || hard;
      const when = h < 13 ? "الصبح" : h < 19 ? "بعد الظهر" : "بالليل";
      return `إنت دلوقتي ${when} (${hhmm(new Date())}).\nابدأ بـ${hard.name}، لأنها اللي محتاجة مخ صاحي، وخلي ${soft.name} بعد الراحة.\nلو ${hard.name} بتأجلها، ٢٠ دقيقة بس وبعدها هتكمل. الحفظ بعد الفهم، ومش في آخر الليل وإنت ميت من التعب.`;
    } },
  { id: "weekend-plan", tag: "plan", keys: ["الويك اند", "الاجازة", "يوم الجمعة", "اجازة نهاية الاسبوع"], answer: () => {
      return "الويك إند هو اللي بيغطي المتأخرات. بلوك واحد طويل (٥٢ دقيقة) للمادة اللي ورا فيها، وبلوكين للمراجعة.\nسيب نص يوم فاضي بجد. الإجازة اللي مفيش فيها وقت لك بتخلي الأسبوع اللي بعدها أسوأ.";
    } },
  { id: "monthly-plan", tag: "plan", keys: ["خطة شهرية", "الشهر", "خطة الشهر"], answer: () => {
      return "قسّم الشهر ٣ أسابيع تغطية وأسبوع مراجعة. في التغطية خد باب أو بابين أسبوعيًا لكل مادة.\nآخر الشهر: امتحان قديم لكل مادة، والغلطات هي خطة الشهر اللي بعده.";
    } },
  { id: "revision-vs-new", tag: "plan", keys: ["اراجع ولا اكمل", "مراجعة ولا منهج جديد", "اكمل المنهج ولا اراجع"], answer: () => {
      return "لو فاضل أقل من ٣ أسابيع: المراجعة والامتحانات القديمة أولوية على المنهج الجديد.\nلو فاضل أكتر: كمّل، بس حط نص بلوك مراجعة كل يوم للأبواب اللي خلصتها. المراجعة المتراكمة أرخص من إعادته من الأول.";
    } },
  { id: "why-20-min", tag: "focus", keys: ["بعد عشرين دقيقة", "بعد 20 دقيقة تركيزي بيقل", "التركيز بيقل بعد نص ساعة", "بعد شوية بفقد التركيز", "مش بقدر اكمل نص ساعة"], answer: () => {
      return "معظم الناس بيلاقوا إن تركيزهم بيقل بعد ٢٠ لـ٢٥ دقيقة، وده مش عيب فيك.\nاللي بيساعد إنك تصغّر البلوك بدل ما تحاول تقاوم: ٢٠ دقيقة تركيز و٥ راحة، ومهمة واحدة مكتوبة قدامك.\nجرّب دلوقتي ٢٠ دقيقة على حاجة واحدة وقفل الإشعارات، وشوف بنفسك. لو عدّيت البلوك، إنت كسبت.";
    } },
  { id: "phone", tag: "focus", keys: ["الموبايل", "التليفون بيشغلني", "السوشيال", "انستجرام وتيك توك", "بقفل الموبايل"], answer: () => {
      return "الموبايل في أوضة تانية، مش على المكتب مقلوب. وجوده جنبك لوحده بياخد من تركيزك.\nشغّل واي فاي أوف، وحدد وقت واحد في اليوم ترد فيه على كل حاجة.\nلو مش قادر تسيبه، حط التطبيقات في مجلد بعيد أو استخدم وضع التركيز في التطبيق ده ٢٥ دقيقة وقفل الشاشة.";
    } },
  { id: "boring-subject", tag: "focus", keys: ["المادة مملة", "زهقت من المادة", "مش بحب المادة", "مادة ملهاش طعم"], answer: () => {
      return "الممل مش المادة، ده إنت لسه مش شايف منها مكسب. ابدأ بأصغر حاجة ليها فيها نتيجة: ٥ مسائل سهلة أو امتحان قصير.\nغالبًا لما تنجح في حاجة صغيرة، نفسك بتفتح والبلوك اللي بعده بيبقى أسهل.\nوحدد مكسب واحد من المادة دي: درجة، باب بيفك باب تاني، أو حاجة هتستعملها.";
    } },
  { id: "hard-subject", tag: "focus", keys: ["المادة صعبة", "مش فاهم المادة", "مادة تقيلة", "صعبة عليا"], answer: () => {
      return "الصعب بيتفك من الفيديو والشرح، مش من إعادة القراءة. اتفرج على شرح للباب مرة واحدة بس، وبعدها اقفل كل حاجة وحل ٣ مسائل بنفسك.\nاللي هتغلط فيه هو المنهج الحقيقي اللي تذاكره. ارجعله من الكتاب أو اسأل المدرس فيه تحديدًا.\nمتبدأش الباب من أوله كل مرة، ابدأ من المسألة.";
    } },
  { id: "cant-start", tag: "focus", keys: ["مش عارف ابدأ", "بأجل", "تسويف", "بأخر المذاكرة", "بقعد افكر ومش بذاكر"], answer: () => {
      return "التسويف مش كسل، ده خوف من إن الشغل يطلع مش كفاية. فبتأجل عشان متواجهش ده.\nالحل إنك تصغر المهمة لحد ما تبقى سخيفة: افتح الكتاب على صفحة معينة واقرا أول فقرة بصوت عالي. ده كل المطلوب.\nبعدها اكتب اللي فهمته في ٣ سطور. غالباً هتكمل لوحدك.";
    } },
  { id: "distractions-home", tag: "focus", keys: ["البيت فيه دوشة", "الناس بتكلمني", "مش لاقي مكان اذاكر", "البيت مش مساعد"], answer: () => {
      return "متستناش البيت يهدى، ده مش هيحصل. حدد مكان واحد صغير ووقت واحد، وبلّغ اللي حواليك: من ٧ لـ ٧:٤٥ أنا مشغول.\nسماعة بعزل صوت بسيطة أو حتى سماعة عادية بصوت هادي بيفرقوا أكتر مما متوقع.\nلو الدوشة مستمرة، اذاكر بره: مكتبة، سلم، أو أي مكان هادي ساعة واحدة يوميًا.";
    } },
  { id: "long-session", tag: "focus", keys: ["جلسة طويلة", "ساعة ونص ورا بعض", "مذاكرة متواصلة", "بذاكر ساعات ورا بعض"], answer: () => {
      return "الجلسة الطويلة شبه الجري لمسافة طويلة من غير مية. اشتغل ٥٢ دقيقة و١٧ راحة، أو ٩٠ و٢٠.\nاللي مهم إن الراحة تكون حركة وتغيير مكان، مش سكرول.\nبعد ٣ جلسات كبار، خد وقفة نص ساعة. بعدها بتبقى إنسان تاني.";
    } },
  { id: "sleepy", tag: "focus", keys: ["بنعس", "بعيّط من التعب", "نعسان وانا بذاكر", "بحس بالنوم", "عينى بتقفل"], answer: () => {
      return "لو بتنام على الكتاب، ده مش ضعف إرادة، ده مخك بيقفل. قوم اغسل وشك، اشرب ماية، واقف ٥ دقايق في النور.\nمترجعش تكمل بنفس الطريقة. غيّر المادة أو نوع الشغل (من قراءة لمسائل).\nولو لسه نعسان، نام ٢٠ دقيقة بالمنبه. الساعة اللي بعدها هتبقى أحسن من ساعتين دلوقتي.";
    } },
  { id: "motivation-zero", tag: "focus", keys: ["مش عندي دافع", "مفيش حماس", "مش حاسس بأي حاجة", "مليش نفس"], answer: () => {
      return "الحماس مش بيجي قبل الشغل، بييجي بعده. متستناهوش.\nاعمل حاجة صغيرة ٥ دقايق، وخلّصها. الشعور اللي بعدها هو الدافع اللي بتدور عليه.\nولو مش قادر خالص، اختار أسهل مادة عندك النهاردة. مش كل يوم لازم يكون أحسن يوم.";
    } },
  { id: "pomodoro-modes", tag: "focus", keys: ["بومودورو", "٥٢ ١٧", "٩٠ ٢٠", "انهي وضع مؤقت", "وضع المؤقت"], answer: () => {
      return "٢٥/٥ لو مش قادر تبدأ أو المادة تقيلة.\n٥٢/١٧ لو في نص الشغل وعايز إنتاجية أعلى.\n٩٠/٢٠ للحفظ الطويل والمراجعة العميقة.\n٢٠/٥ لو عينك بتتعب أو بتحفظ كتير. وكلهم موجودين في التطبيق ده، غيّر الوضع من فوق.";
    } },
  { id: "study-with-friends", tag: "focus", keys: ["مذاكرة جماعية", "مع صحابي", "جروب مذاكرة", "نذاكر مع بعض"], answer: () => {
      return "المذاكرة الجماعية تنفع بسؤال بس: كل واحد يشرح جزء بصوت عالي والتانيين يسألوا.\nلو الجلسة بقت كلام، سيبها. جلسة ٤٠ دقيقة شغل حقيقي مع شخص واحد أحسن من ٣ ساعات خمسة أشخاص.";
    } },
  { id: "music", tag: "focus", keys: ["موسيقى وانا بذاكر", "اغاني", "صوت وانا بذاكر", "موسيقى"], answer: () => {
      return "أغاني فيها كلام بتسحب من نفس الجزء من مخك اللي بيقرا. لو لازم صوت، خليه بلا كلام: بيانو، أو ضوضاء بيضا.\nفي المسائل والحفظ، جرّب مرة بصمت وشوف الفرق بنفسك في بلوك واحد.";
    } },
  { id: "revise-not-reread", tag: "revision", keys: ["ازاي اراجع", "المراجعة الصح", "بذاكر ومش فاكر", "اعيد قراءة", "مش عارف اراجع"], answer: () => {
      return "المراجعة مش قراءة تانية. المراجعة إنك تقفل الكتاب وتفتكر.\nخد ورقة فاضية واكتب كل اللي فاكره عن الباب، وبعدين افتح الكتاب وشوف الناقص. الناقص ده هو اللي تذاكره.\nغالبًا اللي بتسترجعه بنفسك بيثبت أكتر من اللي بتقراه.";
    } },
  { id: "self-test", tag: "revision", keys: ["اختبر نفسي", "اسئلة لنفسي", "امتحن نفسي", "استرجاع نشط"], answer: () => {
      return "اعمل ٣ أسئلة لكل باب: واحد تعريف، واحد فرق بين حاجتين، واحد مسألة أو تطبيق.\nجاوبهم كتابة من غير ما تبص، وبعدها صحح. الغلط يتكتب في ورقة الغلطات.\nورقة الغلطات دي أهم من الكتاب نفسه قبل الامتحان.";
    } },
  { id: "behind-subject", tag: "revision", keys: ["ورا في مادة", "متأخر في مادة", "فاضل بابين", "مش مخلص مادة"], answer: () => {
      return "لو ورا في مادة، متبدأش من أولها. ابدأ من الأبواب اللي عليها أكبر درجات وبتتكرر في الامتحانات.\nكل باب: اقرا الملخص مرة، حل ٥ أسئلة، وامشي. التفاصيل هتجيبها في المراجعة التانية.\nسيب الأبواب الصغيرة أو اللي مش بتتحاسب عليها لآخر الأسبوع، لو فضل وقت.";
    } },
  { id: "formulas", tag: "revision", keys: ["ازاي احفظ القوانين", "القوانين مش بتثبت", "نسيان القوانين", "ورقة قوانين"], answer: () => {
      return "متذاكرش القانون لوحده. اكتبه من الذاكرة، وبعدها استخدمه في مسألة واحدة على الأقل.\nاعمل ورقة واحدة فيها كل القوانين بخط إيدك، وعلّقها قدامك. راجعها ٣ مرات في الأسبوع.\nوقبل الامتحان: اكتبها فاضية على ورقة فاضية. اللي هتنساه هو اللي تراجعه.";
    } },
  { id: "dates", tag: "revision", keys: ["ازاي احفظ التواريخ", "الاحداث والتواريخ", "السنين", "نسيان التواريخ"], answer: () => {
      return "التواريخ بتتحفظ في خط، مش في قائمة. ارسم خط زمني كبير على ورقة وحط عليه ١٠ أحداث بس، اللي بتتكرر في الامتحانات.\nاربط كل تاريخ بسبب ونتيجة، لأن الامتحان بيسأل عن السبب مش عن الرقم.\nراجع الخط ٣ مرات، كل مرة من غير ما تبص، وبعدها اتأكد.";
    } },
  { id: "past-papers", tag: "revision", keys: ["امتحانات قديمة", "امتحانات السنين", "نموذج امتحان", "امتحان تجريبي"], answer: () => {
      return "حل امتحان قديم بالساعة، من غير كتاب ومن غير موبايل. ده أقرب حاجة للامتحان الحقيقي.\nصحح بعدها بالدرجات، واكتب الغلطات. امتحان واحد كامل أحسن من ٣ مراجعات قراءة.\nكرر ده كل أسبوع مرة، بنفس ميعاد الامتحان لو تقدر.";
    } },
  { id: "summarizing", tag: "revision", keys: ["تلخيص", "اخد نوتس", "كتابة الملاحظات", "ملخص"], answer: () => {
      return "الملخص اللي بيتكتب وإنت بتقرا مش بيفيد. الملخص المفيد بيتكتب بعد ما تقفل الكتاب.\nلكل باب: ٧ سطور، فيهم التعريفات والقوانين والفرق بين أهم حاجتين.\nلو الملخص زاد عن صفحة، إنت بتنقل مش بتلخص.";
    } },
  { id: "flashcards", tag: "revision", keys: ["فلاش كاردز", "كروت مراجعة", "بطاقات"], answer: () => {
      return "الكارت: سؤال في وش، جواب في ضهر، وبلاش جمل طويلة.\nراجع الكروت بعد يوم، بعد ٣ أيام، بعد أسبوع، بعد أسبوعين، بعد شهر. التطبيق فيه مخطط التكرار المتباعد جاهز.\nالكارت اللي بتغلط فيه ٣ مرات، اكتبه بإيدك تاني.";
    } },
  { id: "forget", tag: "revision", keys: ["بنسى اللي بذاكره", "بذاكر وبنسى", "النسيان", "بحفظ وانسي"], answer: () => {
      return "النسيان طبيعي، المشكلة في التوقيت. إنت بتراجع بعد ما تنسى، مش قبلها.\nراجع تاني يوم، بعدها بـ٣ أيام، بعدها أسبوع. كل مرة استرجاع مش قراءة.\nوصل المعلومة بحاجة إنت عارفها أصلًا، أو بمثال من حياتك. اللي ليه خطاف مبيقعش.";
    } }
];

const CORPUS_B = [
  { id: "science-heavy", tag: "stream", keys: ["علمي علوم اثقل مادة", "مواد علمي علوم", "اصعب مادة في علمي علوم", "ازاي اذاكر علمي علوم"], answer: () => {
      return "من اللي بيحصل غالبًا في علمي علوم إن الأحياء بتاخد أكبر وقت، والكيمياء بتنزّل درجات أكتر مما الناس متوقعة.\nالأحياء محتاجة رسم ومصطلح ومقارنة، مش قراءة. الكيمياء محتاجة مسائل ومعادلات.\nوالفيزياء غالبًا أخطر مادة لأنها بتتراكم: لو باب فاتك، اللي بعده بيقع. متسيبش باب فيزياء وراك أسبوع.";
    } },
  { id: "science-order", tag: "stream", keys: ["ترتيب مواد علمي علوم", "ابدأ بايه في علمي علوم", "ترتيب المذاكرة علمي علوم"], answer: () => {
      return "الترتيب: الفيزياء والكيمياء في وقت المخ الصاحي (الصبح أو أول المسا)، والأحياء في وقت الحفظ (بعد الفجر أو قبل النوم).\nالعربي والإنجليزي موزعين على الأسبوع، مش يوم واحد، لأنهم مهارات مش حفظ.\nسيب مراجعة الأحياء لآخر اليوم دايمًا، لأنها اللي بتثبت بالنوم.";
    } },
  { id: "science-mistakes", tag: "stream", keys: ["غلطات طلاب علمي علوم", "اغلاط علمي علوم"], answer: () => {
      return "أشهر غلطة: حفظ الأحياء من غير رسم. الرسم هو اللي بيختبر الفهم.\nالتانية: تسييب الفيزياء لآخر السنة لأنها صعبة، فتتحول لصفحة بيضاء.\nالتالتة: إهمال الكيمياء العضوية لأنها كلام كتير، وهي اللي بتنزل درجات سهلة.";
    } },
  { id: "math-heavy", tag: "stream", keys: ["مواد علمي رياضة", "علمي رياضة اثقل مادة", "اصعب مادة في علمي رياضة"], answer: () => {
      return "الرياضة هي المادة اللي بتحدد مجموعك في علمي رياضة، والفيزياء هي اللي بتوقعك.\nالرياضة مش حفظ قوانين، ده تدريب: ١٠ مسائل كل يوم من نوع واحد، بعدها نوعين مع بعض.\nخلي بالك من الوقت: مسألة صح في ١٠ دقايق أحسن من مسألة أحسن في ٢٠.";
    } },
  { id: "math-order", tag: "stream", keys: ["ترتيب مواد علمي رياضة", "ابدأ بايه علمي رياضة"], answer: () => {
      return "الرياضة أول حاجة في اليوم، وإنت صاحي. بعدها الفيزياء، لأن الاتنين نفس نوع التفكير.\nالكيمياء بعد الراحة، لأنها بتخلط حفظ وحساب. والعربي والإنجليزي بالليل أو في فواصل قصيرة.\nمتحطش رياضة وفيزياء ورا بعض أكتر من ساعتين، هتخلط بينهم.";
    } },
  { id: "math-mistakes", tag: "stream", keys: ["غلطات علمي رياضة", "اغلاط علمي رياضة"], answer: () => {
      return "من أكتر الغلطات اللي بتتكرر: تحل وانت بص للخطوات في الكتاب. ده مش حل، ده متابعة.\nالتانية: تسيب الميكانيكا لأنها مختلفة، وهي بسيطة لو حليت ٢٠ مسألة بنفسك.\nالتالتة: متكتبش خطواتك. في الرياضة الخطوة نص الدرجة.";
    } },
  { id: "arts-heavy", tag: "stream", keys: ["مواد ادبي", "الشعبة الادبية", "اصعب مادة في ادبي", "علمي علوم ولا ادبي"], answer: () => {
      return "في أدبي، التاريخ والجغرافيا هما اللي بياخدوا الوقت، ووالإحصاء غالبًا هو اللي بيوقّع الناس لأنه بيتعامل معاه كأنه حفظ.\nالإحصاء مادة مسائل: لو حليت ٥ مسائل من كل نوع، بتاخد الدرجة كاملة.\nالتاريخ مش تواريخ، ده أسباب ونتائج. احفظ القصة مش الرقم.";
    } },
  { id: "arts-order", tag: "stream", keys: ["ترتيب مواد ادبي", "ابدأ بايه في ادبي"], answer: () => {
      return "الإحصاء في وقت المخ الصاحي، لأنه حساب. بعده التاريخ أو الجغرافيا، حسب اللي أقرب امتحان.\nالعربي في فواصل قصيرة على مدار اليوم (نصوص، نحو، تعبير).\nالجغرافيا محتاجة الخرايط في إيدك، فخليها جلسة قلم وورقة مش قراءة.";
    } },
  { id: "arts-mistakes", tag: "stream", keys: ["غلطات طلاب ادبي", "اغلاط ادبي"], answer: () => {
      return "من أكتر الغلطات اللي بتتكرر: حفظ التاريخ من غير ترتيب، فبيتلخبط كله في الامتحان.\nوالتانية: تسييب الإحصاء لآخر الشهر، وغالبًا هو أسهل مادة تاخد فيها درجة كاملة.\nوالتالتة: قراءة الجغرافيا من غير خريطة. غالبًا الخريطة هي نص المادة.";
    } },
  { id: "subject-arabic", tag: "subject", keys: ["العربي", "اللغة العربية", "نحو", "نصوص", "تعبير", "قراءة عربي"], answer: () => {
      return "العربي بيتقسم ٣ حاجات: نصوص (فهم وحفظ)، نحو (قواعد)، وتعبير (هيكل).\nللنص: اقرا بصوت عالي، وبعدها اكتب الفكرة العامة والصور في ٥ سطور من غير ما تبص.\nللنحو: ١٠ أسئلة كل يوم وبس، والغلط يتكتب في ورقة قواعد صغيرة.\nللتعبير: احفظ هيكل ثابت (مقدمة، فكرتين، خاتمة) وطبقه على أي موضوع.";
    } },
  { id: "subject-english", tag: "subject", keys: ["الانجليزي", "اللغة الانجليزية", "انجلش", "vocabulary", "writing english"], answer: () => {
      return "الإنجليزي مش حفظ كلمات بس. ٣ حاجات: كلمات في جمل، قراءة قطعة بسرعة، وكتابة فقرة.\nكل يوم: ٢٠ كلمة في جمل من عندك، قطعة قراءة واحدة بوقت، و٥ جمل على قاعدة.\nالترجمة والقطع بتيجي من التدريب، مش من المذاكرة النظرية.";
    } },
  { id: "subject-physics", tag: "subject", keys: ["الفيزياء", "فيزيا", "مسائل الفيزياء", "القوانين في الفيزياء"], answer: () => {
      return "الفيزياء بتتحل مش بتتقري. لكل باب: افهم القانون منين جاي، وبعدها حل ٨ مسائل من نوع واحد.\nاكتب الوحدات جانب كل رقم، غالبًا أغلب الغلط في الفيزياء غلط وحدات.\nآخر كل باب: ٣ مسائل مختلطة من الباب كله، من غير ما تبص للقانون.";
    } },
  { id: "subject-chemistry", tag: "subject", keys: ["الكيمياء", "كيميا", "معادلات", "عضوية"], answer: () => {
      return "الكيمياء نصها معادلات ونصها كلام. المعادلات تتحفظ بالكتابة ٣ مرات، مش بالقراءة.\nالعضوية: ارسم السلسلة، وحدد المجموعة الوظيفية، وبعدها التفاعل.\nاعمل ورقة شواذ: كل استثناء في المنهج في ورقة واحدة، دي اللي بتنزل أسئلة الاختيار.";
    } },
  { id: "subject-biology", tag: "subject", keys: ["الاحياء", "احياء", "الرسم في الاحياء", "مصطلحات الاحياء"], answer: () => {
      return "الأحياء بتتذاكر أحسن بالرسم والمقارنة، مش بالقراءة لوحدها. كل موضوع: ارسمه، واكتب الوظائف على الرسم.\nاعمل جدول مقارنة بين كل حاجتين متشابهين (خلية نبات وحيوان، تنفس وهضم).\nوخلّي المصطلح الإنجليزي مكتوب جانب العربي، لأن الأسئلة بتيجي بالمصطلح.";
    } },
  { id: "subject-math", tag: "subject", keys: ["الرياضة", "رياضة", "رياضيات", "جبر", "تفاضل", "ميكانيكا", "هندسة فراغية"], answer: () => {
      return "الرياضة بتتحل ١٠ مسائل مش مسألة. ابدأ بنوع واحد لحد ما الخطوات تبقى تلقائية، وبعدها اخلط نوعين.\nاكتب كل خطوة، لأن التصحيح على الخطوات. لو النتيجة غلط والخطوات صح، بتاخد معظم الدرجة.\nكل أسبوع: امتحان قصير ٥ مسائل بالوقت، عشان تتعود على ضغط الساعة.";
    } },
  { id: "subject-history", tag: "subject", keys: ["التاريخ", "تاريخ", "احداث تاريخية"], answer: () => {
      return "التاريخ قصة، مش قائمة تواريخ. ابدأ بخريطة الأحداث: مين، عمل إيه، وليه، والنتيجة.\nلكل حدث: سبب، حدث، نتيجة. لو عرفت التلاتة، تقدر تجاوب أي سؤال حتى لو مش حافظ السنة.\nارسم خط زمني على ورقة واحدة لكل وحدة، وراجعه من الذاكرة.";
    } },
  { id: "subject-geography", tag: "subject", keys: ["الجغرافيا", "جغرافيا", "خرايط"], answer: () => {
      return "الجغرافيا بتتذاكر بالخريطة في إيدك. أي معلومة ليها مكان، والمكان هو اللي بيثبت المعلومة.\nلكل وحدة: خريطة صماء وانت بتكتب عليها. الأرقام (سكان، مساحة، إنتاج) اكتبها في جدول واحد.\nالأسئلة بتيجي مقارنة (بين إقليمين)، فحضّر جدول مقارنة لكل وحدة.";
    } },
  { id: "subject-statistics", tag: "subject", keys: ["الاحصاء", "احصاء", "المتوسط", "الانحراف المعياري"], answer: () => {
      return "الإحصاء مسائل، مش حفظ. كل نوع مسألة ليه خطوات ثابتة، فاحفظ الخطوات كتسلسل.\nحل ٥ مسائل من كل نوع، وبعدها امتحان قصير ٤ مسائل بالآلة.\nاكتب القوانين في ورقة واحدة، وراجعها قبل أي تمرين. غالبًا الغلط في التعويض مش في الفهم.";
    } },
  { id: "subject-religion", tag: "subject", keys: ["الدين", "التربية الدينية", "المواد اللي مش بتتحسب", "اللغة التانية", "المواد غير المضافة"], answer: () => {
      return "التربية الدينية والوطنية واللغة التانية مواد نجاح ورسوب، مش بتتحسب في المجموع، بس لازم تنجح فيها.\nساعة واحدة في الأسبوع لكل مادة كفاية لو ركزت على الأسئلة المتكررة.\nمتسيبهاش لآخر السنة، لأن الرسوب فيها بيوقفك حتى لو مجموعك عالي.";
    } },
  { id: "subject-streams-all", tag: "subject", keys: ["المواد بتاعتي", "مواد شعبتي", "المواد والدرجات", "كام درجة"], answer: (ctx) => ctx.streamSummary() }
];

const CORPUS_C = [
  { id: "failing", tag: "human", keys: ["انا فاشل", "بجيب درجات وحشة", "درجاتي وحشة", "انا مش شاطر", "بسقط"], answer: () => {
      return "الدرجة مش حكم عليك، دي قراءة لمذاكرة معينة في فترة معينة.\nخد آخر امتحان وشوف الغلط: لو غلط فهم، المشكلة في الشرح. لو غلط حفظ، في المراجعة. لو غلط وقت، في التدريب بالساعة.\nاصلح نوع الغلط الغالب بس الأسبوع ده، وشوف الدرجة هتتحرك ولا لأ. أغلب الناس بتحاول تصلح كل حاجة مرة واحدة، فمفيش حاجة بتتحسن.";
    } },
  { id: "parents", tag: "human", keys: ["اهلي بيضغطوا عليا", "ابويا", "امي بتزعق", "ضغط الاهل", "اهلي مش فاهميني"], answer: () => {
      return "ضغط الأهل غالباً خوف عليك مش تقليل منك، بس وقعه تقيل.\nأسهل حاجة تخففه: وريهم خطة مكتوبة (٣ بلوكات النهاردة، وامتحان قديم يوم الخميس) بدل ما تقولهم سيبوني. اللي شايف خطة بيقلق أقل.\nولو الكلام معاهم بيسخّن، خلي الحوار في وقت هادي مش وقت خناقة، وقول جملة واحدة: أنا عارف إنكم قلقانين، ودي خطتي.";
    } },
  { id: "comparison", tag: "human", keys: ["بقارن نفسي", "صحابي احسن مني", "حد احسن مني", "بغير من صحابي"], answer: () => {
      return "المقارنة بتوجع لأنك بتقارن نتيجتهم بمجهودك، مش مجهودهم بمجهودك.\nقارن نفسك باللي كنت عليه الشهر اللي فات: بلوكات أكتر؟ غلطات أقل؟\nولو لازم تبص لحد، ابص على طريقة شغله مش درجاته، واسأله سؤال واحد محدد: بتذاكر الفيزياء إزاي؟";
    } },
  { id: "scared", tag: "human", keys: ["خايف من النتيجة", "خوف من الامتحان", "قلق", "توتر", "مرعوب"], answer: () => {
      return "الخوف طبيعي، ومش هيروح بالكلام. بيروح بالتحضير: غالبًا امتحان قديم واحد بالساعة بيقلل التوتر أكتر من أي نصيحة.\nقبل الامتحان بساعة: متذاكرش حاجة جديدة، راجع ورقة الغلطات والقوانين، واشرب ماية.\nوفي الامتحان: اقرا الورقة كلها دقيقتين، وابدأ بأسهل سؤال. البداية السهلة بتفتح دماغك.";
    } },
  { id: "cant-sleep", tag: "human", keys: ["مش بعرف انام", "السهر", "بنام متأخر", "ارق"], answer: () => {
      return "لو مش بتنام، المشكلة غالباً إنك بتذاكر لحد آخر لحظة وبتنام على الموبايل.\nوقف المذاكرة قبل النوم بـ٤٥ دقيقة، واقفل الشاشات. اكتب اللي ناقص بكرة في ورقة عشان مخك يسيبها.\nجرّب مواعيد نوم ثابتة، حتى لو الساعات قليلة في الأول. الانتظام بيريّح أكتر من عدد ساعات متقطع. ولو بتسهر عشان تخلص، إنت بتشتري ساعة النهاردة بتركيز بكرة كله.";
    } },
  { id: "start-stop", tag: "human", keys: ["ببدأ وبقف", "بحمس يومين وببطل", "بذاكر يوم واسيب اسبوع", "مش ثابت"], answer: () => {
      return "المشكلة مش الهمة، المشكلة إنك بتبدأ بحجم مش بتقدر تحافظ عليه.\nحدد أقل هدف ممكن (بلوك واحد ٢٥ دقيقة يوميًا) والتزم بيه أسبوع. الالتزام الصغير بيكبر لوحده.\nوحط علامة في التقويم لكل يوم خلصته. السلسلة نفسها بتخليك تكمل.";
    } },
  { id: "burnout", tag: "human", keys: ["محرق", "تعبت من المذاكرة", "مش قادر افتح كتاب", "زهقت من كل حاجة"], answer: () => {
      return "لو بقيت مش قادر تفتح كتاب خالص، ده إرهاق مش كسل. جسمك بيقفل.\nخد نص يوم إجازة حقيقية: نوم، خروج، من غير أي guilt. بعدها ارجع ببلوك واحد بس.\nولو الحالة مستمرة أسابيع ومزاجك واقع، اتكلم مع حد كبير تثق فيه. ده مش ضعف، ده حاجة ليها حل.";
    } },
  { id: "exam-day", tag: "human", keys: ["يوم الامتحان", "قبل ما ادخل الامتحان", "صباح الامتحان"], answer: () => {
      return "صباح الامتحان: فطار خفيف، مية، ومراجعة ورقة واحدة بس (قوانين أو غلطات).\nادخل بدري، ومتتكلمش مع حد بيتوتر قبل القاعة.\nفي الورقة: اقرا كل الأسئلة الأول، حل اللي إنت متأكد منه، وارجع للباقي. متسيبش سؤال فاضي لو تقدر تكتب أي خطوة.";
    } },
  { id: "lonely", tag: "human", keys: ["حاسس إني لوحدي", "محدش فاهمني", "مفيش حد يساعدني"], answer: () => {
      return "المذاكرة إحساس لوحد، بس مش لازم تبقى لوحد. حدد شخص واحد (صاحب، أخ، مدرس) تبعته كل يوم مساء بتقرير سطرين: عملت إيه، وناقص إيه.\nالمسؤولية قدام حد بتخلي الالتزام أسهل بكتير من الالتزام قدام نفسك.";
    } },
  { id: "teacher", tag: "human", keys: ["المدرس مش بيشرح", "مش فاهم من المدرس", "الدروس مش مفيدة"], answer: () => {
      return "لو الشرح مش واصل، متستناهش. اقرا الباب قبل الحصة ١٠ دقايق، وادخل بسؤال واحد مكتوب. الحصة اللي فيها سؤال بتبقى مختلفة.\nوبعد الحصة، حل مسألتين على اللي اتشرح في نفس اليوم. اللي مش بيتطبق في ٢٤ ساعة بيتنسي.";
    } },
  { id: "app-notifications", tag: "app", keys: ["الاشعارات مش شغالة", "ازاي افعل الاشعارات", "التنبيهات", "الاهتزاز", "الصوت مش رن"], answer: () => {
      return "دوس زرار «تفعيل التنبيهات» مرة واحدة ووافق على الإشعارات. بعدها كل جلسة تخلص هي رن + اهتزاز ثانيتين + صوت.\nالاهتزاز على أندرويد كروم بس. الآيفون مش بيدعم اهتزاز في المتصفح، فهيرن من غير ما يهز.\nولو الصوت واطي، اتأكد إن التليفون مش في وضع صامت وإن صوت الوسائط مفتوح.";
    } },
  { id: "app-closed-reminders", tag: "app", keys: ["التطبيق مقفول", "التذكير والتطبيق مقفول", "المتصفح مقفول", "منبه الدروس", "تذكير الدروس"], answer: () => {
      return "لازم أقولك الحقيقة: صفحة ويب لوحدها مش بتقدر تنبّه والتطبيق مقفول، ده محتاج سيرفر أو خدمة push.\nالطريق اللي بيشتغل فعلاً: من صفحة «مواعيد الدروس» دوس «تصدير للتقويم (.ics)»، وافتح الملف على تليفونك ووافق. المواعيد بتروح لتقويم التليفون نفسه، وهو اللي بينبّه حتى لو التطبيق مقفول.\nكل مرة تغيّر مواعيدك، صدّر الملف تاني.";
    } },
  { id: "app-ios", tag: "app", keys: ["ايفون", "ios", "الاهتزاز مش شغال", "سفاري"], answer: () => {
      return "على الآيفون (سفاري): الإشعارات بتشتغل بعد ما تضيف التطبيق للشاشة الرئيسية، لكن الاهتزاز مش مدعوم في المتصفح خالص.\nيعني هتسمع الصوت وتشوف التنبيه، ومفيش اهتزاز. ده قيد في النظام مش في التطبيق.\nالتذكير الحقيقي والتطبيق مقفول: من تصدير .ics لتقويم الآيفون.";
    } },
  { id: "app-ics", tag: "app", keys: ["ics", "التقويم", "تصدير", "اضيف للتقويم"], answer: () => {
      return "روح لـ«مواعيد الدروس»، ضيف مواعيدك، وبعدها دوس «تصدير للتقويم (.ics)».\nافتح الملف على الموبايل، هيقترح إضافته لتقويم جوجل أو تقويم الآيفون، وافق. التنبيه بيبقى قبل الموعد بنص ساعة من التقويم نفسه.\nده الطريق الوحيد اللي بينبّه والتطبيق مقفول، ومجاني.";
    } },
  { id: "app-how", tag: "app", keys: ["ازاي استخدم التطبيق", "اشرحلي التطبيق", "ابدأ منين", "التطبيق ده بيعمل ايه"], answer: () => {
      return "ابدأ من الشعبة، وبعدها من «استوديو التركيز»: اكتب مهمة واحدة واضغط ابدأ.\nبعد الجلسة التطبيق بيرن ويحسب دقايقك. «أفضل الأوقات» فيه جدول المواد وأوقاتها، و«مواعيد الدروس» فيه التذكير والتصدير للتقويم.\nولو محتاج مساعدة في التنظيم، اسألني هنا في الشات.";
    } },
  { id: "app-stream", tag: "app", keys: ["اغير الشعبة", "غيرت رأيي", "شعبة غلط", "تغيير الشعبة"], answer: () => {
      return "من فوق دوس «تغيير الشعبة»، أو من قسم «أفضل الأوقات» دوس زرار تغيير الشعبة.\nموادك وخطتك وأوقاتك هتتغير على طول، ومهامك القديمة بتفضل زي ما هي.";
    } },
  { id: "app-backup", tag: "app", keys: ["نسخة احتياطية", "البيانات بتضيع", "احفظ بياناتي", "بفتح على جهاز تاني"], answer: () => {
      return "بياناتك متخزنة على جهازك بس، مش على سيرفر. لو مسحت بيانات المتصفح، تروح.\nمن «الحفظ والنسخ الاحتياطي» نزّل نسخة كل أسبوع، ولو غيّرت تليفون استوردها.\nولو فتحت التطبيق من جهاز تاني، هتلاقيه فاضي، لأن ده جهاز مختلف.";
    } },
  { id: "app-timer", tag: "app", keys: ["المؤقت", "العداد", "الجلسة مش بتعد", "المؤقت بيقف"], answer: () => {
      return "المؤقت بيشتغل في الخلفية طالما الصفحة مفتوحة، وبيحسب على الساعة مش على العدّاد، فلو التاب اتقفل ثانية ورجع هيلاقي الوقت صح.\nلو قفلت المتصفح خالص، الجلسة بتكمل بس التنبيه مش هيجيلك. سيب التاب مفتوح في الخلفية.";
    } },
  { id: "app-upload", tag: "app", keys: ["ارفع صورة", "ارفع ملف", "المساعد مش بيقرا الصورة", "رفع الملفات"], answer: () => {
      return "تقدر ترفع صورة أو ملف في الشات من زرار المشبك.\nالصورة بتظهر في المحادثة، بس المساعد مش بيقدر يقرا الصور دلوقتي، فاكتب اللي فيها في سطر.\nالملفات النصية (txt) بتتقرا فعلاً وبتدخل في سؤالك.";
    } },
  { id: "study-environment", tag: "misc", keys: ["مكان المذاكرة", "اوضتي", "المكتب", "ترتيب المكان"], answer: () => {
      return "نفس المكان، نفس الوقت، نفس الترتيب: غالبًا ده اللي بيخلي مخك يستجيب أسرع. مكتب فاضي، كتاب واحد، ورقة وقلم.\nالسرير مش مكان مذاكرة، والموبايل مش على المكتب.\nإضاءة قوية من ناحية إيدك المسيطرة، وتهوية. حاجتين بسيطتين بيفرقوا في ساعة التركيز.";
    } },
  { id: "note-taking", tag: "misc", keys: ["ازاي اخد نوتس", "النوتس", "كورنيل", "كتابة الملاحظات في الحصة"], answer: () => {
      return "نوتس الحصة قسمين: يمين تكتب الشرح بسرعة بكلماتك، وشمال فاضي تكتب فيه سؤال أو فكرة بعد الحصة.\nبعد الحصة بـ٢٤ ساعة، اكتب ٥ سطور ملخص من دماغك. ده اللي بيثبت.\nمتنقلش كل كلمة، انقل الفكرة والخطوات اللي مش هتلاقيها في الكتاب.";
    } },
  { id: "mindmaps", tag: "misc", keys: ["خرايط ذهنية", "mind map", "مخطط"], answer: () => {
      return "الخريطة الذهنية مفيدة للربط، مش للحفظ التفصيلي. حط الفكرة الرئيسية في النص، والفروع ٥ بالكتير.\nارسمها من دماغك بعد ما تخلص الباب، مش وإنت بتقرا. اللي بتنساه هو اللي ترجعله.\nبعد أسبوع، ارسمها تاني على ورقة فاضية، وقارن.";
    } },
  { id: "definitions", tag: "misc", keys: ["التعريفات", "المصطلحات", "احفظ التعريف"], answer: () => {
      return "التعريف بيتحفظ بالكلمات المفتاحية مش بالجملة كلها. حدد ٣ كلمات أساسية في كل تعريف، واحفظهم.\nبعدها اكتب التعريف من دماغك بالكلمات دي، والباقي هيركب لوحده.\nجدول مصطلحات (مصطلح / تعريف / مثال) لكل مادة، وراجعه قبل أي امتحان.";
    } },
  { id: "solving", tag: "misc", keys: ["مش عارف احل مسائل", "حل المسائل", "بغلط في المسائل", "خطوات الحل"], answer: () => {
      return "قبل ما تحل، اكتب: المعطيات، المطلوب، والقانون. تلاتة سطور، ومش هتغلط في الاختيار.\nحل ٥ مسائل بنفس النوع ورا بعض، لحد ما الخطوات تبقى تلقائية. بعدها اخلط نوعين.\nالغلط اللي بيتكرر اكتبه في ورقة «غلطاتي»، واقراها قبل كل امتحان. دي أسرع طريقة ترفع درجتك.";
    } },
  { id: "exam-paper", tag: "misc", keys: ["استراتيجية الامتحان", "الوقت في الامتحان", "الورقة طويلة", "مش بلحق الامتحان"], answer: () => {
      return "اقسم الوقت على الدرجات: السؤال اللي عليه ١٠ درجات ياخد ضعف وقت اللي عليه ٥.\nاقرا الورقة كلها الأول (دقيقتين)، وابدأ بالأسهل. كل سؤال بياخد أكتر من وقته، سيبله علامة وارجعله.\nسيب آخر ٥ دقايق للمراجعة: الأرقام، الوحدات، والسؤال اللي سيبته.";
    } },
  { id: "guessing", tag: "misc", keys: ["اخمن في الامتحان", "سؤال مش عارفه", "اجاوب ولا اسيب"], answer: () => {
      return "في الاختيار من متعدد، استبعد الإجابتين الغلط الأول، وبعدها اختار. متسيبش فاضي لو مفيش خصم على الغلط.\nفي المقالي، اكتب اللي تعرفه عن الموضوع حتى لو مش كامل. الخطوة الصح بتاخد درجة، والفراغ مش بياخد حاجة.";
    } },
  { id: "group-online", tag: "misc", keys: ["مذاكرة اونلاين", "جروب واتساب", "مذاكرة مع حد اونلاين"], answer: () => {
      return "المذاكرة الأونلاين بتنفع لو ليها قاعدة: ٢٥ دقيقة ميكروفون مقفول وشغل، ٥ دقايق كلام.\nجروب الواتساب بتاع المادة مفيد للأسئلة، مضر لو بقى مقارنة درجات. اقفله وقت البلوك.";
    } },
  { id: "block-apps", tag: "misc", keys: ["اقفل التطبيقات", "برامج الحجب", "مش عارف ابعد عن الموبايل"], answer: () => {
      return "أقوى حجب إنك تحط الموبايل في أوضة تانية. لو مش ممكن، شغّل وضع التركيز في التليفون واقفل الإشعارات لكل حاجة إلا المكالمات.\nحدد وقت ثابت (مثلاً ٩ بالليل) تفتح فيه كل حاجة، وبعدها متفتحش. المخ بيستنى الميعاد وبيقلق أقل.";
    } },
  { id: "food-water", tag: "misc", keys: ["اكل وشرب", "ماية", "قهوة", "فطار"], answer: () => {
      return "ماية جنبك دايماً، وقوم اشرب كل بلوك. حتى الجفاف الخفيف غالبًا بيقلل تركيزك.\nغالبًا القهوة بعد الضهر بتأثر على نومك، والنوم مهم لتثبيت اللي ذاكرته.\nفطار قبل المذاكرة، ووجبة خفيفة قبل الجلسة الطويلة. المخ بيشتغل بالجلوكوز.";
    } },
  { id: "exercise", tag: "misc", keys: ["رياضة", "مشي", "تمرين"], answer: () => {
      return "١٠ دقايق مشي بين البلوكات غالبًا بيفرق أكتر من أي مشروب طاقة، وتركيزك بيرجع.\nخليها في الراحة الطويلة، مش في وقت المذاكرة. ورجّع جسمك لمكانه بعدها فورًا.";
    } },
  { id: "dua", tag: "misc", keys: ["دعاء قبل المذاكرة", "دعاء", "استعن بالله", "حاجة تدعيها"], answer: () => {
      return "قبل ما تبدأ: «اللهم إني أسألك علمًا نافعًا، ورزقًا طيبًا، وعملًا متقبلًا».\nوبعد ما تخلص: «اللهم إني أستودعك ما قرأت وما حفظت وما تعلمت، فرده إليّ عند حاجتي إليه».\nوفي التطبيق قسم كامل فيه سورة الشرح والأدعية، افتحه قبل الجلسة لو حبيت.";
    } },
  { id: "morning", tag: "misc", keys: ["روتين الصبح", "اصحى بدري", "البكور", "الصبح"], answer: () => {
      return "الصبح أفضل وقت للحفظ، لكن بشرط تكون نمت. صحيان الساعة ٦ بعد ٤ ساعات نوم مش بكور، ده سهر متأخر.\nروتين بسيط: صحي، ماية، ١٠ دقايق مشي، وبعدها أول بلوك على أصعب حاجة. من غير موبايل في أول ساعة.";
    } },
  { id: "night-routine", tag: "misc", keys: ["روتين الليل", "قبل النوم", "اخر ساعة"], answer: () => {
      return "آخر ساعة قبل النوم للمراجعة الخفيفة: بطاقات، ورقة غلطات، أو قراءة سريعة. مفيش مسائل جديدة.\nاكتب ٣ حاجات تعملها بكرة، واقفل الدفتر. ده بيوقف التفكير الزيادة وقت النوم.";
    } }
];

const CORPUS_D = [
  { id: "plan-now", tag: "dynamic", keys: ["خطة الليلة", "خطة النهاردة", "اعمل ايه دلوقتي", "نظملي وقتي", "خطة لليوم", "ابدأ ازاي دلوقتي", "عايز خطة"], answer: (ctx) => ctx.tonightPlan() },
  { id: "progress", tag: "dynamic", keys: ["تقدمي", "كام دقيقة ذاكرت", "احصائياتي", "عديت هدفي", "مذاكرتش قد ايه"], answer: (ctx) => ctx.progress() },
  { id: "timetable", tag: "dynamic", keys: ["مواعيد دروسي", "دروسي القادمة", "الجدول", "عندي درس امتى", "الدروس"], answer: (ctx) => ctx.timetable() },
  { id: "exam-countdown", tag: "dynamic", keys: ["امتحان بعد", "فاضل كام يوم", "عندي امتحان قريب", "امتحان الاسبوع الجاي"], answer: (ctx) => ctx.examCountdown() },
  { id: "today-tasks", tag: "dynamic", keys: ["مهامي", "المهام", "ناقص ايه", "لسه فاضل ايه"], answer: (ctx) => ctx.tasksSummary() },
  { id: "which-first-now", tag: "dynamic", keys: ["ابدأ بأي مادة دلوقتي", "اني مادة اذاكر دلوقتي", "الساعة دي اذاكر ايه"], answer: (ctx) => ctx.whichNow() },
  { id: "memorize-vs-understand", tag: "misc", keys: ["حفظ ولا فهم", "افهم الاول ولا احفظ", "مادة حفظ ومادة فهم"], answer: () => {
      return "افهم الأول، بعدها احفظ، بعدها استرجع. الترتيب ده مش تفصيلة.\nلو حفظت قبل ما تفهم، هتنسى أسرع وهتتلخبط في الأسئلة اللي بتغيّر الصيغة.\nولو فهمت ومحفظتش، هتشرح كويس وتغلط في المصطلح. الاتنين مطلوبين، بس الترتيب بيفرق.";
    } },
  { id: "read-chapter", tag: "misc", keys: ["ازاي اذاكر باب", "ازاي اقرا فصل", "ابدا الباب ازاي"], answer: () => {
      return "الباب بيتذاكر في ٣ مرات: مرة سريعة (١٠ دقايق) تشوف الخريطة، مرة تفصيلية بالقلم، ومرة استرجاع من غير كتاب.\nالمرة التفصيلية مش قراءة، دي كتابة: كل فقرة تتحول لجملة أو سؤال.\nالمرة التالتة هي اللي بتثبت. من غيرها إنت قريت وبس.";
    } },
  { id: "videos", tag: "misc", keys: ["فيديوهات الشرح", "يوتيوب شرح", "شرح اونلاين"], answer: () => {
      return "الفيديو للفهم الأول بس. متتفرجش على نفس الباب ٣ مرات، ده إحساس بالفهم مش فهم.\nاتفرج مرة بسرعة ١.٢٥، وبعدها اقفل الفيديو وحل ٣ مسائل. اللي هتقع فيه هو اللي ترجعله.\nالفيديو مفيد أكتر لما يكون قبل الحصة، مش بدلها.";
    } },
  { id: "after-exam", tag: "misc", keys: ["بعد الامتحان", "امتحان وحش", "غلطت في الامتحان"], answer: () => {
      return "متكلمش في الامتحان اللي فات مع حد. ده مش هيغيّر حاجة، وهيسحب منك تركيز اللي جاي.\nاكتب في سطر واحد الحاجة اللي هتغيرها في الامتحان الجاي، وبعدها اقفل الموضوع.\nالامتحان اللي جاي أهم من اللي فات، حتى لو مش حاسس كده دلوقتي.";
    } },
  { id: "one-day-off", tag: "misc", keys: ["يوم راحة", "اجازة من المذاكرة", "عايز ارتاح يوم"], answer: () => {
      return "خد يوم كامل راحة بجد، مش نص نص. اليوم اللي بتذاكر فيه وانت مرهق ونصه تفكير في الراحة أسوأ من راحة كاملة.\nبس بشرط: اليوم اللي قبله تكون خلصت حاجة، واللي بعده يبدأ ببلوك واحد صغير.";
    } },
  { id: "revision-schedule", tag: "misc", keys: ["امتى اراجع", "مواعيد المراجعة", "كل قد ايه اراجع"], answer: () => {
      return "بعد يوم، بعد ٣ أيام، بعد أسبوع، بعد أسبوعين، بعد شهر. ده جدول التكرار المتباعد.\nكل مراجعة استرجاع (اقفل الكتاب واكتب/اتكلم)، مش قراءة.\nالتطبيق فيه مخطط التكرار المتباعد في قسم «أفضل الأوقات»، ضيف الدروس وهيسجل لك المواعيد.";
    } },
  { id: "subject-chemistry-organic", tag: "subject", keys: ["الكيمياء العضوية", "عضوية", "المركبات"], answer: () => {
      return "العضوية بتتحفظ بالرسم مش بالكلام: ارسم السلسلة، حدد المجموعة الوظيفية، وبعدها التفاعل.\nاعمل جدول: مركب / مجموعته / تفاعله / الناتج. جدول واحد بيغطي الباب.\nوالشواذ (الاستثناءات) في ورقة منفصلة، هي اللي بتنزل في الاختيار من متعدد.";
    } },
  { id: "stream-summary", tag: "dynamic", keys: ["شعبتي ايه", "مواد شعبتي ايه", "المواد اللي بذاكرها"], answer: (ctx) => ctx.streamSummary() },
  { id: "fallback-help", tag: "dynamic", keys: ["مساعده", "محتاج مساعدة", "مش عارف اسأل ايه"], answer: (ctx) => ctx.fallbackHelp() }
];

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
          desc: "للي هدفه إعلام أو حقوق أو تجارة. التاريخ والجغرافيا بياخدوا الوقت، والإحصاء بيوقّع.",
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

      function tonightPlanText() {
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
        const soft = cfg.subjects.find((s) => s.kind !== hard.kind && s.kind === "memorize") || cfg.subjects.find((s) => s !== hard) || hard;
        const order = [hard, soft, hard];
        const lines = [`خطة الليلة على شعبة ${cfg.name}:`];
        let i = 0;
        while (t.getTime() < end.getTime() && i < 4) {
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
        lines.push("لو خلصت البلوكات دي، إنت عملت حاجة النهاردة. ابدأ بالأول بس.");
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
        return "أنا شغال على حاجات محددة، ومش هخترع إجابة مش متأكد منها.\nاسألني عن: خطة الليلة أو الأسبوع، أيام قبل الامتحان، التركيز والتسويف، إزاي تراجع مادة معينة، أو أي مادة في شعبتك.\nولو سؤالك عن حاجة في المنهج نفسه (تعريف أو مسألة)، اكتب اسم الباب والمادة وأنا أقولك إزاي تذاكره، ومش هدّعي إني بحل مسألة مش شايفها.";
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
      const COACH = COACH_CORPUS.concat(CORPUS_B, CORPUS_C, CORPUS_D);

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
            if (ratio >= 0.6) s = Math.max(s, ratio * 8 + hit * 0.4);
          });
          if (s > bestScore) {
            bestScore = s;
            best = e;
          }
        });
        return bestScore >= 4 ? best : null;
      }

      function imageNote(att) {
        return `وصلتني صورة «${att.name}» وعرضتها في المحادثة. بس المساعد مش بيقدر يقرا الصور دلوقتي، ومش هدّعي إني شفتها.\nاكتب اللي فيها في سطر (زي: «مسألة فيزياء في قانون أوم» أو «سؤال نحو») وأنا أجاوبك على طول.`;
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

      function personalTail(tag) {
        const cfg = streamCfg();
        if (!cfg) return "";
        const goal = stats.goalMinutes || 120;
        const left = Math.max(0, goal - (stats.minutes || 0));
        const subj = subjectForHour(cfg, currentHourFloat());
        const options = {
          plan: [
            `لو محتاج نقطة بداية: ${subj.name} أول بلوك النهاردة.`,
            `وفاضل لك ${left} دقيقة على هدف النهاردة.`,
            `والمواد اللي عندك: ${cfg.subjects.map((x) => x.name).slice(0, 3).join("، ")}.`
          ],
          focus: [
            `اختار مهمة واحدة في ${subj.name} وابدأ.`,
            `لسه ${left} دقيقة على هدف النهاردة، وبلوك واحد بيحرك الرقم.`
          ],
          revision: [
            `راجع ${subj.name} الأول، وبعدها اللي بعدها.`,
            `ورقة الغلطات أهم من إعادة القراءة.`
          ],
          subject: [`في ${cfg.name}، ${subj.name} هي اللي تبدأ بيها دلوقتي.`],
          stream: [`موادك في ${cfg.name}: ${cfg.subjects.map((x) => x.name).join("، ")}.`],
          human: [`مهما كان اللي حاسس بيه، بلوك واحد في ${subj.name} النهاردة بيفرق.`],
          app: [`وشعبتك المحفوظة: ${cfg.name}.`],
          misc: [`و${subj.name} من موادك، فطبّق الكلام عليها.`]
        };
        return pickFresh(null, "tail_" + tag + "_" + (currentStream || "x"), options[tag] || options.misc);
      }

      function coachReply(q, att) {
        if (att && att.kind === "image") return imageNote(att);
        const ctx = coachContext();
        const entry = coachMatch(q);
        if (!entry) return ctx.fallbackHelp();
        const body = typeof entry.answer === "function" ? entry.answer(ctx, q) : entry.answer;
        const tag = entry.tag || "misc";
        const opener = pickFresh(null, "open_" + entry.id, OPENERS[tag] || OPENERS.misc);
        const tail = personalTail(tag);
        const closer = Math.random() < 0.35 ? pickFresh(null, "close_" + entry.id, CLOSERS) : "";
        let out = opener ? opener + "\n" + body : body;
        if (tail) out += "\n" + tail;
        if (closer) out += "\n" + closer;
        if (att && att.kind === "text") out = fileNote(att) + "\n\n" + out;
        return out;
      }

      // ---------- المساعد الأونلاين (بدون مفتاح) ----------
      const MODEL_URL = "https://text.pollinations.ai/openai";
      let modelFails = 0;
      let modelPausedUntil = 0;

      function modelSystemPrompt() {
        const cfg = streamCfg();
        const subs = cfg ? cfg.subjects.map((s) => s.name).join("، ") : "غير محددة";
        const open = tasks.filter((t) => !t.done).map((t) => t.title).slice(0, 5).join("، ") || "مفيش";
        const lessonsTxt = lessons.filter((l) => l.enabled !== false).map((l) => l.title).slice(0, 4).join("، ") || "مفيش";
        return [
          "أنت مساعد مذاكرة مصري لطالب في الصف الثالث الثانوي (٣ث).",
          "اتكلم بالعامية المصرية، بإجابة قصيرة (٥ سطور كتير)، وخطوات محددة يقدر يعملها النهاردة.",
          "ممنوع الكلام التحفيزي العام والمقدمات الطويلة. لو السؤال مش واضح، اسأل سؤال واحد محدد.",
          `الشعبة: ${cfg ? cfg.name : "غير محددة"}. المواد: ${subs}.`,
          `دقايق المذاكرة النهاردة: ${stats.minutes || 0} من ${stats.goalMinutes || 120}.`,
          `المهام المفتوحة: ${open}. المواعيد: ${lessonsTxt}.`
        ].join("\n");
      }

      async function askModel(text, att) {
        if (modelFails >= 3 && Date.now() < modelPausedUntil) throw new Error("paused");
        let user = text;
        if (att && att.kind === "text" && att.text) user = text + "\n\n[محتوى ملف " + att.name + "]\n" + att.text.slice(0, 6000);
        if (att && att.kind === "image") user = text + "\n\n[الطالب أرفق صورة، وإنت مش بتشوف الصور. قول له كده واطلب منه يكتب اللي فيها.]";
        const body = JSON.stringify({ model: "openai-fast", messages: [{ role: "system", content: modelSystemPrompt() }, { role: "user", content: user }] });
        for (let attempt = 0; attempt < 2; attempt++) {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 12000);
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
            if (attempt === 1) {
              modelFails++;
              if (modelFails >= 3) modelPausedUntil = Date.now() + 5 * 60000;
              throw e;
            }
          }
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
        if (m.answeredBy === "model") return `<span class="msg-chip is-model">من المساعد</span>`;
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
        aiHistory.forEach((m) => {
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
          const chip = stateChip(m);
          if (chip) {
            const c = document.createElement("div");
            c.innerHTML = chip;
            div.appendChild(c.firstChild);
          }
          aiChatBox.appendChild(div);
        });
        aiChatBox.scrollTop = aiChatBox.scrollHeight;
      }

      function finishMessage(msg, answer, source) {
        msg.status = "done";
        aiHistory.push({ role: "bot", content: answer, answeredBy: source, ts: Date.now() });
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

      async function resolveMessage(msg) {
        if (msg.status === "done") return;
        const covered = coachMatch(msg.content || "");
        if (covered) {
          finishMessage(msg, coachReply(msg.content || "", msg.att || null), "local");
          return;
        }
        if (!navigator.onLine) {
          msg.status = "pending";
          saveHistory();
          renderAiChat();
          return;
        }
        try {
          const answer = await askModel(msg.content || "", msg.att || null);
          finishMessage(msg, answer, "model");
        } catch (e) {
          logGap(msg);
          finishMessage(msg, coachReply(msg.content || "", msg.att || null), "local");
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
        name.textContent = pendingAtt.kind === "image" ? "🖼️ " + pendingAtt.name : "📎 " + pendingAtt.name;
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
          return { kind: "image", name: file.name, mime: file.type || "image/jpeg", dataUrl: small };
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

      document.getElementById("clearAiChatBtn").addEventListener("click", () => {
        aiHistory = [];
        saveHistory();
        renderAiChat();
      });

      // ---------- الصوت ----------
      const VOICE_BREAK = "data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYyLjEyLjEwMwAAAAAAAAAAAAAA//OkwAAAAAAAAAAAAEluZm8AAAAPAAAAZgAAc+AABwkMDhETFhgbHSAiJScqLC8xNDY5Oz5AQ0VISk1PUlRWWVteYGNlaGptb3J0d3l8foOGiIuNkJKVl5qcn6GkpqmrrbCytbe6vL/BxMbJy87Q09XY2t3f4uTn6ezu8fP2+Pv9AAAAAExhdmM2Mi4yOAAAAAAAAAAAAAAAACQCQAAAAAAAAHPgDTdt4gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//OkxAA77DmEAUl4AP//OeqCtHOkCBAgQN6ogcuKzYgJ2dc7yI3oeo4RzqOPjV37+/zfeIDyZjNA6Jn6vZ74YFGzyPImWNXs8TL9/ZOGgqFOJoSxwfv5E4yKcghcGSGr1fHwrDTQ+PAeRPuAr2fdHkTXpe99/+jAh7PZ48iZvu99//+kezx5VjQ9VqQg5c3bxkqxs9lfHgPKp80zrZ5Veh6jjJwtiEIsQgcDgxs8hyHRFQxQRMv37++L3vujx5MnycHRM/jtiGKhdkELg4Q1ez7YDQFzJe5sCsiQ47YaajneKx5qGxqBkq/fx8PHivf2ePNX3AQ9n3TLGn2eAgBCCRSVAmHA4QJ+rhwMqO/Y0RCcvxSH8+v/4ftNcsxez3/+//OkxCNGdDo5nY/AAH7e8ZDJsL3///EIpQTMPwY+kvsS7m+95m77pu0XUZy+3v8iiyGVSi3hy93/p1d1XJeiJwHehpsdV9Zc7+NuB6TlvDnF/HaBQIWGCiMIaqusHgbqlQq115NfkcVf7+c/+f3vO9oWJvHPuXALL3QX9JVhGTUzwTUWgq1nOSifiUt/vdfvvOa5ez/8KJrDPIpSshVWY4zV1ndYKsBJnIjk+3KMOQxNp0ExKPqdNFm4rGZmGf/+frn/3uHOdw5/8/4Ea650tShAw5RVf+IURctp6t7YnTay5zaOpOuO+jxtov511iJFJal5nZbisKk0is2Cnh9dUYYLao4DKIUtwEghAR2kfq0K9GjMNpc1owwYHw+VjhNe//OkxBxATDY4+494AB/NmHd9f7rq2t+iJOVwtjb2BvN83XBrmepHNZeTxE+tNpxpAIIMYTTW2pylgp3WorDLJiZQNpYzpJ2r0jR9CXcCRhTrNEU1M7xJK7LeLWXdHGQScmAmBQTsVMPdSR5Hyla86eYifTBBhwqlIaaEa2yJNHuk+tnO4J5lcoTFmKwttoq+6xLqN5PvMSmL6t/VVpwxjDL2kzrVanZ2cyIKrqbkytRj5cR2lgfIUnp8v2ZJJ08FdieRrwwsiG+RmcX93s1uqy5rMWsFwHANghoaZYSVBBC6ISeZ/Jol5JBN0wOoFoYaHmhVqEAStpTSFf6XJEOvjflbTolO8+/P3sb9bPnO3ufv9/hjvme8cdY3bXMf7j3m//OkxC1F9DIoEZjAAHjxoowsDpabLVMo67AhI6kRnJVATlZ2IxD1V09T869VA7ztQDDsZt3LWFNvDTWnZgdusoUVStaw8882KHXecaV13of2ZqySXY4ynKq4SY1E6TJq1G7snft9X9pMsaWQ3JdQx6Gn2wva7S97d1hzKmcWdlzrNlh6dWK0pYzWn6hqVN0cCRMpgpiT9R53pt9n2d6RRFrLrOFGu39X8d547y5jf+IqVQSuaBm1cxbTZ2+fN4Hnft0nCfRIl5Z52IYkkLgK0l7L33gNuTrOsyltH/fqT0UOwxLpFEaavnfpsr+6/e52pizN0uVav6U1xz2tCsQFghoqhltwQGjy+URVDIJZD1lvWVwO5cQdSBMYMmKROPH6//OkxChFTDoAAdl4AMQlxdggR1ia1FNEgKV7DYt2hsigTjcpzGUV5mNEIiPOlHG8SZjXDK9qc71QRnFdqNrrBUOE/tSryZal06c4Mki+ursyeZ4bktNp8MTNV0ytr9IQKLO52t02R2VXxmuu3GI2MTAp1IhjivHNtP8u7m3MTar4E67fbR7lERTcxMsajbAVjhExCgLx+yqZXngqzLUp3uiDkLMtiQbir7Np9rZbFmKuWJAF8IQdBfxbIBznk+gK5FtbCj0QvPLH/KrUNT54EgLyei+dbghBfF43WVjMJlcULZVLDeHPDLaoSlb8Ulmi0ZsQmNxTsVTvYKpRixjsgRQmgv0DCGIIgAbZgC5IFZw1iOStp73ua1+FytdCEhhk//OkxCVElDoQIVl4AH1ToQ/V7OoGCGp0L0/Lm1GgrGiO36hRWLcuEWhb5+3QHx+REoo1Ixu4j6A2x0mrFer1E3GgX0t5xqAnZpmm/eMkJWsjVF8SeBWK4N1YEWJAyx2iuTXG3twrR5eK+eQNzRGG6ncn9PCh3gTRH6ebFAY6qiNSwnJGtjZSfqtFFwEIej7CNkoUpbzX2vH4jEIR7mpFJMn0+j8KNgLwnGVmUxcDsQsfBBDoPw0GI71G4nqzubhDU6Ob0eiEg3KxVJ9+7grUz3bMwKaNBZ3sVygSyqdxVlukU6wrMNkb6tKuZZonc918+pYGd1iYiw4sGeoIGpChQDtggcDkobMK6opLZlfrhSuMyJvXiPwnK4GGcTonSgU6//OkxCVFZDogCZl4AO4ERsTEHS202esWdLChh6eMbHAbNqdkJg5NbI9YZEPjv0e5THYeplD1IZGgG8qYkOjVDL48IIq2JPp4piwvDJgMNryzy5fWte+2D13aRTVbHNGm6vXVU1rtjS2TKncRimYHNhT8621RDkdKtQKVkQ1wOo/jmMNRD5IQAk3P6ZXsD5NnsnjGTpdXBqZlec6nV6KmORcnOeaPUEaCqyd0LYP4vyCJSxhqRBEaEeEhPcXo3lMIVNSadve4jxFfHYZ5JdXtfUayoYGRWrCbVajVzA5QHF4rbwNVeV2WZ1HKlCUqAuS8XJPmkzn7ZWvIkdlli6oA8A+wgoILQuiYeyZzH5Wtp7n5m2Ly5/cnqdUTUdaeYjmU//OkxCJClDIYKZl4AUfl2aZOrhph3ZIbOrINrPEw/WliaE3N7G3K1Es5MiRmStLLWNtKF2Yy3HWnTidMZ/qxNNZAlhtc38YwT3s5xYaGPGd6zJikTwUq92qosarpecm1iVqVhMSPUCpY01HrK9Zm1dMsFKK9+7fFWim1D6qxnQmOpXx6nE3aZdVP+PZveKmHLVQwJnBAMDOQdjTUGzbttXLHuOeitSENsZV1FfvltHIxnZJTklQB9+iPO+MyuLIp2l1BRSthw2d4/h0gbix/DpGiSMOXkZnYmhoaFbI/j/Ed727T9QP2ajllFM9WWa7hBiageMjqPxNpp3pBYwFUh1rx0iFAcOvl/pLUXJO15SpVE3EvOh0fw+hJm1JNiiJg//OkxCpG7DIYAZl4ARIA5DHN0sJ/G64OEzFHQxlenGWMnI3UUW40kxdRMB/KUMAwHirRT5zYE8bpOTdWFuytcmyQnZBxvksZIUXbbTrpimdwIkdqkdQ47IrFpyeM7e7iYh3Y1yzQk9K7ZKsbi9exIOFyvOMyjc2dWMiMJ2Ss8w5FSfsJHH8wwdqFUK1MubjFmRSSMoqmUsJ9H9Cu+USaeGWharPw+H4xFhUGWn4rGf8rI1xC7E9ExAgmUnmFTHcTo5TlWHbDl41nUhza0Kp/HtbV8VtbccvhwIQoy3nGSwuCoVT9vfPJKQIEOmDRWIycOU6XNxw6ZXsXd7WnnihdBACEEGy0AdCLvvHjIwGJvb+yBrh2P3b4FXn0+HO8oIcC//OkxCFDdDoxi5jQABIYtmctTzusLFJbojmDgubNCBCCn4548p8Pw4+UXW4X3BRfL+Z9zz1Yvd0DhD+opoWA0OAj/85+G+yzX2P5oIMMbQXSQj9HK8udy5zX91v8eW+77JHULxsHtWohFJdqpu3l3v2rN2/hz//mdfDDPsoxdyKXXkhu4vdeCljPsd/hbt2a+eVazcrY1+44a79bHCX27GqSartQf9yUJasYFImdLpBmVMmTBveW7AwNHMvuBheNzDC5nnTd5hnv9bz/+d+X4/u1f5P77e1hc7q33P++36J6a7oIbqdIDGTKCQlp7oMEf5nD8TEsrxS7fdps/nEk1pZHq9nIkw4gvHM4TRWHkJdxZ4cEdAiBgQRFlbzAJC75//OkxCZHBB6iX5rBA35QYVPUGBGZQdGHn9dfGH1VUxi6TrYpdx6xRLvZfF+pdYM3VSN5o592NNRmG1bm3FAQqR2nnbkoomk1CiiEuWEQGV3cyl0YdEvckstiAXla3DCdEVztTuFCpvAlafaxFJRFV8wfefmG4TcjLuU8vpX0kd65TyjVA4EUlGeWG61NNZfNWY7DMSncudzt56sfGLMl/P9919uvfm5XhzlDKcoi1nky/turGa2N/71jVufzq9wlnc5VIO27GrGeH/hbxxv/bdnOvZoaWpVou3cbm7FbvbX6+pO9xmZjlmnzzpM6e3zOvb7h87d53OYxrxvKfv6lcvD3iDh3n5IWo9IeGTxXFWQbSKyKrMsbgsk/QwtRCCKL//OkxB085BKcy894AeOMFDKR8agZvvcP3j/V7tacbHrEo08yMk0+YeK3hYXmB4W5UHclVQiCwH4kUehhxx9wNzK9X3VGNJx0n3eozUyRZJWKCbiUu/3TV/Srymr7x82j6pTVMPFY/fyPIETDhGj21HurE4aCEQ2JQP5EIxl+4SR4rmhjAzrs6FArDsOBjZ2yGwKw5y3lvRygah6A1ZKx/pdhU6FyxKGokGRjT8dR2ZHifVb+NdFlvdQFA4mmfCdQxtQhk1WNNPRrUCgQhWN7s31fH7BBZnUkR9EV+sbxHkoJj2D1+zaAOAYBRY9GgCGZ6aqUFApSNNjlXaMTiHvNP2H6gRIhxmeQVmDKQ9OHChTCOoizLF8jW9RU6Z/f2uvR//OkxDw4lAa2SsvYWbKlZb4ETVKQUvB3OWSlSsZPPENhaUVqn5ZfxFbbNqL1e/sQk549LBXTDifRo5ylur7lcpt4Y6NOTm89j9Lbt4KrHjfljbpmcMnpbYLS5MsuIjqcnmDpdA+oeLaCYwqm4zNCeNw7LolH93BENEQiEUn8buvNKYnnFqFEvjuJ6p0lKIBYSB0UlSIqRtNHCleud1hXF943qqqFRAeho8i+JfHL9eZuMOVVkQAGCQAwNLOMBgoBggnDCdNxMSTRSzLLT9005ypNTuqlPD0YYK685CsaTdBGLVWgwwy7Z7tvTtulHZ1etLVoqzT/t0D7tp6pqhNpbClSThOKqNc5WH0Omld4+bvRtyOD5msMt3+mft5Ymdt///OkxGw6DBq2ANsfPervYn56vTR+nL6MrGJ3X4GH4z1o4M3ESaNUerKj0TlGwRzkSymVr5+fqVVd7pSGXpWrLWxBqkJiHif2E0zqhFlwbUMWFarnBmSOlrEr3yIU+RM7K3QdnS4nyqYN1Np6fzPE8eGzp1wfxnCjGhqkQ5vYVayTSWfy2Yd1mxiqgctgAPUOghfDypWDigyFJcM3CHTPpKLiE06UZeWXha5EnWjCIsabXyigxkuJvC0mEwLz2iGqG65d2VeJ4GGOz+ilQwsL4dZ1KOd/CcaRc0mkgZ3Hw4y7aW8wSlYTYMXCPZGepVFYTm8ZlqEteN0S2m5ZlO8WLLIzgloVUBe5D/P2rlbV3qbjztIpgu18SFNNuXS6U0g5//OkxJY69AqkAMvY9StUlVxndli9hf7d4F2nS4lHRltnuXiKy0OxGdMnDI+Wx7ochSTnjK7R0fcVX3fKx9M1iRGSPEplMZVPlVXvtaPcTVXHx9C1ezXrntZdOs6OrNAwPp72TAWGCB5a6QriGEyUBDTRRK9J1AQ0EKJBph5o0Q3pEYVN1KFVkf4GBokV1RBhlzxN9aeXY3XOpqq40qd89ZiO85D3G6jzBcWi+EsZe+zM/BWFt+Mrl8ShsOq+N+LX3e/n6+25A2sSISh27m22jiROwdIZmURYhngjhOORyhiELDdSjbOPlZaX7LP4zbswrDjEDwSxBW8o20ToUvZf7k+9+9tjU2c8onXPrvHq0a5Z2yr37PW0uedzToCQ7LQV//OkxLwz5AK0VMMNHayk0rPPOJvXnX3Wbtncnud4ivx6jshEIsAohLgEF5mRMGDJixKkiKBhlpYYoQmWD5wC2YOtDoAQGAsYAQRBg2YAHGMF40igLLMdKhIyIh9oCmDD4U05lkQ5TqhucXGdxfObWywWGO/ViubyhNFOhUBhH+I3qzAunk8kVzu1RFYhplMYDISY6wj7m2oqjxXKCEk1bFPJMliWy+GekUYOKdklzlDcEIjm7sOlSD7DEJ8X0QCKWZTHMNisBUPnM82vav3AtjS2qWa2JZKOyEZFkeiaehqIZbqGC0kmgdoA9n6lADsfWnVzK91a5zGJGFKwlpToyBswXzyCONh8zc04vrVZk4RQCScm8RWLZkJ5SccF3FQp//OkxP9HbAqYANvZHZyuP4iQJJzc89w1dvjzcFsrSzv3WXfbRxVfcGgpv0UNmEpHAWATHU5WGmeSjx9z0NzpMCBIaeseF+eBEaweXAQhElSYwBAGFUj2MHBjEkjIDy9D+sNZI/sAO9RRvt2YvTbbMPW+WLAZ2yK2N7jtmNx4cCfTCgfQU+3vnsrPt5GeuCGzFSSAlivjafv3Fhssq8vCdQsTINApC+q4uZtnjKdaKQlDzrOtcIaP0jR7C1BKSwCxEFfn+T7JxHGsmcr3qsUCikiSy2YEIY1GnC8ypoc5YjqXxbz1KJRjMPQl52F4SsUticf0ZlWKz7CMnRyQbNSKqI1jhlQssPIWmjyNmETXRiRbEqYhNNFH4oTNWi1Ef8z6//OkxPREVAacAtPTPSZWanmJpoYrEopGxIpzWI0lV1ykWpTRZbYpEzzelQyKC36MEhizKKIJTDnPIwgUMjAzJiIJBjJAdCMxYVM2XQ49a+nUUEhZpP0QkZpRMmE1pMaIx2cnkrpXOQ8728cLOLSX1VhVOMxU642YrUfE+TJYUSoQnm92uJ8+KrotrddGk3j0pyIrkKjuLbfahP5VHsHMN5TnYFcSo0i6h2GSnnygL6PohJP08GpLCh6VDBOBxZhYkcpmlCnacW0TDq+a7timgG6b5MVAQUn4+WgcQ+CVQSXHQb0cuRFIedUyFwWapempWtRwIhSJAhpMQh0nUZNCuueMKskpias25InvaWaZxNlOpxXVZ6CeNJS/nHIxZhVS//OkxPVCi/6UAtvTPZytZtI0VQKps5GPlJafWa2KscQXxqoYBTrwgwEGKZ8aIDACD5kABHq3EcYEphnBhqRkkDkN1BBA3hBZbpAUKHr07mTGEGHIUqCNniResyFTGrQvqtnyh1t5V29wGHWJItviNrfRz5JEEHejoCNG2xMCUUT5TuVfuStUWgFdGUisLk51bk7FY4O47Gbo4Sdkih2VaFPC3HOLCqyenYLQSZCToJwZBOj4GGdQdUcOMByNUaZewPq6NNhISnSgVBCnbYLYLETcn4+w6VYPhFjFPkI8LiTZJB5Jsfa0Uh6KpDRYzZgHQScuJwHYfgsSXJWkjSTyLYk7FVzChrCortb5xg4niS6lw8tAzEhSS/csLec7pe1c//OkxP1Go/KAJOaeUeJ4tbST4y2O4ShV2WidwvAmr4ePu+Zn2BrrW205qmsrWWqY6iyZdA2isOBwbga+YZAyPAEYog+YBg3FKYKCIYAACulW8eEQFC1k3UwZBpSEXnW50fI+/1/lSLdzj+P6s4/9r9Uln926X9SiNZRNfTfR4QhBqEB0Wciey3AH2IcciHYzG1zzle27b+40+OOdiaty+4/0qlkAQ7enPpsH8Z1CoIY5FlotLZk0KHGSF8YzECQb/YLvcqKo4oFy5VW5Dkla7G4Zh5c7YXkkbJYZqv1EY7ADvSBwbTwxpw2ALWbZvItMsLlzeQGNPg9VyezqvE/rWIbazdhqxDVHLMZTdyldnO/TzdexNzlFLyHNq3J2rJtZ//OkxPVFK/p8AO4TXfWtW+Dp7CGbO7z4yzIV3ch9qBbMgosgc0jRqU22BAa9TEFNByIrQFQXJElEIJp0AEOzhmLDGUABCBZh0ChhSAkNtBMBwyJgAa+0gwxFCUUaIAOHlkt+y92PXd/lVd0WwoXm7+X/hV/5jH/r3v3b5qYfmllSQgQAsJvPVreD/ZbH4u3FXivm8qm84CxRo8H6rbFINa+d7S7ZPhuVrjrSdgq9ogIYSw6i7HWcg+hzEELmJqIaJ6/RhJCCyOT9iu2JGhyraFXPZoR1lc6eLpOv0+byZW1eHyY5fVAI8PWLqJuDGC4H0eB4HstNWD+rWO2qvWdq+WSzJ4qnRDUnkU9QlABQRAnsv2G+UdliTjzCyB23fxbE//OkxPBA4/qAQOvTleK8znWo4Rn+5Zl0VmIpElrXB2G1AMMARkhBYzSO4wnBQMA4xcEY9sIkWMwCAE6gOCOMQQYBBumbNJ1mPQRqwywuUHBrQUq8L+FR+rF1w3Ns0s08294/2mtamO9/fN/hf1MXbEwpQXqlMXSrZrjE2dT1Oyh1rVM5kWmaZrtNTTM1l+f71/1KX6SkmJTXuZ0Mbn5Zas2ZmOyd3YQ/q6oLTnSeaq/6K7dG2edIhy4rAD2zkQfy1T36SZlsgiv1LcUicF0z6vG16TMsWwztbDiJwKxpWMFHjFAUJZakIsDRLinUcp3HMZTTq9+sQnkNmpVXsngGKn2WI1j+jrpMMsW7Y3XxFkreC8zHhPKRG+8j1C8xlEqG//OkxP9GU/p8YO4fPMRKIVDIWMtFe+QmfeINdZdQ5m5kWu8xBJkblYDJ4hwDREAqaFYaBh5AmGDiC6YdTWhlQFDmCEDAYyOhnugGqwCTAwwiRzb5eULFQaYAUol3DFIGBAKNBKcOksuS0BVmTN0SRlOKBEaIROJhcPFrcNwrOngOnxrt/vkYjfMXQpKZuFPHIDSGaZDQVAlRkUIkbDEAhI86jSDDIEwHEGBBsCLQWbmDUpQs4XmDgVNDTyMmp68OYSyKOtUlENWFbEH2WrkUwUFYm1t2lNWeIyBg0FAi0ZgyYhSGHDIQGZSmuDmMADCEBHk0wSLMEYHjyxTJhy0ETUtQRyx32MNKmXEdxnKwLjtwae2yRCQqwiX8wFB8lFDZ//OkxPhl7ApYwPc0TZIiEOlYiiOCwgqCNCgMHJGkiJAO0HpRGgKtiKpomVBcQWzGRL/NV2+7kL7VVLg1y6aUSByJjYFpLHgZAWVQKcwUDJoMBQiVfBhiQMUUEehwbcWZk+T/x1iLWGhK0vqpg3doSwkHICGbvPJQECchShDMvwrKtBGVGktym+YUMwxC5Spf0DLXYFB7S4+/LdGmrxklHSNbkFFSSGSlxKTAcDKITzLjKoGfR1BoD4IVeMlEAcwNgODAR06GBAVupQBXk14GVVQwNS2kBK4xUoBV83yyTRZfnJPR75fQJayHbd2+5cinbM3IsLruV9QxTY00B2cHAtW4MYC4tdxDSBHgEQTHAWM5QwEYwaQK8wgtDV1TBXMU//OkxHNYXA5kAPbyTUL9PSiOsaBn4l1/tDuxc7alWM7hK7L9yp23ThpMlk0bYSsV1IdZK3ycq80KkwUhAEYXyBpBcAGGtRZIoE+TzMaeuijUdisBU0pa7Dr6t0jtVt1vO3Aig63VmMBL4I9F6zERZ8RRl5jbJGIW4mcyv8IxBj5GgMlEU4JKT6TRiiEpuDuxBnLhtKlTjL0dVlTQYCf5628YdC29dp/pGu9C1ibUhgGw1Zs6ebcIyyNsLrMKdx2qNrDEF0sPX8wJ3YW7KYrvwK7qlrO2vOEg+puw1hLEGmsdimLgRqZklNSUjxSSUZw7Lb1PCK2cxUBI3nzVAm/fTmM+xuGgeBIDGDk0Gp4VmAgAgQQeY0NG3LAL0SW0EiM+//OkxCRAC/qAQO6eTM9VBEGIkUzeIQ54T2twE2zqQyHJjjrbzOJ/WLSG7ph47zjecIiNk3xclyZYI2YqcGAdLac5DY8E3y4QlAjLUefeKR9Xz5bza1eX+E2KFpdp+SWPGhVfp6kVVmS1HYrYKLIclVQmXW9uty73i+7Yi23DswvVxlZcCHLBIBFWsl4asyUNDUBGixGESgkxxH+XJiUtYt9Ws5K7DK0Q4tYT5u3hhi7cjxRjpqVUeSFG940SCxrmzVtwqrVI9XLizxlbEVbYxKRdt0ZHNjKpYmve3hbpmLPbUC02A0kAqwOqgAAE0VjsRNYA1kIgBJkm8BJmDBKHCAxOHDUSAMFA0wCYzE4ZDgGwYRDYSEwsAGPGQx2EC9Od//OkxDZEPA6KAOPZHFRdpliNizIysZZkcT6IgK5Qvo7pmetj9/H1ePA3DxC29fKWcuaMOw60QZT+RzetzD2u5ozMcJ/DxGe2fzRr4piubt7cn5nA6kICoKEYD4vCDHGh9yFmmX4n5K0EX4fheD5QhROBfjJiqZfeQ3BsetkFae7fSLkRUTEsrk8go3uGQNFpwZ1XFdoR8A4XkAch1KkbiJJqxcpQtmP3ejm/9Q8jcgZaKrqyzh5xwSHEIExeZiGI915Pssw8YOVB5Qy16BdZY6iYunhPzs/M332Dxx/6Nv2aosfmkMkVI8payMorS914mCIAa5BgsGgIHDF0PNFDUKAcz7IzMQYRLMAmNgnRqQyDEJv2BWPM3BMnuUpTINKb//OkxDhHdAaIAOaejYHXIAADq4qdDtZjONbv4sBgYrPK4lvFw/aozYrS3IeQsQ5Qq9PsrY2VzuLrNta1Wvu+n3Sfe7w47xPLhhPgfwdCPBiiKnUQEpA3EGW4fB2oYJ+KMGzHFkNIRs0i8D6UwuZIBAi+o8kL9NOTpPvnBPsR+0VKjXOS3xEcUBcTwPUuY/VGTtTF6Vy7OZiwnjJRj9D7sy9FcmQ+oENtjt1X/iY1WmIsK0moW97fZpdY7s/YBzIgylaoRHjjoYRckfZWoxyc2F41ZtF1Tb2WCwIflhTx4vEgW9iqdL5zO9lfWZo9YEIJhO1th14i0h0yIsVmJqcQEBwBBTJF42kgLzJ5nvIZhAuVRM0MEbgYEBGKGxk4Ms4Q//OkxC1Ey/qMANvZPYMaoomOFJiJWZ6GGfiTtDAQimxOD16u3G4jDj+RVmxEY8w4USrmsYhrhvncGksY0gKLMc5fUfGNBX6VixHfx8VxiA8rndvvUHFde9LNLlAT8ZdlvuzKdXJwcCWcVhbgMSGwkyh7WhJwFvcUKJ6u1Ed6oJilDiYEKN1mYlGqdLK4NdOPjSujlCPxvZBZibuBADrTarDcbjnLDuQ0B2QyUItUKGLD29YFVaLqUrTK5+0tm72U6tuSRwQmS6S6iqcE7rE5ddKpRUZQ248J98WpSuAtejUDdAJxGMy82tOzBcocsWcfy+nyqoU3QKQDnG4BApc0ANOgUDq6k6hZnEpQIR7QGOso2p2y1ykbS+LXkwcgoJQf//OkxCw+g/qcANPZDTCA6JlMpvn65ObnWaFNE1DrAk1TF3mZb6RCFoYP+Z8qWbXj41fDaT8zsuL66p6OjbQgA0JBM3JTm5wleJBdF5TTDqvVBIA4mnR9AJBsWyokrJ+eleOFf31X3cQ4zhE3dhZ1gkNUMsYcD+O6ZWyR0wsAoRz4eBDWiGCZwqLZocP3bwSDMnvHhXJ98YP217/0cWQ0TnxgywlP1j5+weRNks/OxEOAkLC9CUMOcJbxxTEhYQj44dlcs86JHPn5guTQI+5hrlUEVmH9XI6T4I/kAJgAMQ2Ab5NCFQ2hXM0m9QGaViV6RRjX5wkkWoVjNt69s3L/mpmSrQY0xNllAIvUjealVxw2dXxHy5RSrSRfWVUF+cDd//OkxEVJHDqpgnmenGdlQK7cT3Loeq+nkGP1WESPNdJc/DQH2iD+fQ4ZGydQC8PG49jnBOI4TBwXGDEQBchiH+WycmZ1n5HYz/NwsZNC2Lk5CXkjGQpSrE+EQJ8Ji3l9DGD7J4Xwfool4vh0i/F3IwMU8nQh5yEMJcN1k2h1iVD/fMkJzLET0OsAID+BAFywaoswLURpQhKFYxHyW9cymELSKQK4ozxGIfxyiSHTzxB/mYCkFPEuH+Q8lxvnUcpRIaQQtjxTmaeYc5KCfqwQyIVygT5v2PNUbFvVqYOAnZ/GIpHtkMU6bYY1rzzVOERHsSUGJRFSMVTEybM4zvEGTw9QL/EKKa7mmnx+exU5+qu+XO7B++tZ/q02zfPq0Jwu//OkxDNAXDqu6Hme3JtQOO5Q1zUYO1wWUrIkXJVXUzjt8uvF1Ipkq+sxn9GYycI5mXbGujiUDiZSsUabOdEtyRNSY/tkkOCKTZFj5MEzmcmIJ1vVBaDvN8OJvMJQkqFrKouhyn09MIuZRJkfh5GmLc5G4xOZPXjIco9A3yGi3khClZwtSaQwcyfLuWZOkNNBuMhGHUfynOQOg5DXgF8UJiJ4dbIWwd0KchohJI0gh8BRlxV6iTyOakql2aKdrcebaXWCjlOpGjSFKpbSMWRybMPY893T7dXkCsTc6kh3iYRDNgJcQQaGCgLw/UIKgFAcAsEFYFzxOnaK70wqLtfukjcZLua9u/8z2ZdJV3d8yV8xaQIkQ4uytN6KJI30qbv4//OkxEQ59CK7EEPZzVHnooO4L7xiiQGxTH4nTNJqUziSNMP0zMpELUDAwM6YOFVLKpZr7Uj5kXlW7aFNHP98i1MeCoRZsNkCAaBeCLqhMhzqYuhPUyxWREQ34U7Uzng/czEW0WUSihKWZOnRBiN6fSKmpNFpkdkxANTs9Sjg2IoeQEwQjAVxEUGIF3R6BnCbkYclh6uhbfMTF9EYFREdH2IZgapUkWxr3ejfrA7aL0saQWiphkMmAl0CM7bgoJFVxBQC6S/Cbo1IOAjwpWv1TBl8YfiNQXDkqr2Y5MSp0IJYQwxvLcxPXMaNzW2C7mX70MEf0OmxqpcyCgxjNZQFaR5wsUDlDLzyvXZyjOLSADZecE4gmB0ug9dr1mi2il9Q//OkxG83BAa/EMDZMKmSKIRueoTyUxtBGzDLaih+XiiTTKJOHo4lkQi0fGLVUpiJIUmSaxypml1qloSlqEvdLw/IrmjtXfKzxVPbeuXrXafUcSdVMVeZyASmEzckk1ZWoSl76tIbi1LG7+9OXYW1Or0XXqunYnq1iw8mqqDnFygYWTX4ZdkwkITPkeMcF0DDkyyewwhMiAQjVgUaGAA02rDD5czlfOU39jfIy7EVWi1Bl7Xm4Nmulx+qWPvX9sGyTGeKwNTcqQ86tnPd2b0zfOeqerarvmB6tZ37M3iHnkqVGkQ+oWhaZCYVI04sLhWWtnzGLITeN9THdstkqrzDTkDjH/Xebjr5enlsu1sdDtGjgdpdCbkgSDHpRe8uUhUp//OkxKY1rAaiAOMNPR3ijQkiVG1sy5oHZydd9z3HSW4YCBoKkaggbOnXW1/COx5ZLe2V5308vLL8IExCNT1MQU1FMy4xMDBVVVVVl8WEKmb+HFtBQKPIQzAAwzZmNHWBYKiw0My2WKx4RdrcVi76S6UQbSyt0aGG32hL6S1AM3IGAw4Do4OYxK0/8O34/Uno5VgSOxJ+34amgNIYMhx1SSl+Wcq4/Zu8DM5bppTcjybbaP4IshX0AuuXEk3ZJe1SMlU0KR8QVyoZB8sHthWKjk0D0DtAQEsiikcl6otLb9brxbsT0CdE+kKvkqtVDzq+KTHFpaOmzBg5PlzxQW0I7yQ7lKuYs7Numl83Mna2Dc3Trs34cgvRppg8kXTSv6GL//OkxNU6RCqYANsNeTD00vuZmv9/+lPl9np7xzMeNKyzTEFNRTMuMTAwVVVVIIwRUa+jcZCNYY9xwIGY5eLEIw+XDKYqMcDMwYAQgWuKmQnU6zIVhY0ulyYEXtLml12yxmem2JtHCoFQeAwCAQScllK1XCFKUWavY+WFtZWA+FVOP410eFUWJVhyG0xFzuc6vT63GVcq43HVrH1e5SqiI1d9BTL1maF0pl9WuzmlJCeez+Qq0WLqE9cdRITcwThUfaIyFMS2gEQpISxMsa2aGcJsvae8SAkuoq9ddjEKCzU7WbWWktNmpoUiEMimENUJmgGEyolVSMyWZyMpSVQs865G1Lym0KkSoZJWBE381QiiSilhVNxClqwaTmY1RFOU//OkxPNBlC6ITuPTNapbmIY1J8geBJEqKXEIl6F3omXVCNAmKBQYHTEBjWMh2/PCU0MjQ+MjEwMiQmQjMExDAQWgQCG2jCUjrMDUdc1mDrM7YU3yt8YZ21RKIwFBEKAgKBgeSg/GAQ43RUFaTz+ONNTVHTgOGFToSwYgQIGaIDqUIUowUiPKA0EEDoWKpBUBYeja00V3ZU4LlV4ef7FyphyGzzE/LoAfvKPT8fkUsU6XXFhCBAy0kIp99YTjEYrZt40sgrW+TEbmI9NQ09cOyho9/ByY1jPZSa3uQ2bPyuEDSbDQy0jZUvIZGcJbbsvfHLlc2o0hZm6J/Oh3YxVYYbUOsiBvwtOSNQhkaqOy56CSam3GKUy5Q0QqLiYhZaKm//OkxP9FFBJwAu5THx5dNhE+4S1bPHy91sYzl1Uqgw7hcFUqjGDYHkBGGbcUmNRwHx2GmvoSGBraGVobmAAsGLJPGQoxGC4PAkAGQIOiQEoOqUpBMFaYhqniHAiOgEYAAcs5bYMOlQazEy0rQC4Sk8L9pivzMU8tlW5U/rXYBWLEACYHObirDVLdIVF5QUGKUzguwpi4tNDMsl2Nx/pyXZx6LVvmnRa9PVeR1rMVpZbMv7SW6WSMOV1HaOzctXbOH3KvNzMO4ymHUhi6lMS8I0JUA86dfhkqZdOnbraXr1rZCtdqtdhdSmPJTF1aYkk+j7XbbzS1a6tYMo5tZqy6PetdcusmPty3+lU2hMT3mfrWtTl3PmvJRBHVCPoXsXHy//OkxP1FJAJYDO4Y/esuMm3p1k9dtM1rb7PLnmqrnpXJPy4dxUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVUakk4BgVTDNDzNDsXAxkxazkRSEMisFkxxQrjDXADMKsWAwYMze8IOg4OIAaCRTYdADR9mC7WuiQND8z4gAPUkzACxkK8rE1LWVOyHELpYKSvVUsVJslJtYPThWEEcDqM9W6psAkmYcnl4axxo02cvqwiMGym40pe+qRxD1Z6dWtU9bl97/rr1DxRBevOpuouYgjZo1DWT53n1p5Z9Cf+ijGnL5v5aLVlItn33mutFXI747+fL0VL0WdDd1XMVmGq0/mKy1W787R3KUnpva241LbSd9ZrVLsUdaR469e73//OkxN88nDpEFvaYVNX6L1kGeinVsXt7tq7jLT3WyzGKMPEAQwz4zTYfJSAGx5rIM1GC2XuZjw9BhoAamhsOyYVYWphwBLBASgDpVaTBwVeIyaBg8BSBqAWIBY+MHzTJSMx33Fi0BEpRXgAFGhRIweIFME+1/telLcJVhabi5NXJpbquBE1bQcDoI3dm70Gw3CfCAOAJDM8odfCSHhTweF2hkPI/NGh9VsrFgvFk5RxHqo7TlogmqAlQvPF61ZSWXUheVt7RMpZMj6zFLRcYunrBOVIlyMiQk1EvOXaVrHB/4aLTkkK/VHySNfiYkK2x/jmVOq0cFFx3GboPb68reoSbdpc+sXJ2ayrbS86sU1dXRqfbgjhoxFZzDK8NVu05//OkxP9GDDIkAPbYfafrVh09yC0bWt5izljTj89FrvwPdXmqPdhVTEFNRTBNCuMFuJkxKRkjHqVnP/wkQxkhDDMgCdMBsLYykQ9TAMBWMJ4DswCgFDwpUxHcckAh32MGjJAJjSyUZqIZnVhyt48mCwUohgUGLEWsL0eRTJhK7M4MysSCpjL87cgm00kbkpEupfemZmXmB+9G0+2/d0sX8QjIGx7KOC2bTZbcGhe0oQz88P7GbR01RH7F+YYXwrIrRvNM3/o17bHUpZRF7cuxK11lGFqyP3vcRx3jgcTuP2Wr0I4b9kmUu5VS484+w478wN3bKhrX7ozhEYSuiT4cJTYzKhovYqsgbQroyQc9Gv16vzDFyOLK3YPDMtOv77Tb//OkxPVCNCosAPaYfdTYHEnWpk1s7SX6QxxbOORL4AOdBAMNKNuUyTJEyFh8yICgwBKc/gAkzAMoxSElKMxPC4wDAQBAUYHAoYDAgDgATAZo/CQ60S38E0i9yEGgABxgMAZhWFZ+TA5xOQwBAUIzh/FbHtUwgSy7DZlV22AgSzUJCqbb1HYjNrKkf9c7zJELsch0C5iEAECW4X/XGYDBrKCRANNNEsiBQDt8uyEOG/bPEwGvKANqkPCmuUsXhhr7X3/jcXjklLrqjR7LNobv2jOi0g4IxR4Mv+1OIvuj2XHZAnQ76IYCHTHWuthAAqR/H4ZG27AGcoprYLQL8vp7l22HyNkZddM9wFBACKEDsYahPypkBhDMdd0wxUg3NQ3X//OkxP9p/DpY/13IAMKWOQ3drjSVY3TBIacRZQwBgUI2yW4GDdZ3IZQlvO/AAKBQDgsrQDjAxpECpI0WYpaSbCjEQNQRlK1jCCCCAIIvSPpCJUJWKrsOAQAwUHEoHp+JMMKQoi5bgVENQpYrTkBjO2Vr4LYBUY4HAw0ePU0UpBx8EIAE5EwFHy2awTsoZrebm/iN6daRb5oSEpTFBRHLvv28Ft+GyM4flU8IeJ5ISxJFAsg3Fq4ACATscLUZXYiQwY/lmG2Bm+geU2EW0d6hHgFBrr0bAtmaAploSZsGCwAECrNVXtAMaJQfU3HQaqTtLFMS1NibYsrGBCIFMKotWaoY+Ea0Qr1dlK11a8ATMKVwXIMoBR9LgggUMoAcbEgc//OkxGpTxDaRUZvQABElbVl8aHjcYWIv6agUKkC7z9N1eGUutDFPe5lF4vKn+qXaG+/lt+ZHA8ip57muVrU7I8vqTs3nYp69i1b5G7D7RqvGpdKKK1Pa1alWdqfsSK/T08OW7dm5L+2u3cGUrmd6tLo5ZqtilLQG/poPqu+1tniuFNHNtw44dJBi73Dh+qhLTHUtQ5hhszhQFCHUXItSkkMZTlUx3Ll4s+QbLIrWJgRbJmrP6SzG4bj9Jelss3LYlelE3qjvU+GeEQt37MzSTkP5QBL7mu85SRixb1x94NrZ34IlkZlsYl9LJpjKSU9TKvoAAByeNAACAavaOkkFhM4wBMZXiIYCjJt+5kwkBN7AJux5zCiJ7NUv8wspJlaD//OkxC5IfCqiX5rAAayU2Zf+H4MRrTIXTAQCEOBVDKIZX8374L0QVTkfVQWGqpc2HYHfOEOMrxe67V7Nafh+UwqsorKwOXHJjDzYpjq521eeMU9mKRHtSpEpNBchmvnVjOSseES5rj/5xGNS6tu9Q4fYuTE/ar0VnOnhM3WmoYijr7/eEqpeW7uOV2iv42Mbl2k7y3QXLG7tuWazz/kx9bWW9Z5TcZgmt2pat6sXs7f4VJZZyrTtNTT9V/4ZXXNRaHH/bR40h2KpjvnA8GR3+Y97Tcxpf13n77jjz9P5Q0+V2IZ4/T5apLOX5c7v/fikzlkailimaxIHEicXos+Z0jEAADVXUAEhwRrV1wEIkUUMIgheEMw6AFIRYgKkgYsE//OkxB9FXAq6X5nAAZRtCmQOD2y4ZQE1JWiBFWULLkEiqC0oQ+SYt2mZEsLSRBuStsxuIr6geecRyGgEQWutciBIVebi3IZYqlYnYp067rxs/uXuy2RQO5SmtJTZ1KB1H0l0txk3Wxw7Fcpq1cjD9XdVpXfi2G68ppYlL5DSd/CtFYjVp8avcLFFRVqKd5rCMy7Kr/95nj3Dn9/97qXKPt/eeVzPU7d7jP0+ONu/SaoWcUkCxuV3IlLYzDuVqVS1nK7Xk7Kq8792Vd5zHWVDOfO47yynKlqV/TWYxEIvPdsc5X72xz8LvzMYmo1Zs5Xr2X61dq//9u526t+bk2Nn9OoPk4oAACtWNIkBAMmJRJAoppZgFod0ISoClYDThoID//OkxBxEdA7KX5nAA06kjPZlIvkBDwMS1pirnrWVXARX9W0vNl0reS87tRN2XRGHFAas1Q5IMNLaQ6b8N2jr4zkDRlmzNoZnwF1Opr7vU0MqbPLWy7i37NJ+1jg2VnEbmJK4GERjVneN+TyiG6nbUhlsWn4alTxttFYi5NWpljUop6dh2em5m93KzNUz2u1ehqNV4Cm4Ydu7Nw1N42bncqtizTfMyq/9idppuzev6wt03d28bkpdhd7vP7hEf///X/vK7MVJ+xjc7zHWOO8v1RTMop5rOYoq0PW32bLEpDrfP/Wtdx5+5vOcyuZ4/nhj3////f/78Smjzu/jVoL1lZCuSgcBmVMQQEm1DTqlyTL5YrOBklNdSDPA5C1fLPIE//OkxB1DK/6gw9vAAJpoVSzDHJJTyi9SxbVaOU12USyQUsOw24Mw/MIbukIyAFSBjm2S5T0U0L6LvTIQHixwdR4RorY2UNklr2RaLwRYltPIJimgGZf+cpp9s8Ih+T0+4vIcINYNH19utUiTt1pp8qS/DMjyqUNPVkViQ2Y3BmUTdujr1pNKYDlWen8y3TbqxOxlDEtwsQxftyOd3Hodnb1bK5n+e7GtyemmL9atA9Wxe1T1aP8LueP517OVamjfw7hRWZc/1qQvvMT1t+blLEso5ANJVi8UmKGtljnTZVs8f1W/n9y7vd65zHO/zv939b8bt792qlLfBx5/RY1QsIMZbyITTRKjydkgLgAgeZERxyIpUoWYSlyYRchqH68M//OkxCM+m/qcAN4YncJjcdf6ltPtG5uJTc7CoCkUQfZYz4sOYcKiSLPJAGoCLEhJVCiQoBKMEoRvALE7kxX4hl8ZE6Uun6h8jWnVUxm4XFwqPx7Th48Whg+MysM3y0lXEpwcjwehJLRINRwKDby1aWTgpnLpjrZsYjrihv0o7DqfDqVXiCdwMr1ZUhHw1VgNQ1p0pZjSw7yyEt386mI6edWnVWE17wvQNHF0bitOwaxrFqCiPolS1DQk58cHI5wuEYfFFnVqitrI5Z3YPm975mZrlLV+87XZnM3fnZ+rvx/ETvayqgcaoXCSBeAysywxqHO4hQUmJ8AISp41PQzFaX8rVWl3ZrRq18ql1/OM0uOG7OpdTWoBcmcuPiDAqtiZ//OkxDs7DCqQoN4Y3ZLnIrNR0hwS2jOlg0BsZir7WqtJD1NTR2lsajP7qS7fdvtGYyvJk0qn53WPaa1nS0tlMSna82BFYIwNo6HR9a/WrV2tu7ate0VgqRu9Hu2hOSqWVxkSlS6O24TphJJ0vWkI/dkxmJDigebU5JV4+XRnNWlTsDxyoMjI6feudR1KogqPWnr1eXPLYphZc2XotgfrV34WGZcedzsv3wWes5W8F6bHBRv1mOzlJ/K0z3MRAlUADKUHYIgc0CTOIZzBDQz1AA0WZGMLTGAFkrew+8PeVZTfpefjrPdW12tfs1u42cb3atWUy2IxiMSFoLuxKB41UeJ+lJO1L4Zo7u4apb+f3NIwSayMJU4KNWJR2TSMmnEk//OkxGE2LCpmINmZmZI6uRzGdE4lssVXqn9a3RyqfKmrIwS0jNdzSM4SJTMtst3JLNMCi0TrJJMDBT5poCCkqokkSSrewNZHKn/PRqiRQU5yTzM8sAhOGgqLgw6crSKJLAYKJUSCnmdYMo6tGT7qWLzkslYnLgmBqerT2Jr4CU7q12QoamGlxgARxo8GCAmYjAxmq6gtugIsCMMPURCVe0pkNFDWFLllrdB8dqxmkltmQU1aIwZFqO1OTTYlMjCYRiABzZcDFYlC1MQ4KXqai11KVcqWuCXtStd2jiLqzU7TRqNSr3ZirpMueuxJKONz31p+zLHerui4MZkb9Ragn1hSRCYmFYhDMRmDAshdJMljqJEkUnJNCyWOWat6Fj70//OkxJs6g+YsAOYS3dDFCydXk0hQmfaydoWZHJEyJW321pChbkIcmdj8OKRpbbFOoSFblqIvRpeuktNlLzWlCF1PpUk35TKwre1svWxl/UcvLy8taX6942zO4gthIPzTImmDgMY/EgVCJlBEn1k2XgEgAEApKv7trKDpukuWMZ63PXoqnjPcW5cXaGZds62vyzqxXQRCUKEPFsTyvOMoYZdh0ELPEJSQ6PWGrVMotzXgxVTHlORHVUUyhbjvhRvpybGFuc12oJtpltUCr08evWNQsz5hVJzSwO5SvMvX7K9bLZo5QFc+nfI1v3WLJFxLK9q1vLPG7VpJ3zk+tAaY8fEZrf0kfx3ODaJFiXmo8dwMPrQW2CxRr1rEtNSz60+N//OkxMQ7lCIgK1x4Ac+tPq5tejlGtvEXOa3rFj1gwd/+2r69rfG/E3aW39dXzf+nve2tfchyduolShwOBwUDgcCgYICTExueLniJYyy2kBVJJBDuYsNvFuilhioDWF79FYEqYFBiCpiBoBAnmuZBwRD7qKBmEGIszmLATdMakdr00SfhqLvKWGACwiBTAhMwYoMfQ8ItL5ZWsDQYy4IAAcYMXQ0MCHTbpYxl3M+hSJbN3e8KaWZ6l1KGCjD7isFPUYIaoKmPFRg4uYqImKBhiImkRzv388Mt5x+L/rCTSpxFmDxaCicSI1YTDwcCh6Uxho6GIO9f/O6/vd/C3cSQfe/nr95UmzGh4xktAhaLC6owMBGLByjBUBwUPs7EjT////OkxOhZ7DpmXZnYAP+f//////QPxjTRR5LUsnLeFmgfh5LZc5K0wgRMpCzAQFghjhULBpmggYQGIkEQ+YsUAYFDAQzRm//////////////+Wa5nfpM8rGcvmLEhl+FJdl+f5mrCxn5+ZmJtkMaKDIhIOCBYIWcAhQBBiX6pyUHRWh0mA0BkMBw+ipB1qDbUgMUaOFhL0cemuMqo5lasNOlI5bFqrgxq1dvX7Eaq7arVbSz7qWGja1l3aWrFjT14GVr3rEac6Xg8My+IpJHInAqOiovLa0VE11xVGsjLN5aarWUM1su3lPtWr1HTh9w+jshxLl2Q2uysjal2uPLnq3g9o4uyz+uMsp/cYl5luCWyauPj00MjqArLjmi5U6l+//OkxJM4fCqqI9hgABmA6M1KXzXNsTVFjMHioWrCSjALHQdoiUySo6pF5fToqJFy2K8C09ajTjqQFS0rHTdLvbZ2WUOitctWqRBMErh9q6rUJyVlSukwPfuayxAgBEPqPGgsH0RmTTHS+G4HFy0E4kEiypIjKrHgRKMe9P91vfbzNsXgPYzHe7/dWO0FkiFsiu1OzMplrKkMSMdxCIaiKRClyl3KOh8lXp0h4vSBwKyAUlhnf3/eW4yxaCD1k+3aW/LpLuT1PGEDIkVeWIUMewxvd01shLziump1+sWbKScd3BIPbsHK4ThpHURzpDH5aPJOXqhJYQvYWcsK8obcTcJfjE4nWHQsLTQ0PjNCS/VlPAduMMFY6gPYqMwrYD4l//OkxMQ6Q+qdYNPYnamFGsLB45hNIqY4OyrCVoWVDcOSsP81tjDj3nLtc01laA2O3uUAND3N0NKuHvj9nP+iaxgRnCpvAjc0V4AaQvx+F5LcuTnajLMLL+bmK+EAbqQFeyopO7DLImyt8JYqmohABiRYkIfUuzDzkKEMQRkZO7HqBonkh5qppEOcFeZ4LNWyy5oesQj9Z3GO+x7Yr/vXtiSP6UgTSx3sFD6pPbEdqruLBFP1PqJXIQ+jMkCO/Y2yarBM4z7ncGRvZTkXJyrJxH2aBhEzL8TY2i8sh1xXyLb8Klzb3JzePplxAdsOZDIOg+VTBKJEPS9peZVoerFeum9Ts0WVaDBuFtiAkRsmDACEg6aOjoSC6NUVCuIJLEDS//OkxO5Ak9adYNPTeOhJTCE7OEYTbkWuS3izMjKtdaSb6gmUZupWYOyRUEJh5EYUCxQ4d43CkzEkn1hcaPM0AhfxQGG0JEnaWpzBywCxX5Qzw0kW09PtEwtgcDS0IODGQW3iHrBWdIzF4o5HJc9KwzfNwe1SCHjKnkYCxGRztFRWal2rvDCltUU3nT2I9JLUzGLmN+vhhzPWN+b1jSY0sU1KY3BsQijWI+/K9JuGlfxJyncj7tSiLQTG4rAFFbklqXQ/TdhzdLYpqeVZ3rNLXhqbtxmMR+W1XqfnKKymUxbKGuTcc5JIPkU/SclUBQ1lL+UrBYFtN7SP7nK4atRyzVlku4/09HrdqIRabi25p/aKtXnc3ZvXZjKZgXC9Lq8u//OkxP5HhAKc4VrAAcZiGrWFLjQ7ppqrUlF7OX56sfcsYb7v6+f26kge+/7lMILc2OkAMVTRLbMOMIwsjjXhWMcJ4zWHzLROMjBkyaPDlScMDAs0qWDCAqNb0gwKaDQg8BKZkBMYodGeFBiAAGAZjDAYtIBVQOqZBalHjwz6MEtwxoYKwEzCPMeHWVKqGGgpgQABQowADJkJB9NdkhdMaBkkEAI8JjQ0YeODyiPBauIAdtaBgwA6ky1yG2XgIDeZ+ou78AsOUFIgtXrrMsYYl+km68yy9733bmIQ8RBJdxyGcoA1F1JqBpLGDCQwMEQqEAaCUu+DgNGkRhJQLAYQYuJAakFN3BSjLtjICFBQCgC6lgFa0iHATtl0uXZH35fd//OkxPNodDqAAZzYALAlcp247LGJrvclc7LlM3DeVK9lVx/mlWHAYI0FpbiqeLVokGAhIoEgoGCBxYBijT21RzYo5UHP277ZE5mmKXrdQQU0ShVlhbK10bXeiJFVZ4DjLIZLDl67KHqeVwk9nkTzDgJzHIeF12bsogRsClhbtCSTAamjdoDlDbtcooEm7b5sogiq7tF2HH6g+H3bpaP35ieESv3+oJldwfWoIlTWonS09elgSkoo3Xq293agAEwS3DL43MpkE5EFAC8zYbPMCoUxarjJIKNLsAxeETFgNN9hM04zTWyNMomoOCgsJjbUQ3fqBFWanYGqoIWAgMlAECLnGfqxoocYqINCMIAwqEBwGhEvyNQmGWvqXN1HR4IM//OkxGRQq9J8C5zYANvXWEYAxlY25fKnKroPMOTmgRwguGSqXzrowUyvDfKHCIgQJMMD3Ej9SUuEupMF556bfBmFy5d7zV8AixhIooaYABl0VZQEEpwxUuWhhGofU8ul3oZu16X92q3dbiMZcJcyh6Ky6kQS9yAIv9MSiblVDOQ6/0ZcmPP3DeF/va371rPGq5Re5W1Us4+sOx2gizPy9yKUFsiAIBGInPy2LQ9jhGbmUBNhZg9T/47/L98/X71llTdSCYc/V+XZSmtGnalLuv7Kq1ealVNv9SDKzNY0367j+Nz8sauA6GhFZ1X0QIgGMgB4ZbynBgmI4GlipyZCoLhsBJxGB8FgYGQMRiRBSmC0EmYDoFZhRApmDwBCYBQG//OkxDRJdDJME57QAQYKAQhgNg+A4Cdyjh6jt7gTEMcTNMNEggKqmOIGTEAEiCAjxJ5NycdjMiL5BwqNrNdRorVWWscm4Km2Zw5AEpkTsvu66xoBjjt5p7WLc5DlBKalt17MHy2kf2RSmKxmOQ/UjVmzSSecikm7IH8d2BctvrnlNZvrerZa+hqYx6YuU9bs7E5HTXd0FimzjOqaxKs/3S3b1L+u5X72MuiEUltqMRTB+Ipas1su9/X4d5y7++2c8s+flvf/vf/T2+7tyPC3bynJzKcimseb1jzv/rm9/+tZf3/5/7x5+PN/hr/1h///4WP1zfb+fb+GG9Yc+xxZIFBiLStuu1uy+er1f0bGxOy0eCIbJiCzHnbKpWlQre44//OkxCFFw+rmX5h4AwpprpRSs4MvwuHqjBqHBOXkg55rssIsbe/J8ZB+PRY4wuaeLgiVy4yu3TgljuSA60QWBDh6EITSMVij2njvMlhf5bx8EkY0qX8l6Gs5czTGAYBeRgfxY+9PwM4x0SZciFubxJBllOgR3qM2kqkE+0zv389faiGKhseqNZL+ZahFvLGiZXJ1GUyvgMkFdw1RExSmvSzyneGXIXNdGQeakQhpiPx+OJ1gxE0lVSp7ZexavoDm/US2XySJX5+saxSlojyPo60NLm5n+hcBzUh0KpDJhcEorxYGVCzgb1W3xW8yWlja4jzN1zBhN0KA5RoUa+p4ERHzWxBgBEICgxoYOj+DAMRqy0AsGmToRjAoBS42nGNn//OkxB1AS+aYI9t4A3UWwzBxgeRjDAAChpri6JMxMchYhCocEADdHjIYS00GdeQmzEzv+oXl38uIGY8SLA982b5n6lOFD0YcDA7btRc+9aUriGn4sZcEpE0QlOK9PpM9CcJE2y4D8UTKmY6vkNtrN9s1BLBGeKZwgPFG/hpB4ztKMcEwf952mNdjeYhVxCi2tDmuzS5P9rnUzJROKtnalyx3PtkdKSO8gRbxndNQKe2fJiv1BteG4NS6a6QVl+3Mq4bkPgRE7Hla4lO+iVxH3WTD6sSLfMuNbtSnveNRjh4eRK2V8OPdnhRHiN97EVmVxCoONIy8IUERZ5UbjQtR43WMquHqoVEGJEGl/GGCoDQoPNOYDoBkmJyrZoJxqg0q//OkxC44rAacINMHsIDTQX860MwqGYr2KXspTvGxR4aqzNPR8v75net1q9W601d8DOPbiExvtLjv72O4xBbZ4lCFplovqVBiJjBsUQZmBgFKpYhLyQ8dLSNVY3RI0Xd+E2aMC/69CHU4gDgtKCeSlq8vrLWaVtWP6uqSUVDlYvVtlgzXlayxo3yEq41E571H62/ctN96c7dv8v/LTLKnEa6MGAMozhBVeQQIX8Wbb/npJq67kkQy9jQuCF0Po8Wtr10AoTcAFuBzkbcTAy2DZGBL+tNaB2bCe7RRlceVspqydcpnm4gCKAo2CJGXYlr4NUh/N0WzUeOUtvfMzlvl2Tb/Gm5jKcN1KSfxqxWmglYVksV3TUdiZyZTFpIfDkBo//OkxF45dBaUSNMNkEInGKm6RGtQisZBsOeAqRFeLUBbogsHMIkmreURmMJUVl8qks9UJh7H1hMW31rJNZZsSXETbsJFeZbA6X1jB82648qgLS7pPtdlb71p2q3NrJf5PafdEZtEBJFI7RQmrPAjqBxAFIInekFp6tDLaHNjaOPSZi6fRTTYElmCVZ7cqo5cxz1Q561VprTxhlYCelQQY5ycpGKsA5WY0cHCzHCxQEY0IYMcIg6AQBFhkEVhTACx4CFQiWQEAsQZcejkfmKEfQxLmHq5b6zbPZ6015qD1rtv3jJMWtOYrbX89mi5d8rqyzS0ymA8DwuOT2tTF1qvatll06PqHT3rUwlHYEVYkqDJ9awZQ/2tLvlp5p8xJrB9//OkxIs5/BZsAVpgAXOXGTFh5lbB7LyVS0fVitZq612dr2tPVxd9ct1ly69CUTnrQreautougPoVsBk2eoRiwfJSa4uutZcMnmaeyewrYHjl1qM5jWupj6F3vajri620MorQretrtnRfFAACQLKIQwGBADDCACpZEaGKUYjPPgGjUWCzUyBUUwIwrCqgBpdL0wgwINmAADBooAgtlzeGUhJlZKY+Iw/MUm1mFv3EWQaQjGrIQoAnMvvcO8zWI6jUHflBtKmZmImCkYFGDGAC3NVIxFZiB3Aii1GltPMECF4F8SEpMtNxJShEozpLmNIiO0h5Hcq34yYuBGKhaeJigYBgEmA0LPzu6vUV/VNRw5MWJWudocOWzFAoyUjMsOjL//OkxLZiJDpRm5rYAIYMiDjPV01UPBQeauh1Mru+ZWMdXscak5GVztux9nEhhE/8gJjsIGDAgEuOWmMILk8RIMNcODOkgzIGMRAM+a53+97+/1/6duH1Y24QIpY6c/D9A/EchzOJxc1ZoNGIDboAMcDAREhKTESEzEHOrkTZxlFc6ycOMnDqFIzAJM9J///3///////////4SqTQ/K5/DC7PuvDEUhzG20+ORSWc8OJzfS0ww8NYLDEx8x8NCAs72LNhXzWRcIDwERuSaQVGKBRhwMYoOGEDQcYF+0pysHq4aImGQ1+tcALC5UcJCnY0R0VUOupkIEYCKmNl5opqYUCg0sNYYjVhAwUXLAgZIRIIwEZmDExkBYHEBeAxAUMS//OkxEA9rArHH9tgAQhXCiiRBaMiMrPR9iSJjExWrl38Vidx8Wh2VFs5JJNKo8lWK6MnD0TQmuD5GLEoycqOExlUSSTViB2rdmKpSykStltUfisa2XuYgYpu99IteLiFeMwK97tIyfC5U0drh0/Ctucnrrk7NOyW9zX18wNQZPc67+fNa49a1pZdxpdbqy1aa91vZlc8yyteliZXGTWtPWtNl2swWpO80ue7LdMu0MjlmtL/tWc6XcanarrfC7OwZ9YobZVIn4M/gFBQsRsnHEGHNYCkSVLqmC6a5zbPOKglyViocwCQyHIuIEDvbJ2txXdmTjVSRe5abVG/X3w/2/akLmLE1iAdm1DhEjWa1E570sLFLkLSI8HsfyodqzVC//OkxFw2g86sAMmZCCeO6klRnEaeNSrO1bykwPQNoZ+RB/SHgD4SeSF7xXO/hsgnFaEd3DMmrTAzSl07W2FD5NK4JFcfi4IrxbMlp0drW3WrynTPWeO2fTXZlutXDt1CYbjZTmDDt1i5841ayXI1qeHpo3sdoZ6Fp6W8efah28HdWv/lfy0QwspNCAChj6hhqDuaokEasHeBMIHMskYEH6vzMhQIvEyMv+DhVFQKeVIgdsxdl81Dkhd6gvT1TCcv5WH0J5Gmf6jR6R94j4fwLR7Zg4gSPkxGMFEFY4NqP29jTPcOo0Fa2bqjVKpGOxtY4ESwn431blQwxTolhn49qeqEMpyn4qVCO5yYUShzi6PZywwK5zhqSO4HJHUDG1HO//OkxJU4+8qsSMvTPdcyLbKJFT5jF3tHIGuMpRCWU5GvSYf0XOHr0p8GopqmvZ+tbnFhrEXQIzROcRo0iM6kkk0ctlheNwjcJ3DYTzIqS6kYTqnwpefqcpJ/LLp2GGAzZfzWxF0XSMtMG0DVBxZFh8/sQAQFFTIJLWIVqJGOCDtC5JuakUIVERGkaqeMRpQrK5ijQYMXNYvzF/3X7i18bEZmw+cpqRdvtq5XMSWHshB1Ll7B8FhdVanbalW0vpCT9UyiLs2HMTJ00p6AXh4/QhqRzdo5VCimc5TCMpvbFKoYLaZNlUhsRO05yvdF1XlUbxynKrIY+VAtCynlU9ixOcyuc4unuk9Hsnp9KVUxWFlxDe0o+yy4y9r5LTstZVa9//OkxMQ6q7acAVl4AW2zEnn7Unn8zFEfZiMUeaFH3r29sb3aurX1C381r61xmLXEaYbllQENBVHjCt7zHECzdxXTDFRTKF/DWiGzIhVTX92Dd9JDdgkTVQWiI1DFwPSgfjCYczHELzFwOArBjFgTJQeaNOppYJAIJGqgKYZMoGCidQKCT/RZXqQ0viRblNx05teTbJ6KmVNaiNt9YYg6LwuEP/AKZSm0UbQdBTKVGmW2n1Zw8wKADk0r8sSL3NfcbrXQsBwuClQLDYWGtMREAJRzQ4QDXsOOtsDBMxYRRCBjFQjLIr/LhL+hYWERh0NkQSDiKAgFBTFmxZGAA4DAKNEEtOl4wxOtdECsqUqaKAgKXAMEAEDAEv8IAqiSokra//OkxOxjrBpsQZ3gAbDP+2JYYaAKAlJgEgBGxOJVWIw9BrPUBABBoIB4VBzEQMDU1mirZRxjjPYZcXkZg3jGV6sxT5irutxU1UWfxyoLoKWEMNbow9N5mL8OTMLQTvQCrydlwYIZWo2KAJVEHAlSaCjTHDqV7NyMwLTUsRVmgGQS679XL6v/9PIrszF5bORGMNuuqAYYsyqva3zf7hpworKpievRF9mOKcPdOYnbITIQCoE2y2yyWNttuOWBQkh3C1xw1CEYypz9eOhAQvAo06KjMBJsRZdZ6NYFKMNguopdTgWhMONIahppGYipfAoDHzCNiaZrKy9xeJ34KXI5jMF0RP2BMvfZ6GvPeypUzW1AC+jAIMkz1kAjroePcecu//OkxHBZxCKlv5nAAxM6MCS8TkxmHFuAJiVkjjjwqQLmtbgVy36X8KCR5GCQuNdh9kQUMFCET1XO4v+L6f8uEGeUbm3lcN/X5pwtUlc7DJoGdJ+onKrcOP0pQkgnGkQpoRDXIyygsXqdhCE5vC3r2Pk4L9OnPSmVNKHBvOki3JHmkdKHU6FyP0yyMRiWRtakRftIhgksgCINuhkxOPNyzhqONsQoLnIqM6ROaXRtGe9wnem60uza0nUmi8LJXavQ08j/9vy6GOOw/kScBrnKS92kxypL3wYnPE5Qy91mRQMKgAqnFfSCoYklBMUEq3lTQuo7U/MONbep3lO2JQ3S1O0uKg0EAByAINExFO+bFUFpubCMsIeEgTaLFShxcQEB//OkxBxDzCqmf5nAAeWFG0eDUQNgURBJ+qYp1mYC3ByV79WETOl7cV+S5gzaP3KW6snc+HFsvkwKzEoxLX7ZROUkolEYf1uMScaCJI1i7Zv0kWZVEq30DZCb6YNBDT7SS9b5rObzd6j7f3SNZqSre6rxO3P0+VjDfev65M5Z7hrHae7QH9d2W47s3MN71OWpZyiz1l/N6mpuxhl3lfu/lUXcKRS2apst8p94Z45csw3cnrtq1Yz/eu//5U9WX5YV7eFbHHDeNyUzEWytU1WzT4dzt65zfL9jvP/Lnf/5HGIhi+/4Z3ZTjnW7v995n/zWcqtPQ62WNWtutfxwy1WDhtULuGPmZjAaZyzF1TTgYwWeM/ETPmMzJXCLQw8CGidK//OkxB87k/p0Idt4AXRYEQEsYhAy+wwLmAA4OJhEFuamlAz1rzaoWZXOL20bcfOsXzjFoWYurXrpTqkoEsJVcM7XWHL4WILbhycnJ66hR4MSTyWrLbfzJBVp9i3kFH1g1W9xkkfvWSkGaaSe9KRr7vqa1swcV1t9VU5Wi7pYzYJctoTAjbYmZhixmbUXT2LjdYvnhWj51u164zr3zj4rpt25Nrg3Oa7iomVPVe0fR4z+ZstfN3z99EdR1e+YnFV1Vkk8PWt3xZ+2wJPG15bwKb/znFM/F6x5WNb3NtVS0y5FHhc645a4CoE31eMFCTT0QoCQ4DQIAYOXKsVCVioA5YcDM5hLBUUGmt4/00kOVbY47OqWGNeHPvVH+axr73Lm//OkxEM4bAZsANvS/QOajLymTxWnlHc7+LPuj1ZZ3CSu4UjbhjcGCA9gxIb6CyMCuCCKMjksXlCnsR0norXe+pvndc73utr1jErktNlQqsPFVRpfO7EO72T0pCuGswYKFS7bcFxfWWWpvjkWJXFpV5O9deBfVm/qNGrF6PERMjJz8mx4lJFEYHioToEwqQiElfSL02ugk0qzD0fYDznW6Ur/v5c5J9hpXLG22gCI/YBoAWAAopmghkDJxgYqJEAZYVFVgZHNI4V8lqvdEHH7sc0M5FKrl5IsS7RFFxe7uFhsjKhslbEmiq5f+jHdOIeTArBBEoHQdD+AvphLXAsBxotehrC8qJLUIgD5Qey9QSZL5RCkXA3TDogMH0RqujYb//OkxHQ6PA5wSNPYfI/bcUQVhju7RnPrv6hQ2w832Fkrez70Ty1TucOIWeiPGh81+UM3Jq4vPuqqHkCH8L77R5xdhbPXrr6VuiPrO87ZxmbHTahxac+Zr052dYqCWpmf44sPyWhHlzzi1tH3WqtPo23v7+m6+9JelijEVst0DoWVPwgIChNC7AxfI1ZsM0wWiMnKw2AqN/5S70bhp5H2itSTu2dqaMshE67RzcrzKZl2r1XdvVDPD3aszNGd6yn47Grz7OOMThVm8wnhAU5kqBdm/CNFwG8in7iyzqJkOVPHUZgmEI31az4UhCoTtducd88lplE0imTpFIF5xm2q9Olb0vCKk0IySEbSDpIdIFOjNMyYglI65vHrwEAYGVyc//OkxJ46rBJ04tPS3TKC3LKZlEh+DnsjTiFAvYfDaM+rJY8owQGC5dtyBM4e4pIYEpwlgQILKpE5Cy0kydQNxZI8zEG3CcanVJUoq0SebGIEUIoGV556dPbiZihSEUU2et+ou3FhsE1Kailkuhq9LXJopbSrK4fkES5qKhWsh0YeeyqZ04/eMlVPDXEFv3Z69TqGMaLaS2mMR5fCyQgpUcaJYjfVpz6LDDdMrmymAYhoHUfpbgIok4uaOSqXFwHW3tDyyEK4cW0uoRxbRoxXBl2FpMteaQ4WJJMqI1Q8mxSbCRxFqs1mpFDBCCBw6jQnSaICrBtQoK0lAwYbSC4zp8ggcGyAsSAAIZBoVQxty6y6rg2TmhRZOwyQgzaxIuKk//OkxMY7jAZ4AMPS3WXUNI2BSRstyTqSNg0WMbCNsM4lOGrv9rto1I3KxQwqgjjp4nM2W4pVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVDW3khIhLKnmE8FGq0KaXBXbUpop1phN0R3Fnn223kYXBjiNj3TlCYZJ5mKI9bEuxZa4sjyMdiEOQ5yVgDBpiyMFUES8/DkY1M8nXZ+PHM53ycQhThfkgLiSonrpWt0aNlkZtxFJcBW+1kVuHJ9OUm83FOVem09ltRx65JSPLLt91rqk1IHnTJknVOskfVYPtLkhpDz7ROQMMKkMDI0GyjZgWdWrsn6ueW4ik6zGpGY5OH75xlUUVyYoZRn11WWkJhEZT//OkxMM1rAKFYHpN0fe4dl7j7Dy54dk3NZLEdN6AcQ/iU5+mgylxiqJ5AKwnDgjp0iX1xO9vQ0vm1chJ+liOxPmWTpbMx4hbGucvyiXDImWVhjIlTF4f2IO48LpO4/CzVFRWTHghRxkoqmej0KjQbYKk+nUuFZxf/ZeyIqyLOoVzsrR+QEloUIn/LxJQWX0jbd2aPy5ruV4LoIhWOhJqI4SH5LOCcI5JM0KqxYhHi4nxcJCEflscEJDXiUPBfJgrJiEtMSxAEJJAOGJweWKY5lpc4Sy6X0MgA2LJwPpUHwDgRjgPQ9BFA6TSWSdKq0pCQOglRrhKJQAqcWK1QNBKHkplchkfVHB8QiGeuD6Oq0okZEdBOOqt0JUGIuHpiJRK//OkxP9JdDJsAH4ZTTN5yyxPYrldCPR+LCQt+sNhqH8slcsmI9FswlMfunbH/Ovrl+S0gmFYrj/Q5UpyEpiZmk4tCEqhzR7+KjGeRjVimO0vqHVOcv8qqbjKUDFHRp47Xl5DdxY0BTPqthwoxSi0AmRZwQoiSq0XI7rIbTlKqrtoEUo6lG6MMquYQzRNBXKvRSAdoqkTIT2SSbZ7HCjkNRGmj7/RSs7rzQQ/crvw20KH4G1dtdwm692zZPj1sxSp0E6PhSYn5JWmxihmqIrLC688fj0XDVGXj45HpehxJEKx+TEpkYiKqNTEeC/UdSSsOiwZRrVlam5khJkNshyOp8mH4OsZHVWcvLPRYnLF4q288JcnN8ufUKtq4a62lj6N//OkxOxCHApwoH4ZbaeXFT0UwtqHT7ViMaFRqrfgagaXntnrMvhZbrhVhIUcJbIJfzyLHEF4XwUtOkrbVCq0aQBwqdJ4qUYUM0DLFcE+Ik2F+qdZNq860u2alX47tkwqEgxY2eCjEcTjXwooHUVwBvQAloi+FhRRB1b6aLD0g1DpcDRMnHgF3yziAMNCFKg4pb10XYTFjC7FTQ40eBKCEOEpUlgEIUlA+Jy4GgNDYsIZ6vPTE+O1hUN3gPQ5ioSh9PSkYKha3BjJXTxPLUdTE7P2W15YPUI6SHxGMBKCsVggVlR6WRSgB3c0kmDFcHxCJ5dLogqQvXjqJ4HwpuZoY7FlpaJEmTkRajOLHJKH8tGpAMhISVHZ4hnkB6UzCNe4//OkxPZGDCJkAH4ZaYLLS9136w2MTo7rHeOBptATL11E5dOTlCYqw2pccii+zQYqhFBCSAqyAzwXJgYwhLQHSWw4DeL1KfkE8Hh6vIjcrESS0uQTxxJ8vzKllLCdl7cla5LLGlVflVO1wnVYUCKFuCSDUTZLasEYMzVUqolzKdPCgMbdSSG7WnGf5VP1hC3qNBdWEr3TPXSpy4IcdHGjSEkKf7E34XK2CDi4JQljNSOxAPyMVyVLS5tcfMCCcUhbSJ9Pj9afrSUyVCyhJ4ztpYDVmI5XqjofF5GTE0uHJ8XT5WmjUhNB6o7PV4kuGY4mlycnTtEM9oSRgSwMIY7B8NBN95exU9GlKeL8PDi5YSHzxmVZEjS+YqFBk8wSYDlw//OkxPBD9BZowH4ZaP0xLJB+7CxC7jZj5ZUUcy1NgsifbRHUdZazKNom2BmmZSqBU8N2sGk0KrBwJLF2GNWJZK2UQQ7sOyqGnTiVqUy6CWXK2BhyGD2rOcxdFG5DQnTdxmkw7EfdZydPdFow7z+qBVkHmsJnzrT2etYgSkaW8jOkqlziwKTzW0EZf8AQA5xLYyLjGESnRABRAQGmaqZo7MYq5brKNQ8tJy2CNduj6TQhPi6AMboReTgdIzxabWnjRVLIKi0/MkMnQkg4PIjR8umf+VTda8fFY+ZEBYnZTHNFJiXhYOiw9YbhEkJV4qMjI1MF52pAqfHAdFohleFMaD0JQ8etUj4Ti2mSiceFIfkMsD2WknI30NcNVLj6htRj//OkxPNG3B5gAMsT0eFjryajq4hpnKsk5qE8W2TEIZZbchXbbbgNvk3EomVPKLlrjFbok9F1RQmBGke0qBUMhzAbg2AVA6DnHGe5IA3Bak6hgkhCDVXJYxxnCLeDzDDFIMZ4LeVa4MJWIs52lTqEzkuPXFj1M20dp3NRMOJ0DwONRUKgVUd1QF/i1aQpXVFhGZbCNbJi7K8UZAa01FbgVAJ3Os+l+8v544Eh/kdpmz068Yhm8DAfOn44F6JcPkvnBU9OP7yxYX0xNLKDG2whKXRMKa9pelgOzWjx8WDwvOPHJMIUZodHyY7yMkvGyklVedTGjFz5+FanVeSUQcFZtsOIrUP6j/Dxm2tWGCjNOWFhYP3qWhPDv3YWOWFx5JFZ//OkxOpC7ApgAH4ZTZIZ2ykMUvomC9XD3IVDHZZicQ3tulqtPUT6xxYtdJx9r1ogQI4ARlKwoiE0mJKdLwrqroGMugh3FY00X5THUdGAImrWpqkGOYxkdMj2os67ZoRS1IvXbs7FWw5UayfmXzM6hqrfwlhDBrBHkQLa/NQ2XFU5QwnoAtDRG0JMhhlD2JMdyeWy2CYEyTadOVsYWFCbKqZT0nirLx6dT9Q4Z27cdEmi0UYT1ZW45jScmF8ok8+lVuqtfhLUFmbGZsfelcrhnZYbqPJKpYrpPMxlP37ZaK9iPNSPn6JHClFMulUrGZDjKVUNWnKlc7evIcRRIcnojUrk8xYVr0FUYhFIVHVxEKllcSWIjU1XNlwVEsJAaA0T//OkxPFD3BJdQsPTXUVyVkmJkSpCit0SqGpSVjKSySIVG0REauJVnwflvhUw42MxGzQSQKGRICBisj8XGAoabREmGDpo2QYCKmMkpnJAleYQ9hY4OqhjJ34xUyNfRTLVkBM5ipKYCDmbkpjMAeYYmGCIyJhAsYcplMIWkOcIcKSpLsEszfGEiXRFCTLIRkFUSzAtiBoh0AO6OBc4PT/WOUQkbA3Qe+FlkoQqoAhAAuYDrimeYIR1cBgg68crxVCMMI7nwASBYQZIYZQilKixtiA0IAhJGKVNSL6qefp2AIaFAiFFERQEWUEBTnMtiiu0fDJaDhyypsEggF8wSAoMWAYciLMVlJcYWFajCFIpWk8Z3BBF9AlRXwYp6EUBlJqY//OkxPRi9DogAN5fGKK4H2snQtE1SorpBydBmiEA2wtAb4EAI6NkiU8SAuR8hEg3jcLcGaJioBhNQYwAKNqchSRQCXsK6MQWUuKEnq3MjOco3kJsskybS3E8Mcmbc0wS7BzKYfIuJoC4mSSllszMqpJw5RAGUSU6aos/WI5Umy1SKtew4qrYXaiV3gtajYqRnquVjcbxxMUjMnp64iSb3mXEJ7LpCqSbVegZ6El0wMRMQBQMDhUXAyWYYXFwjJD4xAaFV4KnhiweYcLGMyxi6ecW6mwhoSIGegIWEzLhYtGoEBEoCFoEEzEyMEFpcUeZNMGIKXrXS4BwyET2s7SKEACZhMCX8L9KBLWBzKAAEAkQZNCTjnIYIhklgUCDp00U//OkxHtXNDIgAN5fGDEBApyg4VlzGEHJGgmEiXVMNYeqMNssQq6awDgiJ9QNoK+WmszvwC+b1tjVI6rrRVk0OrHcFFNqa2CzyETYHaY0vZyFBIaVOgDXezwXA0zrMAapwmWr0Uhgx0JKw7snqJeEhJ9w1SkC4jJLmSs5jfCPl9VJtGKaLS5LCJUL1iYU4ootWhncVeTU8VQzpyZydt8BgXEJSQC+HEl1p2kFQ1Q2A5Hi5Rb5XrSrcIyIQ5/Dy9jLTa40cU40uLZRrqrn0K+8RabzqO14t6yTQIMNObw/c4MJYrCkeV2/vjUO1pIkayUCTH2jRSQQ2HjYMJMlAxYeNmHcGODBDwUUGmFJHAJKb8qbBWY80ZxSZQua5SPuTCc4//OkxDFGDDooBNYY2DhUjS27ggKSAxhK5gy40G0MV0pFRViEYUycl7Yenoy16KUuolEIcbd2XViE8pUmqgOtRlUz7KPuNGXZZgq6ORh/n2YEJeDIqyAgSco9lcLrHQyMjMzQ0Q5GZkWhOJrINkEeVKgfBAKaHGtIRONieFoHRFElAEEoCUbRB6Fry1QwuE9wPZOWXXzIetEkLxCMSSclVppiK3dZ7mnq4n5bXFi5dy4+1aaX9qKi6N+OCku9G0uej89srqshXf8MsQM49Fxs7jUeaz9KHpxXMtf8eVN5GaUWXtsC89UxPE12DVbyG/eZysG/rSoLjDHjjFHT/qjBtxkojeICYlRFmwKgjX83JIFTgNHFRwYLCxEcjHn2mkZq//OkxCtDPDocANMNrFgRXAwcAlFoLDgEwDqxCJQBo6JVkIYwRRBVYZhbdSYU06vuGJexJ55h32cv1RyhyJ5n8dkKZpgg7U3ij7hQubzon8gWVR+/DrrzyQq2UBqBJ0QARILDA9QiT2qh5cMQRCgsDmkEkcTsqgiouVnD7CeVlBOJiYjPFcIiNVL1Ypo6sH5QdkIvKUeO+MCrIchUMicVoIWKcWo3YepTsQ44XQIjyb6aBGApLb08YmKSFMKAgxJMpNkj63DxxRNyiKZq7jC4ffkrhGl7stFrTzWdqRSb2ifGFJjtSSJbUYgCR5ZBo5UJr1MdNJG5yZoosYahNWTqAQYkuVS0AEEHEwyESJhhGOAC/zEisrMDlSwwYMbuWaMR//OkxDFDHDIYAtvZLQQuEsIMjBKAmUiwyHr8jSzEBxdNHhkTrrklLNAYkLcZWVFuB0R5FfY/n5BArgB0PKMW5Tv2PUBjbmZlYW1cvz1em0tjmJEIRGbNToxxacrVqNcfBWIiC+fGRdPTWBlYTS8cnpuKi0VS4NJ6rDA9fZY2jNjj7IPY/DFREVjl5acVajXJzouo4TmGyyp2j6KierJ9XqnRyzFpyVqs0W44dH6uYVjjS7q/tJq3h2ebLeWs8wiaru7Rl+tIYXNd+ljpS0esY06hqrrIcdeMkkMuLVs2prUDB6dNOWg1sQpJJmIiGUailA4LAFCjLkChO7I4IWYVRgwVQaf5TtcqfMzFh5iBgwGRBcAn086C0RftAanq0CnS//OkxDc3vCocEtMNFSQYh6UxKQz1YThCXNLbHJ6emitSfMEpYoXiCoOgq9hahMnq25EWpXHUR+WR8Gb6R9SwrWOn15cQY2Yl6SM+vZl3yMOtEiNo5ZFQgcRCOmHAwZNZAxMSPzwiqBLmxpkmOxqaLLSurktlrzbKsjypMsrIMOJkl7/HNMaqiKo8skbxsmWYm3e2ImjKA4+FymROPksieaShuSo3Oi2nFm4XqVtM+cd5ckfAFwBgM2+BJkhIKndscCiQ1iRhBKJKt5iAaXMPshawrpQEusVhS7NBNnI2jqJTAVqBW6MiKR6qUUiOaat7A1NbKoW969htkRQoSlTfK1wZmrdHKdaahcjMI3LqionPFm4IqKLLoAaNloYmqVBY//OkxGs65DoAANPS1PkrAiXe1OE4sKaTNKHBTE6wIUJKS5ManJNZtVl4GrRzlFEqkiIZil1okqQgZkWSIVQySzTVhqvjryJCi8Lcwi3CgmSQ11SVI1hvNi3IhnM8mtfpCxAeYchyBxEtR9aIqr/n8PpzFMFVhUsceikqvUlkZJ8Rq1FlDiFCkRJTW0s3FRqaU7FwscJLPsj0279OlC404z/SqmlMRf2zUkUVmpVS0uUptxGds0tJaiVq7vt1VD8RIWXT6p2EkLnuMACJreRBr2kJSweJkRYmRsGg0ksQoyCZOYRi9IlBMFvqFCiQhaisIDRpaDbiqE9MPIsJoylrSFVqSW5JeGyn0vNCjZIUKcSWC3NIiL60y0Wj2xrSJAeR//OkxJIz9Dn4FMpNPHXZeTKICJOw7NliYEpySRLK7wWj6Iyjkuc7Ck4erfUSzE6kGre5FykDXUacUXNV7qeBUibByzizsI+qraY9MiwIEkEsG0UOanUW6SdZSis0ZdbREQW6MiXWvNrEWgcRAJhsCQMj8PSUfllDAFHQ3XiCTBuaI7iKQwZOVJwNToOjc6OmicIRXJqQnNFURVhO6FyWzYxKsS18svPAKP6pjtxKwSikPxysJ16pAkcJhkw1rmhEgJmxKu5VJI8iIk8jeRVgimQqNWo5EKrOmX4oGVlprK/IkKT1YTxYVYiRTohCpA0QswaIl0JlNvIyy6v/rE04y/ITKR/J1GR0ysaQ6QimCpLVLEypKha8bgiaZIkkSZx///OkxNU6dDnQAMMS3MtSKGMNSn8lblk0NKx0UuIm1kS4ZTd+M2EbMOEY0GRGwYoodSZZAJMKpYWMMcEokA0RjEgk4cVEJIsgDkgoCkonWkygCQmidjEKY6V05qlPHanzxIMUJKCbikgZgGUKcMAPQcorxVmQSYgpdT8Q9KIUhq6fzVpGerpjShch8lCXwyzVMovqYV7gpJQ8jwO4tEYQRqKhuWV14rfVamQzBBJolDiNRUI4ijkPZMFwHQLCYI5QLRimXxLs+rTbioxHITieak4qlw3HUQh6K5gblkySsN3dahitvNNNuIz06bieXHKEdmhaJpKIJfLBaOUJfEuSwxPbT6tQ3UnSU4VlkSg5E8mIJZOkNYqOWWLxPVz67R5a//OkxP5IJDmAAMvY9NNojIkl04P0A+MUzbkTxyw+pXLUJiN3PrlqstIaxGenxyXlTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//OkxAAAAANIAAAAAExBTUUzLjEwMFVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//OkxAAAAANIAAAAAExBTUUzLjEwMFVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//OkxAAAAANIAAAAAExBTUUzLjEwMFVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//OkxAAAAANIAAAAAExBTUUzLjEwMFVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//OkxAAAAANIAAAAAExBTUUzLjEwMFVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV";
      const VOICE_STUDY = "data:audio/mpeg;base64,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CveBAUlo7bb6UODok5xccxIZSsn6G3u1iQuMqeYxG0nygttHtGz43Hde1WGsmSZhciWpRTb3TosiTUrv3VLH0UND1CWMvOTVgqLjkSUbhyP0baldCSjg/KD5jC7Be8Fp1hKfXhPVzHIuqchB0U4law4TQUbgU6tLEnTRfE5SkdEo90eKeYkghCeXZmxFSukSgEqqMFC4PmVUqIEp2u00TRLoWGy7BKTsm1zKa7TjqFpHmvRxQrmzCwq5KTLbUKJoMQ6GcEEhEy8wgLlSVDMoVYQKt2JdTSqCEUquXZUlGCzZZeFpCJpUhCplvahi9NOezODNI4OiWN4t05rQdFq2TNMzQw1Z//OkxJ02NDYg6sPSPGJaJXGIrjIsgUWr+SsEouds1V93NwibVWlKri1G37BpMTIg0q2iI2YiNclU1to4msexjzpuKIkZOf3IgkxBTUUvqjCYQPOFBqgWM+Ng2A6pDkfB5OHzE4KwJWAVQArAyJhojMipCaBFQYE5zD6AmbLLLTRMIyhNgIpEzLZQulNsM/XJoiGoFwiiecbQqGcCyNQqNPTTQnhU3RCIjXQoUAao+ZBIlRaQoESy5gU411UnrHV0KSJsUpImgsu4iRIyWWOFVsoiJGZkmYDXgTEQyYOEYwBTZmQqIUSI0QsIzCMyhs88UsHSh0VPcRPZRKohEfSXOH2DRk8KhUm4ibUPzYRSaxE9KB1RZcEVBNhDRCxNJc4f//OkxNM5vDoQAMMSSJkrxTGCZKso2w2S55RVWmkuhc0rTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVaAs0lEIRgKhwMwOj0UQajSPg7Ek4LRy4ZFY/JpWfMUysxKqgnFVQJRdUCUVj8skovojJs9OViMxTPraLky9SZF1QfM0dafPUyssnTbxysPjlYqMUyj+qofFIiD6MlWaVUNCkaIDSGsREJwjbQpPQwNCkHiAeJa2k3IiIuSCYhUfHEI0RjpMrSpEIhskEwpON5EhERGOCYhSTLDQ2OBoQkAuGREgJlXCoqgezIhOGyUiRkpEcbhOD0K0L62B5lg2BqHQmE81e73VxVQ3HprA+ekpCVnqZuJ45gxuka1M3EuiJw8lw/QD//OkxOY+fDnYNmJZsOOUyYupD81Om1J0wfFU4QSaVjtQTEFNRTMuMTAwqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq";
      let lastVoiceAt = 0;

      function playVoice(which) {
        const src = which === "break" ? VOICE_BREAK : VOICE_STUDY;
        if (!src || src.indexOf("__VOICE") !== -1) return;
        if (Date.now() - lastVoiceAt < 6000) return;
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
      function renderGapLog() {
        const box = document.getElementById("gapList");
        if (!box) return;
        const log = storage.get("study_gap_log", []) || [];
        box.innerHTML = "";
        if (!log.length) {
          box.textContent = "مفيش أسئلة متسجلة.";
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
        const exp = document.getElementById("gapExportBtn");
        if (exp) exp.addEventListener("click", () => {
          const log = storage.get("study_gap_log", []) || [];
          const lines = log.map((g) => `${new Date(g.ts).toISOString()} | ${g.stream} | ${g.q}`);
          const blob = new Blob(["أسئلة المساعد غير المغطاة\n" + lines.join("\n")], { type: "text/plain;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "assistant-gaps-" + todayKey() + ".txt";
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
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
  
