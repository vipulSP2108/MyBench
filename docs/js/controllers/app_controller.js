/**
 * Application Controller & Router
 * Coordinates lifecycle initialization, view routing, question bank loading, and cross-component events.
 */

import { state, syncAttemptedSlugs, recordAttempt } from "../models/state.js";
import { Storage } from "../models/storage.js";
import { NavbarComponent } from "../views/components/navbar.js";
import { TimerComponent } from "../views/components/timer.js";
import { DrawerComponent } from "../views/components/drawer.js";
import { EditorComponent } from "../views/components/editor.js";
import { DescriptionComponent } from "../views/components/description.js";
import { TestcaseComponent } from "../views/components/testcase.js";
import { SplitterComponent } from "../views/components/splitter.js";
import { PaletteComponent } from "../views/components/palette.js";
import { ContributeDialog } from "../views/components/contribute_dialog.js";
import { CommunityPage } from "../views/pages/community_page.js";
import { HomePage } from "../views/pages/home_page.js";
import { ProblemsPage } from "../views/pages/problems_page.js";
import { InsightsPage } from "../views/pages/insights_page.js";
import { NotesPage } from "../views/pages/notes_page.js";
import { SettingsPage } from "../views/pages/settings_page.js";
import { FilterController } from "./filter_controller.js";
import { PracticeController } from "./practice_controller.js";
import { ShortcutsController } from "./shortcuts_controller.js";
import { initDialog } from "../views/components/dialog.js";
import { el, showToast } from "../utils.js";

const PAGES = {
  home: { title: "SQL interview practice", render: () => HomePage.render() },
  problems: { title: "Problems", render: () => ProblemsPage.render() },
  practice: { title: "Practice", render: () => { if (state.editor) setTimeout(() => state.editor.refresh(), 50); } },
  insights: { title: "Progress", render: () => InsightsPage.render() },
  notes: { title: "Library", render: () => NotesPage.renderNotesHub() },
  community: { title: "Contribute", render: () => CommunityPage.render() },
  settings: { title: "Settings", render: () => SettingsPage.render() }
};

/** Redraws whatever the learner is looking at after their data changes. */
function refreshCurrentPage() {
  if (state.currentView !== "practice") PAGES[state.currentView]?.render();
}

