(function() {
  if (!window.location.hostname.includes('youtube.com')) return;

  // ---------- Auto-hide engine (module-level, singleton-safe) ----------
  // Timers live as properties on the *current* sidebar element and are looked
  // up fresh via getElementById on every tick, so a stale closure from a
  // previous YouTube SPA navigation can never mutate the wrong element and
  // we never re-attach a duplicate document-level listener.
  const AUTO_HIDE_DOCK_MS = 5000;    // minimized rail → thin edge sliver
  const AUTO_HIDE_FULL_MS = 4000;    // sliver → completely invisible
  const AUTO_HIDE_EDGE_PX = 60;
  let autoHideGlobalListenerBound = false;

  // NOTE: This never auto-collapses an *expanded* sidebar — only the person
  // clicking the minimize button starts the auto-hide chain. Once minimized,
  // it will keep shrinking on its own (rail → sliver → fully invisible)
  // unless the person interacts with it or hovers the screen edge.
  function resetAutoHideTimers() {
    const sb = document.getElementById('study-buddy-sidebar');
    if (!sb) return;
    clearTimeout(sb._sbHideDockTimer);
    clearTimeout(sb._sbFullHideTimer);
    sb.classList.remove('idle-hidden', 'fully-hidden');
    if (!sb.classList.contains('minimized')) return;
    sb._sbHideDockTimer = setTimeout(() => {
      const cur = document.getElementById('study-buddy-sidebar');
      if (!cur || !cur.classList.contains('minimized')) return;
      cur.classList.add('idle-hidden');
      cur._sbFullHideTimer = setTimeout(() => {
        const cur2 = document.getElementById('study-buddy-sidebar');
        if (cur2) cur2.classList.add('fully-hidden');
      }, AUTO_HIDE_FULL_MS);
    }, AUTO_HIDE_DOCK_MS);
  }

  function bindAutoHideGlobalListener() {
    if (autoHideGlobalListenerBound) return;
    autoHideGlobalListenerBound = true;
    document.addEventListener('mousemove', (e) => {
      if (window.innerWidth - e.clientX <= AUTO_HIDE_EDGE_PX) {
        const sb = document.getElementById('study-buddy-sidebar');
        // Only treat edge-proximity as a "reveal" signal once the sidebar is
        // already minimized/hidden. Otherwise, moving the mouse anywhere near
        // the right edge (which the expanded panel itself occupies) would
        // keep resetting the timer and the panel would never auto-collapse.
        if (sb && sb.classList.contains('minimized')) {
          resetAutoHideTimers();
        }
      }
    }, { passive: true });
  }

  function enableAutoHide(sidebar) {
    sidebar.addEventListener('mousemove', resetAutoHideTimers);
    sidebar.addEventListener('mousedown', resetAutoHideTimers);
    sidebar.addEventListener('keydown', resetAutoHideTimers);
    sidebar.addEventListener('input', resetAutoHideTimers);
    bindAutoHideGlobalListener();
    resetAutoHideTimers();
  }

  function destroySidebar() {
    const old = document.getElementById('study-buddy-sidebar');
    if (old) {
      clearTimeout(old._sbHideDockTimer);
      clearTimeout(old._sbFullHideTimer);
      old.remove();
    }
  }

  // ---------- Navigation / bootstrap ----------
  document.addEventListener('yt-navigate-finish', () => {
    destroySidebar();
    initSidebar();
  });

  function getVideoId() {
    return new URLSearchParams(window.location.search).get('v');
  }

  let video = document.querySelector('video');
  if (!video && window.location.pathname.startsWith('/watch')) {
    const observer = new MutationObserver(() => {
      video = document.querySelector('video');
      if (video) {
        observer.disconnect();
        initSidebar();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  } else {
    initSidebar();
  }

  function initSidebar() {
    const videoId = getVideoId();
    const isWatchPage = window.location.pathname.startsWith('/watch') && videoId;
    if (document.getElementById('study-buddy-sidebar')) return;

    const getVideoTitleFromPage = () => {
      const title = document.title || '';
      const clean = title.replace(/\s*-\s*YouTube\s*$/, '').trim();
      return clean || 'Untitled Video';
    };
    const videoTitle = isWatchPage ? getVideoTitleFromPage() : document.title.replace(' - YouTube', '').trim();
    const iconUrl = browser.runtime.getURL('icons/icon96.png');

    // ---------- Sidebar HTML ----------
    const sidebarHTML = isWatchPage ? `
      <div id="study-buddy-sidebar" class="expanded">
        <div class="sidebar-header" id="sb-header-drag-handle">
          <div class="header-left">
            <img src="${iconUrl}" class="header-icon">
            <span>Study Notes</span>
          </div>
          <div class="header-right">
            <button id="sb-library" class="secondary" title="My Notes Library">📖</button>
            <button id="sb-minimize" class="secondary" title="Collapse">◀</button>
            <button id="sb-close" class="danger">✕</button>
          </div>
        </div>
        <div class="sidebar-body">
          <div class="note-input-area">
            <textarea id="sb-note-input" placeholder="Write a note..."></textarea>
            <div class="input-actions">
              <button id="sb-save-note">Save note</button>
              <button id="sb-bookmark" class="secondary">🔖 Bookmark</button>
            </div>
            <div id="sb-ai-status" class="ai-status"></div>
          </div>
          <div id="sb-notes-list"></div>
        </div>
        <!-- dock expand button (only visible when minimized) -->
        <div id="sb-expand-dock" class="dock-expand" title="Expand sidebar">
          <span>▶</span>
        </div>
      </div>
    ` : `
      <div id="study-buddy-sidebar" class="mini-sidebar">
        <div class="sidebar-header">
          <div class="header-left">
            <img src="${iconUrl}" class="header-icon">
            <span>Study Buddy</span>
          </div>
          <div class="header-right">
            <button id="sb-library" class="secondary" title="My Notes Library">📖</button>
            <button id="sb-close" class="danger">✕</button>
          </div>
        </div>
        <div class="sidebar-body" style="text-align:center; padding:20px;">
          <p style="color:var(--ctp-subtext);">Open a video to take timestamped notes.</p>
          <button id="sb-library-inline" class="secondary" style="margin-top:12px;">📖 Open Notes Library</button>
        </div>
        <!-- dock expand button (only visible when minimized) -->
        <div id="sb-expand-dock" class="dock-expand" title="Expand sidebar">
          <span>▶</span>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML('beforeend', sidebarHTML);
    const sidebar = document.getElementById('study-buddy-sidebar');

    enableAutoHide(sidebar);

    // ---------- Feature setup ----------
    if (isWatchPage) {
      setupWatchPageFeatures(sidebar, videoId, videoTitle, getVideoTitleFromPage);
      setupDragging(sidebar);
    } else {
      document.getElementById('sb-library').addEventListener('click', () => {
        browser.runtime.sendMessage({ action: 'openLibrary' });
      });
      const inlineBtn = document.getElementById('sb-library-inline');
      if (inlineBtn) {
        inlineBtn.addEventListener('click', () => {
          browser.runtime.sendMessage({ action: 'openLibrary' });
        });
      }
      document.getElementById('sb-close').addEventListener('click', () => {
        sidebar.style.display = 'none';
      });
    }

    // ---------- Expand / collapse ----------
    // sb-minimize only exists on the watch-page template — guard against the
    // mini-sidebar variant where it's absent.
    const minimizeBtn = document.getElementById('sb-minimize');
    if (minimizeBtn) {
      minimizeBtn.addEventListener('click', () => {
        sidebar.classList.add('minimized');
        resetAutoHideTimers();
      });
    }
    const dockExpand = document.getElementById('sb-expand-dock');
    if (dockExpand) {
      dockExpand.addEventListener('click', () => {
        sidebar.classList.remove('minimized', 'idle-hidden', 'fully-hidden');
        resetAutoHideTimers();
      });
    }

    // Close button (only on watch pages)
    if (isWatchPage) {
      document.getElementById('sb-close').addEventListener('click', () => {
        sidebar.style.display = 'none';
      });
    }

    // Toggle from extension popup
    browser.runtime.onMessage.addListener(msg => {
      if (msg.action === 'toggle-sidebar') {
        if (sidebar.style.display === 'none') {
          sidebar.style.display = '';
          sidebar.classList.remove('minimized', 'idle-hidden', 'fully-hidden');
          resetAutoHideTimers();
        } else {
          sidebar.style.display = 'none';
        }
      }
    });
  }

  // ---------- Watch page features ----------
  function setupWatchPageFeatures(sidebar, videoId, initialTitle, getTitleFn) {
    let notes = [];
    browser.storage.local.get(videoId).then(data => {
      notes = data[videoId]?.notes || [];
      renderNotes();
    });

    function saveNotesToStorage() {
      browser.storage.local.set({
        [videoId]: { notes, videoTitle: getTitleFn(), lastEdited: Date.now() }
      });
    }

    function renderNotes() {
      const container = document.getElementById('sb-notes-list');
      if (!container) return;
      container.innerHTML = notes.map(note => `
        <div class="note-item" data-id="${note.id}">
          <div class="note-meta">
            <span class="note-time" data-time="${note.timestamp}">${formatTime(note.timestamp)}</span>
            <span class="note-type">${note.type === 'bookmark' ? '🔖' : '📝'}</span>
          </div>
          <div class="note-text">${escapeHtml(note.text || '')}</div>
          ${note.type === 'note' ? `
          <div class="ai-actions">
            <button class="secondary ai-simplify" data-id="${note.id}">Simplify</button>
            <button class="secondary ai-detail" data-id="${note.id}">Elaborate</button>
            <button class="danger delete-note" data-id="${note.id}">🗑️</button>
          </div>` : `
          <div class="ai-actions">
            <button class="danger delete-note" data-id="${note.id}">🗑️</button>
          </div>`}
        </div>
      `).join('');

      document.querySelectorAll('.note-time').forEach(el => {
        el.addEventListener('click', (e) => {
          const t = parseFloat(e.target.dataset.time);
          const vid = document.querySelector('video');
          if (!isNaN(t) && vid) vid.currentTime = t;
        });
      });

      document.querySelectorAll('.delete-note').forEach(btn => {
        btn.addEventListener('click', (e) => {
          notes = notes.filter(n => n.id !== e.target.dataset.id);
          saveNotesToStorage();
          renderNotes();
        });
      });

      document.querySelectorAll('.ai-simplify').forEach(btn => {
        btn.addEventListener('click', () => handleAI(btn.dataset.id, 'simplify'));
      });
      document.querySelectorAll('.ai-detail').forEach(btn => {
        btn.addEventListener('click', () => handleAI(btn.dataset.id, 'elaborate'));
      });
    }

    function addNote(text, type = 'note') {
      const vid = document.querySelector('video');
      const timestamp = vid ? vid.currentTime : 0;
      notes.push({
        id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).substring(2),
        timestamp, text, type
      });
      saveNotesToStorage();
      renderNotes();
    }

    document.getElementById('sb-save-note').addEventListener('click', () => {
      const text = document.getElementById('sb-note-input').value.trim();
      if (text) {
        addNote(text, 'note');
        document.getElementById('sb-note-input').value = '';
      }
    });

    document.getElementById('sb-bookmark').addEventListener('click', () => addNote('', 'bookmark'));

    document.getElementById('sb-library').addEventListener('click', () => {
      browser.runtime.sendMessage({ action: 'openLibrary' });
    });

    function handleAI(noteId, mode) {
      const note = notes.find(n => n.id === noteId);
      if (!note || !note.text) return;
      const statusEl = document.getElementById('sb-ai-status');
      const timestamp = formatTime(note.timestamp);
      const currentTitle = getTitleFn();
      const prompt = mode === 'simplify'
        ? `I'm studying "${currentTitle}". At ${timestamp}:\n"""\n${note.text}\n"""\nSimplify this note.`
        : `I'm studying "${currentTitle}". At ${timestamp}:\n"""\n${note.text}\n"""\nElaborate this note.`;
      navigator.clipboard.writeText(prompt).then(() => {
        statusEl.textContent = '📋 Prompt copied! Paste in DeepSeek (Ctrl+V)';
      }).catch(() => {
        statusEl.textContent = '⚠️ Copy failed.';
      });
      setTimeout(() => { statusEl.textContent = ''; }, 4000);
      window.open('https://chat.deepseek.com/', '_blank');
    }
  }

  // ---------- Dragging (only when expanded) ----------
  function setupDragging(sidebar) {
    const header = document.getElementById('sb-header-drag-handle');
    let isDragging = false, startX, startY, startRight, startTop;
    let raf = null;
    header.style.cursor = 'grab';

    header.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      if (sidebar.classList.contains('minimized')) return;
      e.preventDefault();
      // Stay anchored via `right` (not `left`) throughout the drag. If we
      // switched to `left`, the panel's left edge would be fixed, and
      // shrinking to the minimized rail would collapse toward that fixed
      // left edge instead of toward the corner/edge the panel is docked to.
      const rect = sidebar.getBoundingClientRect();
      sidebar.style.left = 'auto';
      sidebar.style.right = (window.innerWidth - rect.right) + 'px';
      sidebar.style.top = rect.top + 'px';
      startDrag(e.clientX, e.clientY);
      header.style.cursor = 'grabbing';
    });

    function startDrag(cx, cy) {
      isDragging = true;
      startX = cx; startY = cy;
      startRight = parseFloat(sidebar.style.right) || 0;
      startTop = sidebar.offsetTop;
      sidebar.style.transition = 'none';
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    }

    function onMouseMove(e) {
      if (!isDragging) return;
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        let right = startRight - dx; // moving mouse right shrinks the right offset
        let top = startTop + dy;
        const w = sidebar.offsetWidth, h = sidebar.offsetHeight;
        const winW = window.innerWidth, winH = window.innerHeight;
        right = Math.max(10, Math.min(right, winW - w - 10));
        top = Math.max(10, Math.min(top, winH - h - 10));
        sidebar.style.right = right + 'px';
        sidebar.style.top = top + 'px';
      });
    }

    function onMouseUp() {
      if (!isDragging) return;
      isDragging = false;
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      if (raf) { cancelAnimationFrame(raf); raf = null; }
      sidebar.style.transition = '';
      header.style.cursor = 'grab';
    }
  }

  // --- Utilities ---
  function formatTime(s) {
    const m = Math.floor(s / 60), sc = Math.floor(s % 60);
    return `${m}:${sc.toString().padStart(2, '0')}`;
  }
  function escapeHtml(text) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
})();
