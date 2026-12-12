/*
 * Optional Vim motions for hosted documents. Let the browser own Tab, text
 * editing, modified shortcuts, selection, and native document scrolling.
 *
 * Pure DOM, no framework. Server-rendered HTML stays usable with JS off
 * (links still navigate); this script only adds keyboard ergonomics on top.
 */

(() => {
  "use strict";

  const body = document.body;
  const content = document.getElementById("content");
  const sidebar = document.querySelector("body > details.mdv-sidebar");
  const notifyEl = document.getElementById("status-notify");
  const searchEl = document.getElementById("search");
  const searchInput = document.getElementById("search-input");
  const searchStatus = document.getElementById("search-status");

  // The sidebar is a WAI-ARIA tree: file rows are <li role="treeitem"> with
  // data-path; directory rows are also treeitems but without data-path so we
  // skip them when iterating selectable entries. The cursor / search state
  // lives on the <li> so CSS `parent[data-cursor] > .mdv-sidebar__entry`
  // selectors apply correctly. The <ul role="tree"> is the focusable element
  // and holds aria-activedescendant per the ARIA tree pattern.
  const sidebarTree = sidebar?.querySelector(".mdv-sidebar__tree");
  const sidebarEntries = Array.from(
    sidebarTree?.querySelectorAll(".mdv-sidebar__node--file") ?? [],
  );

  // ============================== state ==============================

  /** "sidebar" | "content" — mirrors src/input/focus.ts */
  let focus = "content";
  let cursorIndex = sidebarEntries.findIndex((li) => li.getAttribute("aria-current") === "page");
  if (cursorIndex < 0) cursorIndex = 0;

  /** g pending-prefix state for `gg` motion */
  let gPending = false;
  /** y pending-prefix state for `yy` motion */
  let yPending = false;

  /**
   * Active search target. Set when `/` opens the overlay, based on which
   * pane has focus. Determines which highlighter runs and which result set
   * `n`/`N` cycle through.
   */
  let searchTarget = "content"; // "content" | "sidebar"

  /** content-search state: <mark> elements wrapping matched text. */
  let searchHits = [];
  let activeHit = -1;
  /** sidebar-search state: indices into `sidebarEntries` of matching rows. */
  let sidebarMatches = [];
  let activeSidebarMatch = -1;
  let lastQuery = "";

  let notifyTimer = null;

  // ============================== utilities ==============================

  function setFocus(next) {
    const target = next === "sidebar" && sidebar?.open ? sidebarTree : content;
    target?.focus({ preventScroll: true });
  }

  function notify(msg, ms = 1500) {
    notifyEl.textContent = msg;
    if (notifyTimer) clearTimeout(notifyTimer);
    notifyTimer = setTimeout(() => {
      notifyEl.textContent = "";
    }, ms);
  }

  function paintCursor() {
    sidebarEntries.forEach((li, i) =>
      li.toggleAttribute("data-cursor", focus === "sidebar" && i === cursorIndex),
    );
    const active = sidebarEntries[cursorIndex];
    if (active) {
      // aria-activedescendant points the screen reader at the visual cursor
      // even though we don't move real focus per row. The sidebar container
      // owns the focus; AT announces the descendant by id.
      sidebarTree?.setAttribute("aria-activedescendant", active.id);
      if (focus === "sidebar") active.scrollIntoView({ block: "nearest" });
    }
  }

  // The document owns scrolling. Do not trap wheel, page keys or native Find
  // inside a second viewport just to support the optional Vim motions.
  function scrollBy(amount) {
    window.scrollBy(0, amount);
  }

  // Approximate "one line" — use line-height of prose as the unit so j/k feel
  // proportional to the rendered text rather than hard-coded pixels.
  function lineHeight() {
    const cs = getComputedStyle(content);
    const lh = parseFloat(cs.lineHeight);
    return Number.isFinite(lh) && lh > 0 ? lh : 24;
  }

  function moveContent(delta) {
    scrollBy(delta * lineHeight());
  }

  // ============================== sidebar nav ==============================

  function moveSidebar(delta) {
    if (sidebarEntries.length === 0) return;
    cursorIndex = (cursorIndex + delta + sidebarEntries.length) % sidebarEntries.length;
    paintCursor();
  }

  function openSidebarSelection() {
    const entry = sidebarEntries[cursorIndex];
    if (!entry) return;
    const link = entry.querySelector("a.mdv-sidebar__entry");
    if (link) window.location.assign(link.href);
  }

  // ============================== sidebar toggle ==============================

  function toggleSidebar() {
    sidebar.open = !sidebar.open;
    setFocus(sidebar.open ? "sidebar" : "content");
  }

  // ============================== yank ==============================

  async function yank(text) {
    try {
      await navigator.clipboard.writeText(text);
      notify("Yanked");
    } catch {
      notify("Yank failed (clipboard unavailable)", 2500);
    }
  }

  function yankVisibleLine() {
    // Approximation: find the element nearest the top of the viewport and
    // yank its trimmed textContent. Cheaper and closer to TUI semantics than
    // building an actual line-buffer model in the DOM.
    const viewportTop = 8;
    let nearest = null;
    let bestDelta = Infinity;
    for (const el of content.querySelectorAll("p, li, h1, h2, h3, h4, h5, h6, pre, blockquote")) {
      const top = el.getBoundingClientRect().top;
      const delta = Math.abs(top - viewportTop);
      if (delta < bestDelta) {
        bestDelta = delta;
        nearest = el;
      }
    }
    if (nearest) yank(nearest.textContent.trim());
    else notify("Nothing to yank");
  }

  // ============================== search ==============================

  /** Clear all search state for whichever target is currently active. */
  function clearSearch() {
    clearContentHits();
    clearSidebarHits();
    searchStatus.textContent = "";
  }

  function clearContentHits() {
    for (const hit of searchHits) {
      const parent = hit.parentNode;
      if (!parent) continue;
      parent.replaceChild(document.createTextNode(hit.textContent), hit);
      parent.normalize();
    }
    searchHits = [];
    activeHit = -1;
  }

  function clearSidebarHits() {
    for (const a of sidebarEntries) a.removeAttribute("data-match");
    sidebarMatches = [];
    activeSidebarMatch = -1;
  }

  /** Run the search for whichever target is currently active. */
  function performSearch(query) {
    if (searchTarget === "sidebar") return highlightSidebar(query);
    return highlightContent(query);
  }

  function highlightSidebar(query) {
    clearSidebarHits();
    if (!query) {
      searchStatus.textContent = "";
      return;
    }
    const lower = query.toLowerCase();
    for (let i = 0; i < sidebarEntries.length; i++) {
      const path = sidebarEntries[i].dataset.path || sidebarEntries[i].textContent || "";
      if (path.toLowerCase().includes(lower)) {
        sidebarEntries[i].setAttribute("data-match", "");
        sidebarMatches.push(i);
      }
    }
    if (sidebarMatches.length === 0) {
      searchStatus.textContent = "no matches";
      return;
    }
    activeSidebarMatch = 0;
    cursorIndex = sidebarMatches[0];
    paintCursor();
    searchStatus.textContent = `${activeSidebarMatch + 1}/${sidebarMatches.length}`;
  }

  function highlightContent(query) {
    clearContentHits();
    if (!query) return;
    const lower = query.toLowerCase();

    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        if (node.parentElement?.closest("pre")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    const targets = [];
    let n;
    while ((n = walker.nextNode())) targets.push(n);

    for (const node of targets) {
      const text = node.nodeValue;
      const lowerText = text.toLowerCase();
      let from = 0;
      let idx;
      const fragments = [];
      while ((idx = lowerText.indexOf(lower, from)) !== -1) {
        if (idx > from) fragments.push(document.createTextNode(text.slice(from, idx)));
        const mark = document.createElement("mark");
        mark.className = "mdv-hit";
        mark.textContent = text.slice(idx, idx + query.length);
        fragments.push(mark);
        searchHits.push(mark);
        from = idx + query.length;
      }
      if (fragments.length) {
        if (from < text.length) fragments.push(document.createTextNode(text.slice(from)));
        const parent = node.parentNode;
        for (const f of fragments) parent.insertBefore(f, node);
        parent.removeChild(node);
      }
    }

    if (searchHits.length === 0) {
      searchStatus.textContent = "no matches";
      return;
    }
    activeHit = 0;
    focusActiveHit();
  }

  function focusActiveHit() {
    searchHits.forEach((h, i) => h.classList.toggle("mdv-hit--active", i === activeHit));
    const hit = searchHits[activeHit];
    if (hit) hit.scrollIntoView({ block: "center" });
    searchStatus.textContent = `${activeHit + 1}/${searchHits.length}`;
  }

  /** Cycle to the next match in whichever target search is active for. */
  function nextHit() {
    if (searchTarget === "sidebar") return cycleSidebar(1);
    if (!searchHits.length) return;
    activeHit = (activeHit + 1) % searchHits.length;
    focusActiveHit();
  }
  function prevHit() {
    if (searchTarget === "sidebar") return cycleSidebar(-1);
    if (!searchHits.length) return;
    activeHit = (activeHit - 1 + searchHits.length) % searchHits.length;
    focusActiveHit();
  }

  function cycleSidebar(delta) {
    if (!sidebarMatches.length) return;
    activeSidebarMatch =
      (activeSidebarMatch + delta + sidebarMatches.length) % sidebarMatches.length;
    cursorIndex = sidebarMatches[activeSidebarMatch];
    paintCursor();
    searchStatus.textContent = `${activeSidebarMatch + 1}/${sidebarMatches.length}`;
  }

  function openSearch() {
    // Pick target at open time based on which pane has focus. Sticky for the
    // duration of this search session (n/N cycle within target).
    searchTarget = focus === "sidebar" ? "sidebar" : "content";
    searchEl.hidden = false;
    searchInput.value = lastQuery;
    searchInput.focus();
    searchInput.select();
    // Run an initial highlight so opening with a remembered query shows
    // matches without the user re-typing.
    if (lastQuery) performSearch(lastQuery);
  }
  function closeSearch(commit) {
    if (commit) lastQuery = searchInput.value;
    searchEl.hidden = true;
    // Return focus to the pane that owned the search.
    setFocus(searchTarget);
  }

  searchInput.addEventListener("input", () => performSearch(searchInput.value));
  searchInput.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      closeSearch(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      clearSearch();
      closeSearch(false);
    }
  });

  // ============================== global keys ==============================

  function handleNormal(k) {
    const gg = gPending && k === "g";
    const yy = yPending && k === "y";
    gPending = !gg && k === "g";
    yPending = !yy && k === "y" && focus === "content";
    if (gPending || yPending) return true;
    if (yy) {
      yankVisibleLine();
      return true;
    }

    if (sidebar && k === "\\") {
      toggleSidebar();
      return true;
    }

    if (k === "Escape") {
      if (focus !== "sidebar" && !searchHits.length && !sidebarMatches.length) return false;
      clearSearch();
      if (focus === "sidebar") setFocus("content");
      return true;
    }

    if (k === "/") {
      openSearch();
      return true;
    }

    if ((k === "n" || k === "N") && (searchHits.length || sidebarMatches.length)) {
      if (k === "n") nextHit();
      else prevHit();
      return true;
    }

    // Only the file tree needs custom arrow and Home/End handling.
    if (focus === "sidebar") {
      if (k === "j" || k === "ArrowDown") return (moveSidebar(1), true);
      if (k === "k" || k === "ArrowUp") return (moveSidebar(-1), true);
      if (gg || k === "Home") {
        cursorIndex = 0;
        paintCursor();
        return true;
      }
      if (k === "End" || k === "G") {
        cursorIndex = sidebarEntries.length - 1;
        paintCursor();
        return true;
      }
      if (k === "Enter") return (openSidebarSelection(), true);
      return false;
    }

    if (gg) window.scrollTo(0, 0);
    else if (k === "G") window.scrollTo(0, document.documentElement.scrollHeight);
    else if (k === "j" || k === "k") moveContent(k === "j" ? 1 : -1);
    else if (k === "d" || k === "u") scrollBy(((k === "d" ? 1 : -1) * window.innerHeight) / 2);
    else if (k === "f" || k === "b") scrollBy((k === "f" ? 1 : -1) * window.innerHeight);
    else return false;
    return true;
  }

  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (
      e.target.isContentEditable ||
      e.target.closest("input, textarea, select, button, summary, audio, video")
    )
      return;

    if (handleNormal(e.key)) e.preventDefault();
  });

  // Without JS these are ordinary links. With JS, tab through the tree as
  // one stop and navigate inside it with arrow keys or j/k.
  for (const entry of sidebarEntries) entry.querySelector("a").tabIndex = -1;

  document.addEventListener("focusin", (event) => {
    if (event.target === searchInput) return;
    if (!searchEl.hidden) searchEl.hidden = true;
    const next = sidebarTree?.contains(event.target) ? "sidebar" : "content";
    if (focus !== next) {
      focus = next;
      paintCursor();
    }
  });

  // ============================== live reload ==============================

  // State preservation across live reloads. Only saved when our own
  // WebSocket triggers reload — ordinary browser refresh and navigation
  // get the default top-of-page behavior. Path-scoped so reloading file A
  // doesn't restore A's scroll position when the user navigates to file B.
  const RELOAD_STATE_KEY = "mdv:reload-state:" + location.pathname;

  function captureReloadState() {
    try {
      sessionStorage.setItem(
        RELOAD_STATE_KEY,
        JSON.stringify({
          scroll: window.scrollY,
          sidebarOpen: sidebar?.open,
          cursor: cursorIndex,
          focus,
        }),
      );
    } catch {
      // Storage might be disabled or full — fall back to a plain reload.
    }
  }

  function restoreReloadState() {
    let state;
    try {
      const raw = sessionStorage.getItem(RELOAD_STATE_KEY);
      if (!raw) return;
      sessionStorage.removeItem(RELOAD_STATE_KEY);
      state = JSON.parse(raw);
    } catch {
      return;
    }
    if (!state) return;
    if (sidebar && typeof state.sidebarOpen === "boolean") sidebar.open = state.sidebarOpen;
    if (typeof state.scroll === "number") {
      restoreScrollPosition(state.scroll);
    }
    if (
      typeof state.cursor === "number" &&
      state.cursor >= 0 &&
      state.cursor < sidebarEntries.length
    ) {
      cursorIndex = state.cursor;
    }
    if (state.focus === "sidebar" || state.focus === "content") {
      setFocus(state.focus);
    }
  }

  /**
   * Restore scroll position robustly across two layout phases:
   *   - double-rAF lands the scroll once initial text layout commits
   *   - re-assigning after every <img> in the prose finishes loading
   *     handles image-heavy pages whose final scrollHeight grows past
   *     what the first attempt could see
   */
  function restoreScrollPosition(target) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.scrollTo(0, target);
      });
    });
    const pending = Array.from(content.querySelectorAll("img")).filter((img) => !img.complete);
    if (pending.length === 0) return;
    Promise.all(
      pending.map(
        (img) =>
          new Promise((resolve) => {
            img.addEventListener("load", resolve, { once: true });
            img.addEventListener("error", resolve, { once: true });
          }),
      ),
    ).then(() => {
      window.scrollTo(0, target);
    });
  }

  // Connect to /_ws when the server is running with --watch. The server
  // broadcasts {"type":"reload"} on every debounced fs change; we capture
  // a small slice of UI state, then location.reload(). The boot phase
  // restores state when sessionStorage shows we just came from a live
  // reload. Reconnects with capped exponential backoff so dev-server
  // restarts heal themselves silently.
  // Cap reconnect attempts so a server that's permanently rejecting the
  // upgrade (or a stale tab against a long-gone dev server) doesn't loop
  // forever. With max delay 30s and 20 attempts the page will keep trying
  // for ~10 minutes total, then give up with a notice. `attempts` resets
  // on each successful open, so a transient drop doesn't burn the budget.
  const MAX_RECONNECT_ATTEMPTS = 20;

  function startLiveReload() {
    let attempts = 0;
    const connect = () => {
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${location.host}/_ws`);
      ws.addEventListener("open", () => {
        attempts = 0;
      });
      ws.addEventListener("message", (e) => {
        try {
          const data = JSON.parse(e.data);
          if (data.type === "reload") {
            captureReloadState();
            location.reload();
          }
        } catch {
          // Ignore malformed messages — the server only sends one shape.
        }
      });
      ws.addEventListener("close", () => {
        attempts += 1;
        if (attempts > MAX_RECONNECT_ATTEMPTS) {
          notify("Live reload disconnected — refresh manually", 5000);
          return;
        }
        const delay = Math.min(30000, 500 * 2 ** Math.min(attempts, 6));
        setTimeout(connect, delay);
      });
    };
    connect();
  }

  // Match the layout at boot; resizing must not override a manual toggle.
  if (sidebar && !window.matchMedia("(min-width: 52rem)").matches) sidebar.open = false;
  restoreReloadState();
  paintCursor();
  if (body.dataset.watch === "on") startLiveReload();
})();