export const AppController = {
  async init() {
    AppController.bindEvents();
    AppController.restorePreferences();
    EditorComponent.initEditor();
    initDialog();
    ShortcutsController.setupEventListeners();
    PaletteComponent.init();
    ContributeDialog.init();
    CommunityPage.init();
    HomePage.init();
    ProblemsPage.init();
    NotesPage.init();
    SettingsPage.init();
    TimerComponent.setupTimerControls();
    NavbarComponent.updateProgressUI();
    DescriptionComponent.updateNotesCountBadge();

    if (state.settings.autoStartTimer) {
      TimerComponent.startTimer();
    } else {
      TimerComponent.updateTimerUI();
    }

    await AppController.loadQuestions();
    window.addEventListener("hashchange", AppController.handleHashNavigation);
  },

  bindEvents() {
    state.on("switchView", (view) => AppController.switchView(view));
    state.on("navigateToQuestion", (slug) => {
      // loadQuestionDetail owns the address bar, so the previous question's hash is never written back
      AppController.switchView("practice", false);
      AppController.loadQuestionDetail(slug);
    });
    state.on("browseTopic", (topic) => {
      AppController.switchView("problems");
      ProblemsPage.showTopic(topic);
    });
    state.on("navigateQuestion", (delta) => AppController.navigateQuestion(delta));
    state.on("toggleStarCurrentQuestion", () => AppController.toggleStarCurrentQuestion());
    state.on("setDocTab", (tab) => DescriptionComponent.setDocTab(tab));

    state.on("progressUpdated", () => {
      NavbarComponent.updateProgressUI();
      DrawerComponent.updateDrawerStats();
      refreshCurrentPage();
    });

    state.on("notesUpdated", () => {
      DescriptionComponent.updateNotesCountBadge();
      refreshCurrentPage();
    });

    state.on("storageUpdated", () => {
      NavbarComponent.updateProgressUI();
      DescriptionComponent.updateNotesCountBadge();
      DrawerComponent.renderQuestionList();
      refreshCurrentPage();
    });

    state.on("editorRun", () => PracticeController.handleEditorRun());
    state.on("editorPreview", () => PracticeController.handleEditorPreview());
    state.on("syncRailTab", () => SplitterComponent.syncRailActiveTab());
  },

  restorePreferences() {
    syncAttemptedSlugs();

    const savedTheme = localStorage.getItem("sqlmaster_theme") || "light";
    NavbarComponent.applyTheme(savedTheme);

    const savedSort = localStorage.getItem("sqlmaster_sort");
    const sortSelect = el("sort-select");
    if (savedSort && sortSelect) {
      sortSelect.value = savedSort;
      state.selectedSort = savedSort;
    }

    NavbarComponent.applyCodeTheme(state.codeTheme, state.plainMode);
    EditorComponent.applySettingsToEditor();
  },

  switchView(viewName, updateHash = true) {
    if (!PAGES[viewName]) viewName = "home";
    const changed = state.currentView !== viewName;
    state.currentView = viewName;
    document.body.dataset.view = viewName;
    Object.keys(PAGES).forEach(name => el(`view-${name}`)?.classList.toggle("active", name === viewName));

    const navName = viewName === "practice" ? "problems" : viewName;
    document.querySelectorAll(".nav-link[data-nav], .tabbar [data-nav], .icon-btn[data-nav]").forEach(btn => {
      const active = btn.dataset.nav === navName;
      btn.classList.toggle("active", active);
      if (active) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });

    ContributeDialog.hideSolved();
    ContributeDialog.close();
    DrawerComponent.closeDrawer();
    try {
      localStorage.setItem("sqlmaster_current_view", viewName);
    } catch (e) {}

    if (updateHash) {
      const hash = viewName === "practice" ? (state.currentQuestion?.slug || "practice") : viewName;
      const atRoot = viewName === "home" && !window.location.hash;
      if (!atRoot && window.location.hash !== `#${hash}`) window.location.hash = hash;
    }

    const title = viewName === "practice" && state.currentQuestion ? state.currentQuestion.title : PAGES[viewName].title;
    document.title = `${title} · MyBench`;
    PAGES[viewName].render();
    if (changed && viewName !== "practice") el(`view-${viewName}`)?.scrollTo(0, 0);
  },

  async loadQuestions() {
    let data = null;
    const candidateUrls = ["data/questions.json", "/data/questions.json", "/api/questions", "api/questions"];
    for (const url of candidateUrls) {
      try {
        const res = await fetch(url);
        if (res.ok) {
          data = await res.json();
          try {
            localStorage.setItem("sqlmaster_cached_questions", JSON.stringify(data));
          } catch (e) {}
          break;
        }
      } catch (e) {}
    }

    if (!data || !Array.isArray(data) || data.length === 0) {
      const cached = localStorage.getItem("sqlmaster_cached_questions");
      if (cached) {
        try {
          data = JSON.parse(cached);
          showToast(`Offline: loaded ${data.length} questions from this browser`);
        } catch (e) {}
      }
    }

    if (!data || !Array.isArray(data) || data.length === 0) {
      console.error("Failed to load questions from network or cache");
      document.querySelector(".views-wrapper")?.insertAdjacentHTML("afterbegin",
        `<div class="load-error" role="alert">The question bank could not be loaded. Check your connection.
          <button type="button" class="btn-sm btn-secondary" onclick="location.reload()">Retry</button></div>`);
      return;
    }

    state.questions = data;

    const countBadge = el("question-count-badge");
    if (countBadge) countBadge.textContent = data.length;

    FilterController.loadSavedAdvRules();
    FilterController.applyAdvRulesMinimizedState(state.advRulesMinimized);
    document.querySelectorAll(".adv-match-btn").forEach(b => b.classList.toggle("active", b.dataset.match === state.advMatchMode));
    FilterController.renderAdvFilterRules();
    FilterController.filterAndSortQuestions();

    AppController.handleHashNavigation();

    if ("requestIdleCallback" in window) {
      requestIdleCallback(() => {
        if (!localStorage.getItem("sqlmaster_cached_all_questions")) {
          Storage.precacheAllQuestionsForOffline(false);
        }
      });
    }
  },

  handleHashNavigation() {
    const hash = (window.location.hash || "").replace(/^#/, "").trim();
    if (!hash || (hash !== "practice" && PAGES[hash])) {
      AppController.switchView(hash || "home", false);
      return;
    }
    if (hash === "main") return; // skip link

    const slug = hash === "practice" ? localStorage.getItem("sqlmaster_current_slug") : hash;
    const target = state.questions.find(q => q.slug === slug) ||
      (hash === "practice" ? state.currentQuestion || state.questions[0] : null);
    if (!target) {
      AppController.switchView("home", false);
      return;
    }
    AppController.switchView("practice", false);
    // Coming back to the open question keeps its results and scroll position
    if (state.currentQuestion?.slug !== target.slug) AppController.loadQuestionDetail(target.slug, hash === "practice");
  },

  async loadQuestionDetail(slug, updateHash = true) {
    try {
      let q = null;

      if (state.allQuestionsDetail && state.allQuestionsDetail[slug]) {
        q = JSON.parse(JSON.stringify(state.allQuestionsDetail[slug]));
      }

      if (!q) {
        const allCached = localStorage.getItem("sqlmaster_cached_all_questions");
        if (allCached) {
          try {
            const allObj = JSON.parse(allCached);
            if (allObj[slug]) {
              state.allQuestionsDetail = allObj;
              q = JSON.parse(JSON.stringify(allObj[slug]));
            }
          } catch (e) {}
        }
      }

      if (!q) {
        for (const url of ["data/questions-all.json", "/data/questions-all.json"]) {
          try {
            const res = await fetch(url);
            if (res.ok) {
              const allObj = await res.json();
              state.allQuestionsDetail = allObj;
              try {
                localStorage.setItem("sqlmaster_cached_all_questions", JSON.stringify(allObj));
              } catch (e) {}
              if (allObj[slug]) {
                q = JSON.parse(JSON.stringify(allObj[slug]));
                break;
              }
            }
          } catch (e) {}
        }
      }

      if (!q) {
        for (const url of [`/api/questions/${slug}`, `api/questions/${slug}`]) {
          try {
            const res = await fetch(url);
            if (res.ok) {
              q = await res.json();
              try {
                localStorage.setItem(`sqlmaster_cached_q_${slug}`, JSON.stringify(q));
              } catch (e) {}
              break;
            }
          } catch (err) {
            console.warn(`Fetch for question ${slug} failed:`, err);
          }
        }
      }

      if (!q) {
        const cached = localStorage.getItem(`sqlmaster_cached_q_${slug}`);
        if (cached) {
          try {
            q = JSON.parse(cached);
          } catch (e) {}
        }
      }

      if (!q) {
        showToast(`Could not load details for '${slug}'`);
        return;
      }

      q.original_test_cases = JSON.parse(JSON.stringify(q.test_cases || []));
      state.currentQuestion = q;
      state.editingTestCaseIndex = null;

      try {
        localStorage.setItem("sqlmaster_current_slug", slug);
        localStorage.setItem("sqlmaster_current_view", "practice");
      } catch (e) {}

      if (updateHash && state.currentView === "practice") {
        if (window.location.hash !== `#${slug}`) {
          window.location.hash = slug;
        }
      }

      recordAttempt(slug, "open");

      ContributeDialog.hideSolved();
      ContributeDialog.syncSourceLink(q.slug);
      DescriptionComponent.renderQuestionDetail(q);
      DrawerComponent.renderQuestionList();

      const savedDraft = localStorage.getItem(`sqlmaster_draft_${slug}`);
      if (savedDraft) {
        EditorComponent.setQueryCode(savedDraft);
      } else {
        PracticeController.setStarterTemplate(q);
      }

      DescriptionComponent.loadPersonalNote(q.slug);
      TestcaseComponent.resetConsole();
      PracticeController.setMobilePane("problem");
      document.title = `${q.title} · MyBench`;

      if (state.settings.autoStartTimer) {
        TimerComponent.startTimer();
      } else {
        TimerComponent.updateTimerUI();
      }

      DescriptionComponent.setDocTab("desc");
    } catch (err) {
      console.error("Failed to load question details:", err);
      const titleEl = el("problem-title");
      if (titleEl) titleEl.textContent = "Question details could not be loaded";
      showToast("Failed to load question details");
    }
  },

  navigateQuestion(delta) {
    if (!state.currentQuestion) return;

    const list = state.filteredQuestions.length > 0 ? state.filteredQuestions : state.questions;
    if (list.length === 0) return;

    const currentIdx = list.findIndex(q => q.slug === state.currentQuestion.slug);
    let nextIdx;

    if (currentIdx === -1) {
      nextIdx = delta > 0 ? 0 : list.length - 1;
    } else {
      nextIdx = (currentIdx + delta + list.length) % list.length;
    }

    AppController.loadQuestionDetail(list[nextIdx].slug);
  },

  toggleStarCurrentQuestion() {
    if (!state.currentQuestion) return;
    const slug = state.currentQuestion.slug;
    const isStarred = state.starredSlugs.has(slug);

    if (isStarred) {
      state.starredSlugs.delete(slug);
      showToast("Removed from saved");
    } else {
      state.starredSlugs.add(slug);
      showToast("Saved to your library");
    }

    localStorage.setItem("sqlmaster_starred", JSON.stringify(Array.from(state.starredSlugs)));
    DescriptionComponent.renderQuestionDetail(state.currentQuestion);
    DrawerComponent.renderQuestionList();

  }
};
