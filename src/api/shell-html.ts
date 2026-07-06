export const SHELL_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Aegis</title>
    <link rel="icon" href="/assets/favicon.ico" sizes="any">
    <link rel="icon" type="image/svg+xml" href="/assets/aegis-mark.svg">
    <link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32x32.png">
    <link rel="icon" type="image/png" sizes="16x16" href="/assets/favicon-16x16.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png">
    <link rel="manifest" href="/assets/site.webmanifest">
    <meta name="theme-color" content="#090a0c">
    <link rel="stylesheet" href="/assets/vendor/fontawesome/css/all.min.css">
    <link rel="stylesheet" href="/dashboard/styles.css?v=aegis-project-context-rail-v46">
    <style>
      .agent-chat-messages {
        min-height: 180px;
        max-height: min(440px, 46vh);
        overflow: auto;
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 16px;
        border: 0;
        border-radius: 0;
        background: rgba(0, 0, 0, 0.2);
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      }

      .agent-chat-message {
        display: grid;
        gap: 4px;
        max-width: none;
        padding: 0;
        border: 0;
        border-radius: 0;
        color: var(--ink);
        background: transparent;
      }

      .agent-chat-message span {
        color: var(--quiet);
        font-size: 0.74rem;
        line-height: 1.2;
      }

      .agent-chat-message p {
        margin: 0;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        line-height: 1.5;
        font-size: 0.88rem;
      }

      .agent-chat-message.user {
        align-self: flex-end;
        width: min(75%, 720px);
        padding: 12px 14px;
        border: 1px solid var(--line);
        border-radius: var(--radius);
        background: var(--panel-2);
        color: var(--ink);
      }

      .agent-chat-message.blocked {
        color: var(--warn);
      }
    </style>
  </head>
  <body>
    <div class="shell">
      <aside class="shell-nav">
        <div class="brand">
          <div class="brand-mark"><img src="/assets/aegis-mark.svg" alt="" aria-hidden="true"></div>
          <div class="brand-copy">
            <h1>AEGIS</h1>
          </div>
          <div class="brand-status-row">
            <span id="server-chip" class="nav-server-chip"><i class="fa-solid fa-network-wired" aria-hidden="true"></i><span class="server-chip-expanded-label">local</span><span class="server-chip-collapsed-label">online</span></span>
            <span id="server-uptime-chip" class="nav-uptime-chip" hidden><i class="fa-regular fa-clock" aria-hidden="true"></i><span></span></span>
          </div>
          <button id="nav-toggle" class="panel-icon nav-toggle" type="button" aria-label="Collapse navigation"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button>
        </div>
        <nav aria-label="Primary">
          <button class="nav-button active" data-shell-view="dashboard" title="Dashboard"><i class="fa-solid fa-table-cells-large" aria-hidden="true"></i><span>Dashboard</span></button>
          <button class="nav-button notification-nav-button" data-shell-view="notifications" title="Notifications"><i class="fa-regular fa-bell" aria-hidden="true"></i><span>Notifications</span><em id="notification-count" hidden>0</em></button>
          <button class="nav-button workflows-nav-button" data-shell-view="workflows" title="Workflows"><i class="fa-solid fa-diagram-project" aria-hidden="true"></i><span>Workflows</span></button>
          <button class="nav-button automations-nav-button" data-shell-view="automations" title="Automations"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i><span>Automations</span></button>
          <div class="session-nav">
            <div id="session-list" class="session-list"></div>
          </div>
          <button class="nav-button settings-nav-button" data-shell-view="settings" title="Settings"><i class="fa-solid fa-gear" aria-hidden="true"></i><span>Settings</span></button>
        </nav>
      </aside>

      <main class="workspace">
        <section id="shell-view-dashboard" class="view dashboard-view active-view" aria-label="Dashboard">
          <div id="dashboard-screen" class="dashboard-screen"></div>
        </section>

        <section id="shell-view-chat" class="view" aria-label="Chat">
          <div id="chat-log" class="chat-log" aria-live="polite"></div>
          <button id="chat-jump-latest" class="scroll-latest-button" type="button" hidden aria-label="Jump to latest message" title="Jump to latest">↓</button>
          <form id="chat-form" class="composer" onsubmit="return false;">
            <input id="chat-file-input" type="file" multiple hidden>
            <div id="attachment-tray" class="attachment-tray" hidden></div>
            <div id="chat-queue-tray" class="chat-queue-tray" hidden></div>
            <div id="planning-interview-composer" class="planning-interview-composer" hidden></div>
            <textarea
              id="chat-input"
              name="message"
              rows="1"
              aria-label="Ask Aegis"
              placeholder="Ask your agent to research, code, inspect, or plan something..."
            ></textarea>
            <div class="composer-bar" aria-label="Message controls">
              <button id="attach-button" class="attach-button" type="button" aria-label="Attach files" title="Attach files">+</button>
              <span class="coordinator-permission-control">
                <select id="coordinator-permission-select" class="coordinator-permission-select" aria-label="Coordinator permissions" title="Coordinator permissions">
                  <option value="default">Default permissions</option>
                  <option value="auto">Auto-Approval</option>
                  <option value="full">Full Grant</option>
                </select>
                <span class="coordinator-select-caret coordinator-permission-caret" aria-hidden="true"></span>
              </span>
              <div class="composer-actions">
                <span class="coordinator-provider-control">
                  <select id="coordinator-provider-select" class="coordinator-provider-select" aria-label="Coordinator provider" title="Coordinator provider">
                    <option value="codex">codex</option>
                  </select>
                  <span class="coordinator-select-caret" aria-hidden="true"></span>
                </span>
                <span class="coordinator-model-control">
                  <select id="coordinator-model-select" class="coordinator-model-select" aria-label="Coordinator model" title="Coordinator model">
                    <option value="">Model</option>
                  </select>
                  <span class="coordinator-select-caret coordinator-model-caret" aria-hidden="true"></span>
                </span>
                <button id="mic-button" class="mic-button" type="button" aria-label="Start dictation" title="Start dictation">
                  <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Z"/><path d="M19 11a7 7 0 0 1-14 0"/><path d="M12 18v3"/><path d="M8 21h8"/></svg>
                </button>
                <button id="send-button" class="send-button" type="submit" aria-label="Send message">&#8593;</button>
              </div>
            </div>
            <div id="composer-git-status" class="composer-git-status" hidden></div>
          </form>
        </section>

        <section id="shell-view-settings" class="view settings-view" aria-label="Settings">
          <div class="settings-shell">
            <div id="settings-category-grid" class="settings-category-grid"></div>
          </div>
        </section>

        <section id="shell-view-workflows" class="view workflows-view" aria-label="Workflows">
          <div id="workflow-screen" class="workflow-screen"></div>
        </section>

        <section id="shell-view-automations" class="view automations-view" aria-label="Automations">
          <div id="automation-screen" class="automation-screen"></div>
        </section>

        <section id="shell-view-notifications" class="view notifications-view" aria-label="Notifications">
          <div class="notifications-shell">
            <header class="notifications-header">
              <div>
                <p class="panel-kicker">Activity</p>
                <h2>Notifications</h2>
              </div>
              <div id="notifications-summary" class="notifications-summary"></div>
            </header>
            <div id="notifications-feed" class="notifications-feed"></div>
          </div>
        </section>
      </main>

      <aside id="artifact-panel" class="artifact-panel" aria-label="File viewer">
        <nav id="artifact-panel-rail" class="artifact-panel-rail" aria-label="Inspector shortcuts">
          <button id="artifact-rail-open" class="artifact-rail-button panel-icon" type="button" data-artifact-rail-mode="run" aria-label="Open inspector" title="Open inspector">
            <i class="fa-solid fa-columns" aria-hidden="true"></i>
          </button>
          <button class="artifact-rail-button" type="button" data-artifact-rail-mode="context" aria-label="Open project context" title="Project context">
            <i class="fa-solid fa-brain" aria-hidden="true"></i>
            <span id="artifact-rail-context-count" class="artifact-rail-badge" hidden>0</span>
          </button>
          <button class="artifact-rail-button" type="button" data-artifact-rail-mode="agent" aria-label="Open agent work" title="Agent work">
            <i class="fa-solid fa-robot" aria-hidden="true"></i>
            <span id="artifact-rail-agent-count" class="artifact-rail-badge" hidden>0</span>
          </button>
          <button class="artifact-rail-button" type="button" data-artifact-rail-mode="assets" aria-label="Open assets" title="Assets">
            <i class="fa-regular fa-folder-open" aria-hidden="true"></i>
            <span id="artifact-rail-assets-count" class="artifact-rail-badge" hidden>0</span>
          </button>
          <button class="artifact-rail-button" type="button" data-artifact-rail-mode="approvals" aria-label="Open approvals" title="Approvals">
            <i class="fa-regular fa-circle-check" aria-hidden="true"></i>
            <span id="artifact-rail-approvals-count" class="artifact-rail-badge" hidden>0</span>
          </button>
        </nav>
        <div id="artifact-resizer" class="artifact-resizer" role="separator" aria-orientation="vertical"></div>
        <header class="artifact-panel-head">
          <div>
            <p class="panel-kicker">File viewer</p>
            <h2 id="artifact-panel-title">Inspector</h2>
          </div>
          <div class="panel-controls">
            <button id="artifact-pin" class="panel-icon" type="button" aria-label="Pin artifact panel"><i class="fa-solid fa-thumbtack" aria-hidden="true"></i></button>
            <button id="artifact-collapse" class="panel-icon" type="button" aria-label="Collapse artifact panel"><i class="fa-solid fa-columns" aria-hidden="true"></i></button>
          </div>
        </header>
        <div id="artifact-panel-tabs" class="artifact-panel-tabs" hidden></div>
        <div id="artifact-panel-meta" class="artifact-panel-meta">Select an output file.</div>
        <div id="artifact-panel-content" class="artifact-panel-content"></div>
      </aside>
    </div>
    <script src="/dashboard/app.js?v=aegis-project-context-rail-v46" defer></script>
  </body>
</html>
`;
