/**
 * floatingToolbar.ts
 *
 * The full Spokn UI — injected directly into the host page via Shadow DOM.
 * No browser popup. Clicking the extension icon toggles this panel.
 * All icons are inline SVGs (Lucide style — 24px viewBox, 2px stroke, round caps/joins).
 */

import { HIGHLIGHT_THEMES } from "./highlightTheme";
import { downloadEngine, getEngineState, isAIModelReady, onAIModelReady } from "./neuralTts";
import type { NeuralVoice } from "./neuralVoices";
import { ALL_NEURAL_VOICES, isNeuralVoiceId } from "./neuralVoices";


export interface ToolbarCallbacks {
  onPlay: (mode: 'selection' | 'page' | 'click') => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onClose: () => void;
  onVoiceChange: (name: string) => void;
  onSpeedChange: (rate: number) => void;
  onPitchChange: (pitch: number) => void;
  onVolumeChange: (volume: number) => void;
  onModeChange: (mode: 'selection' | 'page' | 'click') => void;
  onThemeChange: (themeId: string) => void;
  onReset: () => void;
  onFavoritesChange: (favorites: string[]) => void;
  /** Optional getter so populateVoices can read the live voice name from content.ts */
  getVoiceName?: () => string;
  // Feature callbacks
  onSkipSentence: (direction: 'next' | 'prev') => void;
  onAutoScrollToggle: (enabled: boolean) => void;
  onSleepTimerChange: (minutes: number) => void;
  onSaveSiteSettings: (domain: string, voiceName: string, rate: number, autoScroll: boolean, sleepTimerMinutes: number) => void;
  onClearSiteSettings: (domain: string) => void;
  onOpenReaderPage: () => void;
  onSendToReader: () => void;
  /** Preview a voice — speaks a short sample sentence. Pass null to stop. */
  onVoicePreview: (voiceId: string | null) => void;
}

export interface ToolbarState {
  status: 'playing' | 'paused' | 'stopped' | 'loading';
  rate: number;
  pitch: number;
  volume: number;
  voiceName: string;
  mode: 'selection' | 'page' | 'click';
  currentSentence: string;
  currentWord: string;
  wordIndex: number;
  totalWords: number;
  highlightTheme: string;
  favoriteVoices: string[];
  autoScroll: boolean;
  sleepTimerMinutes: number;
  sleepTimerEndsAt: number;
  siteDomain: string;
  siteSettingsCache: Record<string, { voiceName: string; rate: number; autoScroll: boolean; sleepTimerMinutes: number }>;
  aiVoicesCollapsed: boolean;
  aiVoicesDismissed: boolean;
  aiDownloadCardDismissed: boolean;
}

// ─── SVG icon library ─────────────────────────────────────────────────────────
// All icons: viewBox="0 0 24 24", stroke="currentColor", stroke-width="2",
// stroke-linecap="round", stroke-linejoin="round", fill="none"

const SVG_ATTRS = `xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`;

const ICONS = {
  play:     `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="8 4.5 11.75 15" aria-hidden="true" style="transform:translateX(2px)"><path d="M8 5.5v13a1 1 0 0 0 1.53.85l9.75-6.5a1 1 0 0 0 0-1.7l-9.75-6.5A1 1 0 0 0 8 5.5Z"/></svg>`,
  pause:    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="4.5 0 27 36" aria-hidden="true"><path d="M9,0A4.50022,4.50022,0,0,0,4.5,4.5v27a4.5,4.5,0,0,0,9,0V4.5A4.50022,4.50022,0,0,0,9,0Z"/><path d="M27,0a4.50022,4.50022,0,0,0-4.5,4.5v27a4.5,4.5,0,0,0,9,0V4.5A4.50022,4.50022,0,0,0,27,0Z"/></svg>`,
  stop:     `<svg ${SVG_ATTRS}><rect x="3" y="3" width="18" height="18" rx="2"/></svg>`,
  settings: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 15.5A3.5 3.5 0 0 1 8.5 12 3.5 3.5 0 0 1 12 8.5a3.5 3.5 0 0 1 3.5 3.5 3.5 3.5 0 0 1-3.5 3.5m7.43-2.92c.04-.34.07-.68.07-1.08s-.03-.73-.07-1.08l2.32-1.81c.21-.16.27-.46.13-.7l-2.2-3.81c-.14-.24-.42-.32-.66-.24l-2.74 1.11c-.57-.44-1.18-.81-1.86-1.08L14.99 2.42C14.96 2.18 14.75 2 14.5 2h-4.4c-.25 0-.46.18-.49.42l-.38 2.47c-.68.27-1.3.64-1.86 1.08L4.63 4.86c-.24-.09-.52 0-.66.24L1.77 8.91c-.14.24-.08.54.13.7L4.22 11.42c-.04.35-.07.69-.07 1.08s.03.73.07 1.08l-2.32 1.81c-.21.16-.27.46-.13.7l2.2 3.81c.14.24.42.32.66.24l2.74-1.11c.57.44 1.18.81 1.86 1.08l.38 2.47c.03.24.24.42.49.42h4.4c.25 0 .46-.18.49-.42l.38-2.47c.68-.27 1.3-.64 1.86-1.08l2.74 1.11c.24.09.52 0 .66-.24l2.2-3.81c.14-.24.08-.54-.13-.7l-2.32-1.81Z"/></svg>`,
  close:    `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" aria-hidden="true" viewBox="7.67 7.67 16.66 16.66"><path fill="currentColor" d="M23.879 21.22l-5.224-5.221 5.22-5.224c0.602-0.6 0.602-1.565 0.002-2.167l-0.485-0.486c-0.285-0.292-0.675-0.451-1.085-0.451-0.002 0-0.002 0-0.002 0-0.41 0-0.795 0.161-1.083 0.45l-5.222 5.226-5.224-5.22c-0.599-0.6-1.563-0.603-2.165-0.003l-0.486 0.481c-0.293 0.287-0.453 0.677-0.453 1.086 0 0.411 0.161 0.798 0.45 1.086l5.226 5.222-5.221 5.224c-0.602 0.6-0.602 1.565-0.002 2.169l0.485 0.485c0.287 0.292 0.676 0.451 1.086 0.451 0.408 0 0.798-0.163 1.085-0.45l5.221-5.225 5.222 5.219c0.296 0.299 0.69 0.45 1.085 0.45 0.391 0 0.783-0.149 1.082-0.447l0.485-0.484c0.294-0.285 0.453-0.675 0.453-1.085 0.002-0.41-0.159-0.797-0.448-1.086z"/></svg>`,
  grip:     `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>`,
  chevron:  `<svg  ${SVG_ATTRS} xmlns="http://www.w3.org/2000/svg" width="20" height="20" aria-hidden="true" viewBox="19.65 32.2 60.55 36.15"><path fill="currentColor" d="M21.364,42.218l24.329,24.329c0.026,0.027,0.034,0.065,0.061,0.091c1.146,1.146,2.659,1.715,4.17,1.711c1.511,0.004,3.023-0.564,4.17-1.711c0.027-0.027,0.034-0.064,0.061-0.091l24.329-24.329c2.285-2.285,2.285-6.024,0-8.308s-6.024-2.285-8.308,0L49.923,54.161L29.672,33.91c-2.285-2.285-6.024-2.285-8.308,0S19.079,39.934,21.364,42.218z"/></svg>`,
  coffee:   `<svg ${SVG_ATTRS}><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/></svg>`,
  highlight:`<svg ${SVG_ATTRS}><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  filetext: `<svg ${SVG_ATTRS}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`,
  pointer:  `<svg ${SVG_ATTRS}><path d="M4 4l7.07 17 2.51-7.39L21 11.07z"/></svg>`,
  cursor:   `<svg ${SVG_ATTRS}><path d="M5 3l14 9-7 1-4 7z"/></svg>`,
  info:     `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
  // Feature: skip sentence icons — same SVG, prev is mirrored with CSS
  skipNext: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 25 80 50" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M74.22 45.88 43.49 25.61a4.03 4.03 0 0 0-3.75-.12c-1.38.8-2.23 2.42-2.23 4.24v10.08l-21.52-14.2a4.03 4.03 0 0 0-3.75-.12c-1.38.8-2.23 2.42-2.23 4.24v40.55c0 1.82.86 3.44 2.23 4.24a4.03 4.03 0 0 0 3.75-.12l21.52-14.2v10.08c0 1.82.86 3.44 2.23 4.24.61.41 1.29.61 1.97.61s1.36-.2 1.97-.61l30.73-20.27c1.28-.84 2.04-2.38 2.04-4.12s-.76-3.28-2.04-4.12Z"/><path d="M83.72 25c-3.46 0-6.28 2.96-6.28 6.6v36.8c0 3.64 2.82 6.6 6.28 6.6S90 72.04 90 68.4V31.6c0-3.64-2.82-6.6-6.28-6.6Z"/></svg>`,
  skipPrev: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 25 80 50" width="13" height="13" fill="currentColor" aria-hidden="true" class="skip-prev-icon"><path d="M74.22 45.88 43.49 25.61a4.03 4.03 0 0 0-3.75-.12c-1.38.8-2.23 2.42-2.23 4.24v10.08l-21.52-14.2a4.03 4.03 0 0 0-3.75-.12c-1.38.8-2.23 2.42-2.23 4.24v40.55c0 1.82.86 3.44 2.23 4.24a4.03 4.03 0 0 0 3.75-.12l21.52-14.2v10.08c0 1.82.86 3.44 2.23 4.24.61.41 1.29.61 1.97.61s1.36-.2 1.97-.61l30.73-20.27c1.28-.84 2.04-2.38 2.04-4.12s-.76-3.28-2.04-4.12Z"/><path d="M83.72 25c-3.46 0-6.28 2.96-6.28 6.6v36.8c0 3.64 2.82 6.6 6.28 6.6S90 72.04 90 68.4V31.6c0-3.64-2.82-6.6-6.28-6.6Z"/></svg>`,
  // Feature: reader page
  bookOpen: `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`,
  // Feature: send page to reader
  sendToReader: `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/><line x1="18" y1="8" x2="22" y2="8"/><line x1="20" y1="6" x2="22" y2="8"/><line x1="20" y1="10" x2="22" y2="8"/></svg>`,
  // Expand/collapse chevron
  chevronDown: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`,
  chevronUp:   `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>`,
} as const;

const SPEED_PRESETS = [0.5, 0.8, 1.0, 1.5, 2.0, 2.5, 3.0];
// Average spoken words per minute at rate=1.0 (browser TTS baseline)
const AVG_WPM = 130;

export class FloatingToolbar {
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private cb: ToolbarCallbacks;
  private st: ToolbarState;
  private settingsOpen = false;
  private pillExpanded = false;
  private previewingVoiceId: string | null = null;
  private aiModelReady = false;

  // Drag
  private dragging = false;
  private dragDx = 0;
  private dragDy = 0;
  private posX: number | null = null;
  private posY: number | null = null;

  private static readonly POS_KEY = 'spokn-toolbar-pos';
  private static readonly AI_VOICES_COLLAPSED_KEY = 'spokn-ai-voices-collapsed';

  // Fix #11 — CSS is computed once and reused across all render() calls
  private static readonly STATIC_CSS: string = FloatingToolbar.buildCSS();

  // Sleep timer countdown ticker
  private sleepTickInterval: ReturnType<typeof setInterval> | null = null;

  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseUp: () => void;

  constructor(callbacks: ToolbarCallbacks, initialState: ToolbarState) {
    this.cb = callbacks;
    this.st = { ...initialState };
    this.boundMouseMove = this.onMouseMove.bind(this);
    this.boundMouseUp   = this.onMouseUp.bind(this);
  }

  // ─── Mount / unmount ────────────────────────────────────────────────────────

  mount(): void {
    if (this.host) return;

    this.st.aiVoicesCollapsed = this.loadAIVoicesCollapsed();
    // Read both dismissed states from sync storage before rendering
    chrome.storage.sync.get(['aiVoicesDismissed', 'aiDownloadCardDismissed'], (res) => {
      this.st.aiVoicesDismissed = res.aiVoicesDismissed === true;
      this.st.aiDownloadCardDismissed = res.aiDownloadCardDismissed === true;
      this.doMount();
    });
  }

  private doMount(): void {
    // Listen for dismissed state changes from other tabs
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'sync') return;
      if (changes.aiVoicesDismissed) {
        this.st.aiVoicesDismissed = changes.aiVoicesDismissed.newValue ?? false;
        this.renderVoiceList();
      }
      if (changes.aiDownloadCardDismissed) {
        this.st.aiDownloadCardDismissed = changes.aiDownloadCardDismissed.newValue ?? false;
        this.renderVoiceList();
      }
    });

    // Sync AI model state and re-render voice list when model becomes ready
    this.aiModelReady = isAIModelReady();
    onAIModelReady(() => {
      this.aiModelReady = true;
      this.renderVoiceList();
    });

    this.host = document.createElement('div');
    this.host.id = 'spokn-host';
    this.host.dir = 'ltr';

    // Restore last saved position, or fall back to default (right edge, vertically centred).
    // Saved coords are in viewport space (position: fixed).
    // Clamp with generous margin so the toolbar is never off-screen.
    const MARGIN = 8;
    const savedPos = this.loadPosition();
    let defaultStyles: Partial<CSSStyleDeclaration>;
    if (savedPos) {
      const clampedX = Math.max(0, Math.min(savedPos.x, window.innerWidth  - 80));
      const clampedY = Math.max(0, Math.min(savedPos.y, window.innerHeight - 80));
      this.posX = clampedX;
      this.posY = clampedY;
      defaultStyles = { left: `${this.posX}px`, top: `${this.posY}px`, right: 'auto', transform: 'none' };
    } else {
      defaultStyles = { right: `${MARGIN}px`, top: '50%', transform: 'translateY(-50%)' };
    }

    Object.assign(this.host.style, {
      all: 'initial',
      position: 'fixed',
      zIndex: '2147483647',
      pointerEvents: 'none',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      ...defaultStyles,
    });

    this.shadow = this.host.attachShadow({ mode: 'open' });
    this.render();
    document.body.appendChild(this.host);

    requestAnimationFrame(() => {
      const panel = this.shadow?.getElementById('spokn-panel');
      if (panel) { panel.style.opacity = '1'; panel.style.transform = 'translateX(0)'; }
    });

    document.addEventListener('mousemove', this.boundMouseMove, { passive: true });
    document.addEventListener('mouseup', this.boundMouseUp);
  }

  unmount(): void {
    document.removeEventListener('mousemove', this.boundMouseMove);
    document.removeEventListener('mouseup', this.boundMouseUp);
    this.clearSleepTick();
    this.host?.remove();
    this.host = null;
    this.shadow = null;
    this.settingsOpen = false;
    this.posX = null;
    this.posY = null;
  }

  isVisible(): boolean { return this.host !== null; }
  getDismissedState(): boolean { return this.st.aiVoicesDismissed; }
  getDownloadCardDismissedState(): boolean { return this.st.aiDownloadCardDismissed; }

  private renderSiteBtn(wrap: HTMLElement): void {
    wrap.querySelectorAll('.site-settings-btn').forEach(b => b.remove());
    const hasSaved = !!this.st.siteSettingsCache[this.st.siteDomain];
    const btn = document.createElement('button');
    btn.className   = `site-settings-btn ${hasSaved ? 'site-settings-clear' : 'site-settings-save'}`;
    btn.title       = hasSaved
      ? 'Clear saved settings for this site'
      : `Save voice, speed, auto-scroll & sleep timer for ${this.st.siteDomain}`;
    btn.textContent = hasSaved ? 'Clear site settings' : 'Save for this site';
    btn.addEventListener('click', () => {
      const savedNow = !!this.st.siteSettingsCache[this.st.siteDomain];
      if (savedNow) {
        this.cb.onClearSiteSettings(this.st.siteDomain);
        this.showToast('Site settings cleared');
      } else {
        this.cb.onSaveSiteSettings(this.st.siteDomain, this.st.voiceName, this.st.rate, this.st.autoScroll, this.st.sleepTimerMinutes);
        this.showToast(`Saved voice, speed, scroll & sleep for ${this.st.siteDomain}`);
      }
      setTimeout(() => this.renderSiteBtn(wrap), 50);
    });
    wrap.appendChild(btn);
  }

  showToast(msg: string): void {    if (!this.shadow) return;
    const existing = this.shadow.getElementById('spokn-toast');
    if (existing) existing.remove();
    const toast = document.createElement('div');
    toast.id = 'spokn-toast';
    toast.textContent = msg;
    // Append as a new row inside the site-settings-row, below the button
    const row = this.shadow.querySelector<HTMLElement>('.site-settings-row');
    if (row) {
      row.appendChild(toast);
      requestAnimationFrame(() => toast.classList.add('spokn-toast-visible'));
      setTimeout(() => {
        toast.classList.remove('spokn-toast-visible');
        setTimeout(() => toast.remove(), 300);
      }, 2000);
    }
  }

  // ─── Neural progress bar ───────────────────────────────────────────────────

  showNeuralProgress(label: string, percent: number): void {
    if (!this.shadow) return;
    let bar = this.shadow.getElementById('spokn-neural-progress') as HTMLElement | null;
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'spokn-neural-progress';
      bar.innerHTML = `
        <span class="neural-progress-label"></span>
        <div class="neural-progress-track"><div class="neural-progress-fill"></div></div>
      `;
      const voicePicker = this.shadow.querySelector('.voice-picker');
      voicePicker?.prepend(bar);
    }
    const labelEl = bar.querySelector<HTMLElement>('.neural-progress-label');
    const fillEl  = bar.querySelector<HTMLElement>('.neural-progress-fill');
    if (labelEl) labelEl.textContent = label;
    if (fillEl)  fillEl.style.width  = `${percent}%`;
    bar.style.display = 'block';
  }

  hideNeuralProgress(): void {
    this.shadow?.getElementById('spokn-neural-progress')?.remove();
  }

  /** Called by content.ts when preview starts or stops, to update button icons. */
  setPreviewState(voiceId: string | null): void {
    this.previewingVoiceId = voiceId;
    if (!this.shadow) return;
    // Reset all preview buttons
    this.shadow.querySelectorAll<HTMLButtonElement>('.vp-preview-btn').forEach(btn => {
      const id = btn.dataset.previewId ?? '';
      const isThis = id === voiceId;
      btn.textContent = isThis ? '■' : '▶';
      btn.setAttribute('aria-label', isThis ? 'Stop preview' : 'Preview voice');
      btn.classList.toggle('vp-preview-active', isThis);
    });
  }

  // Fix #4 — public method so content.ts no longer needs to access private shadow
  showError(msg: string): void {    if (!this.shadow) return;
    // Show a tooltip above the play button
    let tip = this.shadow.getElementById('spokn-tooltip') as HTMLElement | null;
    if (!tip) return;
    tip.textContent = msg;
    tip.classList.add('visible');
    setTimeout(() => tip?.classList.remove('visible'), 3500);
  }

  /**
   * Shows a persistent engine-error banner above the pill.
   * Unlike showError(), this does not auto-dismiss — the user must act.
   *
   * If fallbackVoiceName is provided, the action button says
   * "Switch to <voice> & retry" — a non-destructive recovery that avoids
   * the broken audio pipeline without reloading the page.
   * If no local fallback is available, the button says "Retry".
   *
   * onAction is called when the user clicks the button.
   */
  showEngineError(onAction: () => void, fallbackVoiceName: string | null): void {
    if (!this.shadow) return;

    // Remove any existing banner first
    this.shadow.getElementById('spokn-engine-error-banner')?.remove();

    const btnLabel = fallbackVoiceName
      ? `Switch voice & retry`
      : `Dismiss`;

    const msgText = fallbackVoiceName
      ? `Speech engine stopped. Switching to a local voice may fix it.`
      : `Speech engine stopped. Please restart Chrome to continue.`;

    const banner = document.createElement('div');
    banner.id = 'spokn-engine-error-banner';
    banner.setAttribute('role', 'alert');
    banner.setAttribute('aria-live', 'assertive');
    banner.innerHTML = `
      <span class="engine-error-icon" aria-hidden="true">⚠</span>
      <span class="engine-error-msg">${msgText}</span>
      <button class="engine-error-retry" type="button">${btnLabel}</button>
    `;

    // Append into the pill-wrap so it floats above the pill
    const pillWrap = this.shadow.getElementById('spokn-pill-wrap');
    if (!pillWrap) return;
    pillWrap.appendChild(banner);

    banner.querySelector('.engine-error-retry')?.addEventListener('click', () => {
      banner.remove();
      onAction();
    });
  }

  dismissEngineError(): void {
    this.shadow?.getElementById('spokn-engine-error-banner')?.remove();
  }

  /** Briefly marks the Send-to-Reader button as busy. */
  setSendingState(active: boolean): void {
    const btn = this.shadow?.getElementById('spokn-send-to-reader-btn');
    btn?.classList.toggle('sending', active);
  }

  // ─── State updates ──────────────────────────────────────────────────────────

  updateState(partial: Partial<ToolbarState>): void {
    const prev = this.st;
    this.st = { ...this.st, ...partial };
    if (!this.shadow) return;

    // Play/pause button — swap SVG icon
    const playBtn = this.shadow.getElementById('spokn-playpause');
    if (playBtn) {
      const isPlaying = this.st.status === 'playing';
      const isLoading = this.st.status === 'loading';
      if (isLoading) {
        playBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" aria-hidden="true" style="animation:spokn-spin 0.75s linear infinite"><circle cx="12" cy="12" r="9" stroke="#ffffff" stroke-opacity="0.25"/><path d="M12 3a9 9 0 0 1 9 9"/></svg>`;
        playBtn.setAttribute('aria-label', 'Loading…');
        playBtn.setAttribute('title', 'Loading…');
        (playBtn as HTMLButtonElement).disabled = false;
      } else {
        playBtn.innerHTML = isPlaying ? ICONS.pause : ICONS.play;
        playBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
        playBtn.setAttribute('title',      isPlaying ? 'Pause' : 'Play');
        (playBtn as HTMLButtonElement).disabled = false;
      }
    }

    // Only sync sliders when the underlying value actually changed.
    if (this.st.rate !== prev.rate) {
      this.syncInput('spokn-speed-slider', this.st.rate);
      this.syncSliderFill('spokn-speed-slider', this.st.rate, 0.5, 3.0);
      this.shadow.querySelectorAll<HTMLButtonElement>('.speed-preset-btn').forEach(btn => {
        const p = parseFloat(btn.dataset.preset ?? '0');
        const active = Math.abs(this.st.rate - p) < 0.01;
        btn.classList.toggle('speed-preset-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }
    if (this.st.pitch !== prev.pitch) {
      this.syncInput('spokn-pitch-slider', this.st.pitch);
      this.syncSliderFill('spokn-pitch-slider', this.st.pitch, 0.5, 2.0);
    }
    if (this.st.volume !== prev.volume) {
      this.syncInput('spokn-vol-slider', this.st.volume);
      this.syncSliderFill('spokn-vol-slider', this.st.volume, 0, 1);
    }

    // Update estimated time remaining
    if (this.st.wordIndex !== prev.wordIndex || this.st.totalWords !== prev.totalWords || this.st.rate !== prev.rate) {
      const timeEl = this.shadow.getElementById('spokn-time-remaining');
      if (timeEl) timeEl.textContent = this.formatTimeRemaining();
    }

    // Feature: sleep timer countdown — re-evaluate on status change or timer change
    if (this.st.sleepTimerEndsAt !== prev.sleepTimerEndsAt ||
        this.st.sleepTimerMinutes !== prev.sleepTimerMinutes ||
        this.st.status !== prev.status) {
      this.updateSleepTimerDisplay();
    }

    // Update click-mode indicator on the pill
    if (this.st.mode !== prev.mode) {
      const pill = this.shadow.getElementById('spokn-pill');
      pill?.classList.toggle('click-mode-active', this.st.mode === 'click');
    }

    // Feature: per-site settings — re-render the save/clear button only when panel is open
    if (this.st.siteDomain && this.settingsOpen) {
      const wrap = this.shadow.querySelector<HTMLElement>('.site-settings-wrap');
      if (wrap && !wrap.querySelector('.site-settings-btn')) {
        this.renderSiteBtn(wrap);
      }
    }
  }

  // ─── Full render ─────────────────────────────────────────────────────────────

  private render(): void {
    if (!this.shadow) return;
    this.shadow.innerHTML = '';
    const style = document.createElement('style');
    // Fix #11 — reuse static CSS string instead of generating a new one each render
    style.textContent = FloatingToolbar.STATIC_CSS;
    this.shadow.appendChild(style);
    const panel = document.createElement('div');
    panel.id = 'spokn-panel';
    panel.innerHTML = this.html();
    this.shadow.appendChild(panel);
    this.attachListeners();
    this.populateVoices();
    this.setVoiceHelpLink();
    this.syncAllSliders();
    // Apply click-mode indicator if already in click mode
    const pill = this.shadow?.getElementById('spokn-pill');
    pill?.classList.toggle('click-mode-active', this.st.mode === 'click');
  }

  // ─── HTML ────────────────────────────────────────────────────────────────────

  private html(): string {
    const { rate, pitch, volume, mode, status } = this.st;
    const isPlaying = status === 'playing';
    const speedPct  = ((rate   - 0.5) / 2.5)  * 100;
    const pitchPct  = ((pitch  - 0.5) / 1.5)  * 100;
    const volPct    = volume * 100;

    return `
      <div id="spokn-settings" class="${this.settingsOpen ? 'open' : ''}">

        <div class="settings-section">
          <div class="settings-section-title">Playback</div>

          <div class="settings-row">
            <span class="settings-label">Mode</span>
            <div class="mode-group" role="group" aria-label="Reading mode">
              <button class="mode-btn${mode === 'selection' ? ' mode-btn-active' : ''}"
                data-mode="selection" aria-pressed="${mode === 'selection'}" title="Read selected text">
                <span class="mode-icon">${ICONS.highlight}</span>
                <span class="mode-label">Selection</span>
              </button>
              <button class="mode-btn${mode === 'page' ? ' mode-btn-active' : ''}"
                data-mode="page" aria-pressed="${mode === 'page'}" title="Read full page">
                <span class="mode-icon">${ICONS.filetext}</span>
                <span class="mode-label">Full Page</span>
              </button>
              <button class="mode-btn${mode === 'click' ? ' mode-btn-active mode-btn-click' : ''}"
                data-mode="click" aria-pressed="${mode === 'click'}" title="Click any element to read">
                <span class="mode-icon">${ICONS.pointer}</span>
                <span class="mode-label">Click</span>
              </button>
            </div>
          </div>

          <!-- AI Voices delay banner -->
          ${!this.st.aiVoicesDismissed ? `
          <div class="ai-voices-banner-wrapper" id="ai-voices-banner-wrapper">
            <div class="ai-voices-banner">
              <div class="ai-voices-banner-content">
                <span class="ai-voices-banner-icon">${ICONS.info}</span>
                <div class="ai-voices-banner-text">
                  <strong>AI voices have a 2–10s startup delay</strong> per chunk. For instant playback, try system voices.
                </div>
              </div>
              <button class="ai-voices-banner-close" aria-label="Dismiss AI voices delay notice" title="Dismiss">✕</button>
            </div>
          </div>
          ` : ''}

          <!-- ── Voice picker ─────────────────────────────────────────────── -->
          <div class="voice-picker">

            <!-- Tab bar -->
            <div class="vp-tabs" role="tablist" aria-label="Voice picker">
              <button class="vp-tab vp-tab-active" id="vp-tab-all"
                role="tab" aria-selected="true" aria-controls="vp-panel-all">All</button>
              <button class="vp-tab" id="vp-tab-favs"
                role="tab" aria-selected="false" aria-controls="vp-panel-favs">
                ★ Favorites<span id="vp-fav-count" class="vp-fav-count"></span>
              </button>

            </div>

            <!-- Search (shared) -->
            <div class="vp-search-wrap">
              <svg class="vp-search-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <input id="vp-search" type="search" placeholder="Search voices or language…"
                autocomplete="off" spellcheck="false" aria-label="Search voices" />
              <button id="vp-search-clear" class="vp-search-clear" aria-label="Clear search" style="display:none">✕</button>
            </div>

            <!-- All tab panel -->
            <div id="vp-panel-all" class="vp-panel" role="tabpanel" aria-labelledby="vp-tab-all">
              <div id="vp-list-all" class="vp-list" role="listbox" aria-label="All voices"></div>
            </div>

            <!-- Favorites tab panel -->
            <div id="vp-panel-favs" class="vp-panel" role="tabpanel" aria-labelledby="vp-tab-favs" style="display:none">
              <div id="vp-list-favs" class="vp-list" role="listbox" aria-label="Favorite voices"></div>
            </div>

            <!-- Selected voice meta -->
            <div class="vp-selected-meta">
              <span id="vp-selected-name" class="vp-selected-name"></span>
              <span id="vp-selected-lang" class="vp-selected-lang"></span>
            </div>

            <!-- Help link -->
            <div class="voice-hint-row">
              <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              <a id="spokn-voice-help-link" class="voice-hint-link" href="#" target="_blank" rel="noopener noreferrer">How to add more voices?</a>
            </div>
          </div>

          <div class="settings-row slider-row">
            <label class="settings-label" for="spokn-speed-slider">Speed</label>
            <div class="slider-wrap">
              <button class="slider-btn" data-slider="spokn-speed-slider" data-dir="-1" aria-label="Decrease speed">−</button>
              <input id="spokn-speed-slider" type="range"
                min="0.5" max="3" step="0.1" value="${rate}"
                aria-label="Speed" style="--fill:${speedPct}%"/>
              <button class="slider-btn" data-slider="spokn-speed-slider" data-dir="1" aria-label="Increase speed">+</button>
              <span class="slider-val">${rate.toFixed(1)}x</span>
            </div>
          </div>

          <div class="speed-presets" role="group" aria-label="Speed presets">
            ${SPEED_PRESETS.map(p => `
              <button class="speed-preset-btn${Math.abs(rate - p) < 0.01 ? ' speed-preset-active' : ''}"
                data-preset="${p}" aria-pressed="${Math.abs(rate - p) < 0.01}" aria-label="${p}x speed">
                ${p === 1.0 ? '1x' : `${p}x`}
              </button>
            `).join('')}
          </div>

          ${this.st.totalWords > 0 ? `
          <div class="time-remaining" aria-live="polite">
            <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            <span id="spokn-time-remaining">${this.formatTimeRemaining()}</span>
          </div>` : ''}

          <div class="settings-row slider-row">
            <label class="settings-label" for="spokn-pitch-slider">Pitch</label>
            <div class="slider-wrap">
              <button class="slider-btn" data-slider="spokn-pitch-slider" data-dir="-1" aria-label="Decrease pitch">−</button>
              <input id="spokn-pitch-slider" type="range"
                min="0.5" max="2" step="0.1" value="${pitch}"
                aria-label="Pitch" style="--fill:${pitchPct}%"/>
              <button class="slider-btn" data-slider="spokn-pitch-slider" data-dir="1" aria-label="Increase pitch">+</button>
              <span class="slider-val">${pitch.toFixed(1)}</span>
            </div>
          </div>

          <div class="settings-row slider-row">
            <label class="settings-label" for="spokn-vol-slider">Volume</label>
            <div class="slider-wrap">
              <button class="slider-btn" data-slider="spokn-vol-slider" data-dir="-1" aria-label="Decrease volume">−</button>
              <input id="spokn-vol-slider" type="range"
                min="0" max="1" step="0.05" value="${volume}"
                aria-label="Volume" style="--fill:${volPct}%"/>
              <button class="slider-btn" data-slider="spokn-vol-slider" data-dir="1" aria-label="Increase volume">+</button>
              <span class="slider-val">${Math.round(volume * 100)}%</span>
            </div>
          </div>
        </div>

        <div class="settings-section">
          <div class="settings-section-title">Features</div>

          <!-- Feature: auto-scroll toggle -->
          <div class="settings-row">
            <span class="settings-label">Scroll</span>
            <label class="toggle-wrap" title="Automatically scroll to keep reading position in view">
              <input type="checkbox" id="spokn-autoscroll-toggle"
                ${this.st.autoScroll ? 'checked' : ''}
                aria-label="Auto-scroll">
              <span class="toggle-track"><span class="toggle-thumb"></span></span>
              <span class="toggle-label">Auto-scroll with reading</span>
            </label>
          </div>

          <!-- Feature: sleep timer -->
          <div class="settings-row">
            <span class="settings-label">Sleep</span>
            <div class="sleep-presets" role="group" aria-label="Sleep timer">
              ${[0, 5, 10, 15, 30, 60].map(m => `
                <button class="sleep-preset-btn${this.st.sleepTimerMinutes === m ? ' sleep-preset-active' : ''}"
                  data-sleep="${m}" aria-pressed="${this.st.sleepTimerMinutes === m}"
                  aria-label="${m === 0 ? 'Off' : `${m} minutes`}">
                  ${m === 0 ? 'Off' : `${m}m`}
                </button>
              `).join('')}
            </div>
          </div>

          <!-- Feature: per-site settings -->
          ${this.st.siteDomain ? `
          <div class="settings-row site-settings-row">
            <span class="settings-label">Site</span>
            <div class="site-settings-wrap">
              <span class="site-domain">${this.st.siteDomain}</span>
            </div>
          </div>` : ''}

        </div>

        <div class="settings-section">
          <div class="settings-section-title">Appearance</div>

          <div class="settings-row">
            <span class="settings-label">Highlight</span>
            <div class="theme-swatches" role="group" aria-label="Highlight color">
              ${HIGHLIGHT_THEMES.map(t => `
                <button
                  class="theme-swatch${this.st.highlightTheme === t.id ? ' theme-swatch-active' : ''}"
                  data-theme="${t.id}"
                  title="${t.label}"
                  aria-label="${t.label} highlight"
                  aria-pressed="${this.st.highlightTheme === t.id}"
                  style="--swatch:${t.swatch}">
                </button>
              `).join('')}
            </div>
          </div>

        </div>

        <div class="settings-section">
          <div class="settings-section-title">Shortcuts</div>
          <div id="spokn-shortcuts">
            ${navigator.userAgent.toLowerCase().includes('mac') ? `
            <div class="shortcut-row">
              <span class="shortcut-keys"><kbd>⌘</kbd><kbd>Shift</kbd><kbd>K</kbd></span>
              <span class="shortcut-desc">Play / Pause</span>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-keys"><kbd>⌘</kbd><kbd>Shift</kbd><kbd>0</kbd></span>
              <span class="shortcut-desc">Stop</span>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-keys"><kbd>⌘</kbd><kbd>Shift</kbd><kbd>8</kbd></span>
              <span class="shortcut-desc">Read selection</span>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-keys"><kbd>⌘</kbd><kbd>Shift</kbd><kbd>U</kbd></span>
              <span class="shortcut-desc">Open Reader</span>
            </div>
            ` : `
            <div class="shortcut-row">
              <span class="shortcut-keys"><kbd>Alt</kbd><kbd>Shift</kbd><kbd>K</kbd></span>
              <span class="shortcut-desc">Play / Pause</span>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-keys"><kbd>Alt</kbd><kbd>Shift</kbd><kbd>0</kbd></span>
              <span class="shortcut-desc">Stop</span>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-keys"><kbd>Alt</kbd><kbd>Shift</kbd><kbd>8</kbd></span>
              <span class="shortcut-desc">Read selection</span>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-keys"><kbd>Alt</kbd><kbd>Shift</kbd><kbd>U</kbd></span>
              <span class="shortcut-desc">Open Reader</span>
            </div>
            `}
            <button id="spokn-shortcuts-link" class="shortcut-hint-link">Set shortcuts manually →</button>
          </div>
        </div>

        <div class="settings-section">
          <div id="spokn-kofi">
            <a href="${import.meta.env.VITE_KOFI_URL}" target="_blank" rel="noopener noreferrer" id="spokn-kofi-btn">
              <img src="${chrome.runtime.getURL('kofi.png')}" alt="Ko-fi" id="spokn-kofi-logo"/>
              Support me on Ko-fi
            </a>
          </div>
          <button id="spokn-share-btn" title="Share Spokn with friends">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
            Share Spokn
          </button>
          <div id="spokn-version">
            ${import.meta.env.VITE_APP_NAME} v${import.meta.env.VITE_APP_VERSION}
            &nbsp;·&nbsp;
            <a id="spokn-github-link" href="https://github.com/adham618/Spokn" target="_blank" rel="noopener noreferrer" title="View source on GitHub">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.477 2 2 6.477 2 12c0 4.418 2.865 8.166 6.839 9.489.5.092.682-.217.682-.482 0-.237-.009-.868-.013-1.703-2.782.604-3.369-1.342-3.369-1.342-.454-1.154-1.11-1.462-1.11-1.462-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.578 9.578 0 0 1 12 6.836a9.59 9.59 0 0 1 2.504.337c1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.202 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.744 0 .267.18.579.688.481C19.138 20.163 22 16.418 22 12c0-5.523-4.477-10-10-10z"/></svg>
              GitHub
            </a>
          </div>
          <button id="spokn-reset-btn" title="Reset all settings to defaults">Reset to defaults</button>
        </div>

      </div>

      <div id="spokn-pill-wrap">
        <div id="spokn-tooltip" aria-live="polite"></div>
        <button id="spokn-close" aria-label="Close Spokn" title="Close">
          ${ICONS.close}
        </button>

        <div id="spokn-pill" class="${this.settingsOpen ? 'settings-open' : ''}${(isPlaying || this.st.status === 'paused') ? ' is-active' : ''}">

          <div id="spokn-toolbar">
            <div id="spokn-drag" title="Drag to move" aria-hidden="true">${ICONS.grip}</div>

            <button id="spokn-playpause" class="btn btn-play"
              aria-label="${isPlaying ? 'Pause' : 'Play'}"
              title="${isPlaying ? 'Pause' : 'Play'}">
              ${isPlaying ? ICONS.pause : ICONS.play}
            </button>

            <!-- Feature: sleep timer badge — compact mm:ss -->
            <span id="spokn-sleep-timer-display" class="sleep-timer-badge"
              style="display:${this.st.sleepTimerEndsAt > 0 ? 'flex' : 'none'}">
              ${this.st.sleepTimerEndsAt > 0
                ? (() => {
                    const left = Math.max(0, this.st.sleepTimerEndsAt - Date.now());
                    const m = Math.floor(left / 60000);
                    const s = Math.floor((left % 60000) / 1000);
                    return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
                  })()
                : ''}
            </span>

            <div id="spokn-settings-divider"></div>

            <button id="spokn-settings-toggle"
              class="btn${this.settingsOpen ? ' btn-active' : ''}"
              aria-label="Settings" title="Settings"
              aria-expanded="${this.settingsOpen}">
              ${ICONS.settings}
            </button>

            <!-- Expand/collapse toggle — always at bottom above expanded items -->
            <button id="spokn-expand-toggle" class="btn btn-expand"
              aria-label="${this.pillExpanded ? 'Collapse' : 'Expand'}"
              title="${this.pillExpanded ? 'Collapse' : 'Show more controls'}">
              ${this.pillExpanded ? ICONS.chevronUp : ICONS.chevronDown}
            </button>

            <!-- Expanded section: reader buttons only — always stable, never pushed by skip -->
            <div id="spokn-expanded-section" class="expanded-section${this.pillExpanded ? ' expanded-section-open' : ''}">
              <button id="spokn-reader-btn" class="btn btn-reader"
                aria-label="Open in Reader" title="Open Reader">
                ${ICONS.bookOpen}
              </button>
              <button id="spokn-send-to-reader-btn" class="btn btn-send-to-reader"
                aria-label="Send page to Reader" title="Extract this page and send to Reader">
                ${ICONS.sendToReader}
              </button>
            </div>

          </div>
        </div>
      </div>
    `;
  }

  // ─── Listeners ───────────────────────────────────────────────────────────────

  private attachListeners(): void {
    const s = this.shadow!;

    s.getElementById('spokn-playpause')?.addEventListener('click', () => {
      if (this.st.status === 'playing')     this.cb.onPause();
      else if (this.st.status === 'paused') this.cb.onResume();
      else                                  this.cb.onPlay(this.st.mode);
    });

    s.getElementById('spokn-settings-toggle')?.addEventListener('click', () => {
      const panel = s.getElementById('spokn-settings');
      const pill  = s.getElementById('spokn-pill');
      const btn   = s.getElementById('spokn-settings-toggle');

      if (this.settingsOpen) {
        // Animate out, then hide
        panel?.classList.add('closing');
        panel?.addEventListener('animationend', () => {
          panel.classList.remove('closing', 'open');
        }, { once: true });
        this.settingsOpen = false;
        pill?.classList.remove('settings-open');
        btn?.setAttribute('aria-expanded', 'false');
        btn?.classList.remove('btn-active');
      } else {
        this.settingsOpen = true;
        panel?.classList.remove('closing');
        panel?.classList.add('open');
        pill?.classList.add('settings-open');
        btn?.setAttribute('aria-expanded', 'true');
        btn?.classList.add('btn-active');

        // Reposition the settings panel so it stays within the viewport.
        if (panel && this.host) {
          panel.style.top = '';
          panel.style.bottom = '';
          panel.style.transform = '';
          requestAnimationFrame(() => {
            const hostRect = this.host!.getBoundingClientRect();
            const panelH   = panel.offsetHeight;
            const vh       = window.innerHeight;
            const vw       = window.innerWidth;
            const PADDING  = 8;

            // Open to the right if toolbar is in the left half of the screen,
            // otherwise open to the left (default).
            const toolbarCenterX = hostRect.left + hostRect.width / 2;
            if (toolbarCenterX < vw / 2) {
              panel.style.right = '';
              panel.style.left  = 'calc(100% + 10px)';
            } else {
              panel.style.left  = '';
              panel.style.right = 'calc(100% + 10px)';
            }

            let top = hostRect.top + (hostRect.height / 2) - (panelH / 2);
            top = Math.max(PADDING, Math.min(top, vh - panelH - PADDING));
            panel.style.top = `${top - hostRect.top}px`;
            panel.style.transform = 'none';
          });
        }
      }
    });

    s.getElementById('spokn-close')?.addEventListener('click', () => {
      this.cb.onClose();
    });

    // Reader page button
    s.getElementById('spokn-reader-btn')?.addEventListener('click', () => {
      this.cb.onOpenReaderPage();
    });

    // Send page to reader button
    s.getElementById('spokn-send-to-reader-btn')?.addEventListener('click', () => {
      this.cb.onSendToReader();
    });

    // Expand / collapse toggle
    s.getElementById('spokn-expand-toggle')?.addEventListener('click', () => {
      this.pillExpanded = !this.pillExpanded;
      const section = s.getElementById('spokn-expanded-section');
      const btn     = s.getElementById('spokn-expand-toggle');
      section?.classList.toggle('expanded-section-open', this.pillExpanded);
      if (btn) {
        btn.innerHTML     = this.pillExpanded ? ICONS.chevronUp : ICONS.chevronDown;
        btn.setAttribute('aria-label', this.pillExpanded ? 'Collapse' : 'Expand');
        btn.setAttribute('title',      this.pillExpanded ? 'Collapse' : 'Show more controls');
      }
    });

    s.querySelectorAll('.mode-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const m = (e.currentTarget as HTMLElement).dataset.mode as 'selection' | 'page' | 'click';
        this.st.mode = m;
        s.querySelectorAll('.mode-btn').forEach(b => {
          const active = (b as HTMLElement).dataset.mode === m;
          b.classList.toggle('mode-btn-active', active);
          b.setAttribute('aria-pressed', String(active));
          // click mode gets extra styling class
          if ((b as HTMLElement).dataset.mode === 'click') {
            b.classList.toggle('mode-btn-click', active);
          }
        });
        // Update pill click-mode indicator
        const pill = s.getElementById('spokn-pill');
        pill?.classList.toggle('click-mode-active', m === 'click');
        this.cb.onModeChange(m);
      });
    });

    // ── Voice picker tabs ────────────────────────────────────────────────────
    s.getElementById('vp-tab-all')?.addEventListener('click', () => this.setVoiceTab('all'));
    s.getElementById('vp-tab-favs')?.addEventListener('click', () => this.setVoiceTab('favs'));

    // Search
    const vpSearch = s.getElementById('vp-search') as HTMLInputElement | null;
    const vpClear  = s.getElementById('vp-search-clear') as HTMLButtonElement | null;
    vpSearch?.addEventListener('input', () => {
      if (vpClear) vpClear.style.display = vpSearch.value ? 'flex' : 'none';
      this.renderVoiceList();
    });
    vpClear?.addEventListener('click', () => {
      if (vpSearch) vpSearch.value = '';
      if (vpClear) vpClear.style.display = 'none';
      this.renderVoiceList();
      vpSearch?.focus();
    });

    // Theme swatches
    s.querySelectorAll('.theme-swatch').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const themeId = (e.currentTarget as HTMLElement).dataset.theme!;
        this.st.highlightTheme = themeId;
        s.querySelectorAll('.theme-swatch').forEach(b => {
          const active = (b as HTMLElement).dataset.theme === themeId;
          b.classList.toggle('theme-swatch-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        this.cb.onThemeChange(themeId);
      });
    });

    s.getElementById('spokn-reset-btn')?.addEventListener('click', () => {
      if (window.confirm('Reset all settings to defaults?')) {
        this.st.aiVoicesDismissed = false;
        this.st.aiDownloadCardDismissed = false;
        this.st.aiVoicesCollapsed = true;
        this.saveAIVoicesDismissed(false);
        this.saveAIDownloadCardDismissed(false);
        this.saveAIVoicesCollapsed(true);
        this.cb.onReset();
      }
    });

    // AI voices banner close button
    s.querySelector<HTMLButtonElement>('.ai-voices-banner-close')?.addEventListener('click', async () => {
      this.st.aiVoicesDismissed = true;
      this.saveAIVoicesDismissed(true);
      s.getElementById('ai-voices-banner-wrapper')?.remove();
    });

    s.getElementById('spokn-share-btn')?.addEventListener('click', () => {
      const storeUrl = import.meta.env.VITE_STORE_URL as string ?? 'https://chromewebstore.google.com/detail/jhckonkklkogobamhhdjajalbnblcoja?utm_source=spokn_extension';
      const shareText = `I've been using Spokn to listen to any webpage or document — 100% offline, no sign-up. Check it out:`;
      const showTip = (msg: string) => {
        const tip = this.shadow?.getElementById('spokn-tooltip') as HTMLElement | null;
        if (!tip) return;
        tip.textContent = msg;
        tip.classList.add('visible');
        setTimeout(() => tip.classList.remove('visible'), 2200);
      };
      if (navigator.share) {
        navigator.share({ title: 'Spokn — Offline Text to Speech', text: shareText, url: storeUrl }).catch(() => {});
      } else {
        navigator.clipboard.writeText(`${shareText}\n${storeUrl}`)
          .then(() => showTip('Link copied!'))
          .catch(() => showTip('Copy failed'));
      }
    });

    this.attachSlider('spokn-speed-slider', 0.5, 3.0, (v) => {
      const r = Math.round(v * 10) / 10;
      this.st.rate = r;
      const el  = s.getElementById('spokn-speed-slider');
      const val = el?.closest('.settings-row')?.querySelector('.slider-val') as HTMLElement | null;
      if (val) val.textContent = `${r.toFixed(1)}x`;
      // Sync preset buttons
      s.querySelectorAll<HTMLButtonElement>('.speed-preset-btn').forEach(btn => {
        const p = parseFloat(btn.dataset.preset ?? '0');
        const active = Math.abs(r - p) < 0.01;
        btn.classList.toggle('speed-preset-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    });
    const speedEl = s.getElementById('spokn-speed-slider') as HTMLInputElement | null;
    if (speedEl) {
      speedEl.addEventListener('change', () => {
        const r = Math.round(parseFloat(speedEl.value) * 10) / 10;
        this.cb.onSpeedChange(r);
      });
    }

    // Speed preset buttons
    s.querySelectorAll<HTMLButtonElement>('.speed-preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = parseFloat(btn.dataset.preset ?? '1');
        const r = Math.round(p * 10) / 10;
        this.st.rate = r;
        // Update slider
        const sliderEl = s.getElementById('spokn-speed-slider') as HTMLInputElement | null;
        if (sliderEl) {
          sliderEl.value = String(r);
          this.syncSliderFill('spokn-speed-slider', r, 0.5, 3.0);
        }
        // Update value label
        const val = s.querySelector<HTMLElement>('#spokn-speed-slider')?.closest('.settings-row')?.querySelector('.slider-val') as HTMLElement | null;
        if (val) val.textContent = `${r.toFixed(1)}x`;
        // Update preset active states
        s.querySelectorAll<HTMLButtonElement>('.speed-preset-btn').forEach(b => {
          const bp = parseFloat(b.dataset.preset ?? '0');
          const active = Math.abs(r - bp) < 0.01;
          b.classList.toggle('speed-preset-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        this.cb.onSpeedChange(r);
      });
    });

    this.attachSlider('spokn-pitch-slider', 0.5, 2.0, (v) => {
      const p = Math.round(v * 10) / 10;
      this.st.pitch = p;
      const el  = s.getElementById('spokn-pitch-slider');
      const val = el?.closest('.settings-row')?.querySelector('.slider-val') as HTMLElement | null;
      if (val) val.textContent = p.toFixed(1);
    });
    const pitchEl = s.getElementById('spokn-pitch-slider') as HTMLInputElement | null;
    if (pitchEl) {
      pitchEl.addEventListener('change', () => {
        const p = Math.round(parseFloat(pitchEl.value) * 10) / 10;
        this.cb.onPitchChange(p);
      });
    }

    this.attachSlider('spokn-vol-slider', 0, 1, (v) => {
      const vol = Math.round(v * 100) / 100;
      this.st.volume = vol;
      const el  = s.getElementById('spokn-vol-slider');
      const val = el?.closest('.settings-row')?.querySelector('.slider-val') as HTMLElement | null;
      if (val) val.textContent = `${Math.round(vol * 100)}%`;
      // Update label on every drag, but only fire onVolumeChange on release
      // (change event) to avoid hammering the macOS TTS engine with rapid
      // cancel()+speak() cycles while the user is still dragging.
    });
    const volEl = s.getElementById('spokn-vol-slider') as HTMLInputElement | null;
    if (volEl) {
      volEl.addEventListener('change', () => {
        const vol = Math.round(parseFloat(volEl.value) * 100) / 100;
        this.cb.onVolumeChange(vol);
      });
    }

    // ── +/- buttons for all three sliders ───────────────────────────────────
    s.querySelectorAll<HTMLButtonElement>('.slider-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const sliderId = btn.dataset.slider!;
        const dir      = parseInt(btn.dataset.dir ?? '1', 10);
        const el       = s.getElementById(sliderId) as HTMLInputElement | null;
        if (!el) return;

        const min  = parseFloat(el.min);
        const max  = parseFloat(el.max);
        const step = parseFloat(el.step);
        const cur  = parseFloat(el.value);
        const next = Math.min(max, Math.max(min, Math.round((cur + dir * step) * 1000) / 1000));
        el.value   = String(next);

        // Update fill gradient
        const pct = ((next - min) / (max - min)) * 100;
        el.style.setProperty('--fill', `${pct}%`);

        // Update value label
        const valSpan = btn.closest('.settings-row')?.querySelector('.slider-val') as HTMLElement | null;
        if (valSpan) {
          if (sliderId === 'spokn-vol-slider') {
            valSpan.textContent = `${Math.round(next * 100)}%`;
          } else if (sliderId === 'spokn-speed-slider') {
            valSpan.textContent = `${next.toFixed(1)}x`;
          } else {
            valSpan.textContent = next.toFixed(1);
          }
        }

        // Update internal state and fire the same callback as slider release
        if (sliderId === 'spokn-speed-slider') {
          const r = Math.round(next * 10) / 10;
          this.st.rate = r;
          this.cb.onSpeedChange(r);
        } else if (sliderId === 'spokn-pitch-slider') {
          const p = Math.round(next * 10) / 10;
          this.st.pitch = p;
          this.cb.onPitchChange(p);
        } else if (sliderId === 'spokn-vol-slider') {
          const vol = Math.round(next * 100) / 100;
          this.st.volume = vol;
          this.cb.onVolumeChange(vol);
        }
      });
    });

    s.getElementById('spokn-shortcuts-link')?.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'OPEN_SHORTCUTS_PAGE' });
    });

    // Feature: skip sentence buttons
    s.getElementById('spokn-skip-prev')?.addEventListener('click', () => {
      this.cb.onSkipSentence('prev');
    });
    s.getElementById('spokn-skip-next')?.addEventListener('click', () => {
      this.cb.onSkipSentence('next');
    });

    // Feature: auto-scroll toggle
    s.getElementById('spokn-autoscroll-toggle')?.addEventListener('change', (e) => {
      const enabled = (e.target as HTMLInputElement).checked;
      this.st.autoScroll = enabled;
      this.cb.onAutoScrollToggle(enabled);
    });

    // Feature: per-site settings — wire button on first render
    if (this.st.siteDomain) {
      const wrap = s.querySelector<HTMLElement>('.site-settings-wrap');
      if (wrap) this.renderSiteBtn(wrap);
    }

    // Feature: sleep timer preset buttons
    s.querySelectorAll<HTMLButtonElement>('.sleep-preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const m = parseInt(btn.dataset.sleep ?? '0', 10);
        this.st.sleepTimerMinutes = m;
        s.querySelectorAll<HTMLButtonElement>('.sleep-preset-btn').forEach(b => {
          const active = parseInt(b.dataset.sleep ?? '-1', 10) === m;
          b.classList.toggle('sleep-preset-active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        this.cb.onSleepTimerChange(m);
      });
    });

    s.getElementById('spokn-drag')?.addEventListener('mousedown', (e: Event) => {
      const me = e as MouseEvent;
      me.preventDefault();
      this.dragging = true;
      const rect = this.host!.getBoundingClientRect();
      // position:fixed uses viewport coords — no scroll offset needed
      if (this.posX === null) {
        this.posX = rect.left;
        this.posY = rect.top;
        Object.assign(this.host!.style, {
          left: `${this.posX}px`, top: `${this.posY}px`,
          right: 'auto', transform: 'none',
        });
      }
      this.dragDx = me.clientX - rect.left;
      this.dragDy = me.clientY - rect.top;
      this.host!.style.cursor = 'grabbing';
    });
  }

  private attachSlider(id: string, min: number, max: number, onChange: (v: number) => void): void {
    const el = this.shadow?.getElementById(id) as HTMLInputElement | null;
    if (!el) return;
    el.addEventListener('input', () => {
      const v = parseFloat(el.value);
      onChange(v);
      this.syncSliderFill(id, v, min, max);
    });
  }

  // ─── Voices ──────────────────────────────────────────────────────────────────

  private langNames = new Intl.DisplayNames([navigator.language, 'en'], { type: 'language' });
  private allVoices: SpeechSynthesisVoice[] = [];
  private activeVoiceTab: 'all' | 'favs' = 'all';

  private getLangLabel(tag: string): string {
    try { return this.langNames.of(tag) ?? tag; } catch { return tag; }
  }

  private getQuery(): string {
    const el = this.shadow?.getElementById('vp-search') as HTMLInputElement | null;
    return el?.value.trim().toLowerCase() ?? '';
  }

  private setVoiceTab(tab: 'all' | 'favs'): void {
    this.activeVoiceTab = tab;
    const s = this.shadow!;
    const tabAll  = s.getElementById('vp-tab-all');
    const tabFavs = s.getElementById('vp-tab-favs');
    const panelAll  = s.getElementById('vp-panel-all');
    const panelFavs = s.getElementById('vp-panel-favs');
    const isAll = tab === 'all';
    tabAll?.classList.toggle('vp-tab-active', isAll);
    tabFavs?.classList.toggle('vp-tab-active', !isAll);
    tabAll?.setAttribute('aria-selected', String(isAll));
    tabFavs?.setAttribute('aria-selected', String(!isAll));
    if (panelAll)  panelAll.style.display  = isAll  ? 'block' : 'none';
    if (panelFavs) panelFavs.style.display = !isAll ? 'block' : 'none';
    this.renderVoiceList();
  }

  /** Render (or re-render) the active tab's voice list. */
  private renderVoiceList(): void {
    const s = this.shadow;
    // Allow rendering even if system voices are empty — neural voices are always available.
    if (!s) return;

    const q    = this.getQuery();
    const favs = this.st.favoriteVoices ?? [];

    const matched = q
      ? this.allVoices.filter(v =>
          v.name.toLowerCase().includes(q) ||
          v.lang.toLowerCase().includes(q) ||
          this.getLangLabel(v.lang).toLowerCase().includes(q)
        )
      : this.allVoices;

    // Update fav badge count
    const countEl = s.getElementById('vp-fav-count');
    if (countEl) countEl.textContent = favs.length > 0 ? ` (${favs.length})` : '';

    if (this.activeVoiceTab === 'all') {
      this.renderListAll(s, matched, favs, q);
    } else {
      this.renderListFavs(s, matched, favs, q);
    }

    this.updateSelectedMeta();
  }

  private renderListAll(
    s: ShadowRoot,
    matched: SpeechSynthesisVoice[],
    favs: string[],
    query: string,
  ): void {
    const container = s.getElementById('vp-list-all');
    if (!container) return;
    container.innerHTML = '';

    // ── Neural voices section (always at the top) ───────────────────────────
    const neuralMatched = query
      ? ALL_NEURAL_VOICES.filter(v =>
          v.name.toLowerCase().includes(query) ||
          v.langLabel.toLowerCase().includes(query) ||
          v.lang.toLowerCase().includes(query)
        )
      : ALL_NEURAL_VOICES;

    if (neuralMatched.length > 0) {
      if (!this.aiModelReady) {
        // Don't render download card if dismissed
        if (!this.st.aiDownloadCardDismissed) {
          container.appendChild(this.buildDownloadCard());
        }
      } else {
        // ── Voices revealed after download ────────────────────────────────────
        // Neural header with collapse button
        const neuralHdr = document.createElement('div');
        neuralHdr.className = 'vp-group-header vp-group-header-neural';

        const headerContent = document.createElement('div');
        headerContent.style.display = 'flex';
        headerContent.style.alignItems = 'center';
        headerContent.style.gap = '6px';
        headerContent.style.flex = '1';
        headerContent.style.cursor = 'pointer';
        headerContent.style.userSelect = 'none';

        const title = document.createElement('span');
        title.textContent = '✦ AI Voices';
        headerContent.appendChild(title);

        const badge = document.createElement('span');
        badge.className = 'vp-neural-badge';
        badge.textContent = 'Offline · AI';
        headerContent.appendChild(badge);

        const collapseBtn = document.createElement('button');
        collapseBtn.className = 'vp-collapse-btn';
        collapseBtn.innerHTML = this.st.aiVoicesCollapsed ? ICONS.chevronDown : ICONS.chevronUp;
        collapseBtn.setAttribute('aria-label', this.st.aiVoicesCollapsed ? 'Expand AI voices' : 'Collapse AI voices');
        collapseBtn.setAttribute('title', this.st.aiVoicesCollapsed ? 'Expand' : 'Collapse');
        collapseBtn.style.marginLeft = 'auto';

        neuralHdr.appendChild(headerContent);
        neuralHdr.appendChild(collapseBtn);

        collapseBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.st.aiVoicesCollapsed = !this.st.aiVoicesCollapsed;
          this.saveAIVoicesCollapsed(this.st.aiVoicesCollapsed);
          this.renderVoiceList();
        });

        headerContent.addEventListener('click', (e) => {
          e.stopPropagation();
          this.st.aiVoicesCollapsed = !this.st.aiVoicesCollapsed;
          this.saveAIVoicesCollapsed(this.st.aiVoicesCollapsed);
          this.renderVoiceList();
        });

        container.appendChild(neuralHdr);

        // Render neural voices only if not collapsed
        if (!this.st.aiVoicesCollapsed) {
          const neuralGroups = new Map<string, NeuralVoice[]>();
          for (const v of neuralMatched) {
            if (!neuralGroups.has(v.langLabel)) neuralGroups.set(v.langLabel, []);
            neuralGroups.get(v.langLabel)!.push(v);
          }
          for (const [label, voices] of neuralGroups) {
            const subHdr = document.createElement('div');
            subHdr.className = 'vp-group-subheader';
            subHdr.textContent = label;
            container.appendChild(subHdr);
            for (const v of voices) {
              container.appendChild(this.neuralVoiceRow(v, favs));
            }
          }
        }
      }
    }

    // ── System voices section ───────────────────────────────────────────────
    if (matched.length === 0 && neuralMatched.length === 0) {
      container.appendChild(this.emptyState(query ? `No voices match "${query}"` : 'No voices available'));
      return;
    }

    if (matched.length > 0) {
      const sysHdr = document.createElement('div');
      sysHdr.className = 'vp-group-header';
      sysHdr.textContent = 'System Voices';
      container.appendChild(sysHdr);
      // Group by language, sort by display label
      const groups = new Map<string, SpeechSynthesisVoice[]>();
      for (const v of matched) {
        const tag = v.lang || 'Unknown';
        if (!groups.has(tag)) groups.set(tag, []);
        groups.get(tag)!.push(v);
      }
      Array.from(groups.entries())
        .sort(([a], [b]) => this.getLangLabel(a).localeCompare(this.getLangLabel(b)))
        .forEach(([tag, voices]) => {
          const hdr = document.createElement('div');
          hdr.className = 'vp-group-subheader';
          hdr.textContent = this.getLangLabel(tag);
          container.appendChild(hdr);
          for (const v of voices) {
            container.appendChild(this.voiceRow(v, favs));
          }
        });
    }
  }

  private renderListFavs(
    s: ShadowRoot,
    matched: SpeechSynthesisVoice[],
    favs: string[],
    query: string,
  ): void {
    const container = s.getElementById('vp-list-favs');
    if (!container) return;
    container.innerHTML = '';

    // Neural favorites
    const neuralFavs = ALL_NEURAL_VOICES.filter(v => {
      if (!favs.includes(v.id)) return false;
      if (!query) return true;
      return v.name.toLowerCase().includes(query) || v.langLabel.toLowerCase().includes(query);
    });

    // System favorites
    const favMatched = matched.filter(v => favs.includes(v.name));

    if (neuralFavs.length === 0 && favMatched.length === 0) {
      const msg = query
        ? `No favorites match "${query}"`
        : 'No favorites yet — star a voice on the All tab';
      container.appendChild(this.emptyState(msg));
      return;
    }

    for (const v of neuralFavs) {
      container.appendChild(this.neuralVoiceRow(v, favs));
    }
    for (const v of favMatched) {
      container.appendChild(this.voiceRow(v, favs));
    }
  }

  /** Build a single voice row element. */
  private voiceRow(v: SpeechSynthesisVoice, favs: string[]): HTMLElement {
    const isSel = v.name === this.st.voiceName;
    const isFav = favs.includes(v.name);

    const row = document.createElement('div');
    row.className = 'vp-row' + (isSel ? ' vp-row-selected' : '');
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(isSel));
    row.dataset.voice = v.name;

    // Name + badge
    const info = document.createElement('div');
    info.className = 'vp-row-info';

    const name = document.createElement('span');
    name.className = 'vp-row-name';
    name.textContent = v.name;
    info.appendChild(name);

    if (!v.localService) {
      const badge = document.createElement('span');
      badge.className = 'vp-badge-cloud';
      badge.textContent = '☁';
      badge.title = 'Network voice';
      info.appendChild(badge);
    }

    // Preview button
    const preview = document.createElement('button');
    preview.className = 'vp-preview-btn';
    preview.textContent = '▶';
    preview.setAttribute('aria-label', 'Preview voice');
    preview.title = 'Preview this voice';
    preview.dataset.previewId = v.name;

    // Star button
    const star = document.createElement('button');
    star.className = 'vp-star' + (isFav ? ' vp-star-active' : '');
    star.textContent = isFav ? '★' : '☆';
    star.setAttribute('aria-label', isFav ? `Unpin ${v.name}` : `Pin ${v.name}`);
    star.title = isFav ? 'Remove from favorites' : 'Add to favorites';
    star.dataset.voiceStar = v.name;

    row.appendChild(info);
    row.appendChild(preview);
    row.appendChild(star);

    // Click row → select voice
    row.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.dataset.voiceStar || t.dataset.previewId) return;
      this.selectVoice(v.name);
    });

    // Click preview → preview/stop
    preview.addEventListener('click', (e) => {
      e.stopPropagation();
      const isActive = this.previewingVoiceId === v.name;
      this.cb.onVoicePreview(isActive ? null : v.name);
    });

    // Click star → toggle favorite
    star.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleFavorite(v.name);
    });

    return row;
  }

  /** Build a voice row for a Kokoro neural voice. */
  private neuralVoiceRow(v: NeuralVoice, favs: string[]): HTMLElement {
    const isSel = v.id === this.st.voiceName;
    const isFav = favs.includes(v.id);

    const row = document.createElement('div');
    row.className = 'vp-row vp-row-neural' + (isSel ? ' vp-row-selected' : '');
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(isSel));
    row.dataset.voice = v.id;

    const info = document.createElement('div');
    info.className = 'vp-row-info';

    const name = document.createElement('span');
    name.className = 'vp-row-name';
    name.textContent = v.name;
    info.appendChild(name);

    // Engine badge
    const engineBadge = document.createElement('span');
    engineBadge.className = 'vp-badge-neural';
    engineBadge.textContent = 'Kokoro';
    engineBadge.title = 'High-quality English neural voice (Kokoro-82M)';
    info.appendChild(engineBadge);

    // Grade badge (only show A)
    if (v.grade === 'A') {
      const grade = document.createElement('span');
      grade.className = 'vp-badge-grade';
      grade.textContent = '★';
      grade.title = 'Top-rated voice';
      info.appendChild(grade);
    }

    const engine = v.engine;
    const isReady = getEngineState(engine) === 'ready';

    // If not downloaded — show Download button, disable row selection
    if (!isReady) {
      const dlBtn = document.createElement('button');
      dlBtn.className = 'vp-download-btn';
      dlBtn.textContent = '↓ Download';
      dlBtn.title = 'Download AI voices (one-time)';
      dlBtn.dataset.downloadEngine = engine;

      row.appendChild(info);
      row.appendChild(dlBtn);

      row.addEventListener('click', (e) => {
        const t = e.target as HTMLElement;
        if (t.dataset.downloadEngine) return;
        // Don't allow selection until downloaded
        this.showToast('Download AI voices first');
      });

      dlBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        dlBtn.disabled = true;
        dlBtn.textContent = 'Downloading…';
        downloadEngine(engine, (p: { status: 'downloading'|'ready'; percent: number; label: string; totalMB?: number }) => {
          if (p.status === 'downloading') {
            const mb = p.totalMB ? ` / ${p.totalMB} MB` : '';
            dlBtn.textContent = `${p.percent}%${mb}`;
          } else {
            // Ready — re-render the voice list so download button is replaced
            this.renderVoiceList();
          }
        });
      });

      return row;
    }

    // Downloaded — show preview + star buttons normally
    // Preview button
    const preview = document.createElement('button');
    preview.className = 'vp-preview-btn';
    preview.textContent = '▶';
    preview.setAttribute('aria-label', 'Preview voice');
    preview.title = 'Preview this voice';
    preview.dataset.previewId = v.id;

    // Star / favourite button
    const star = document.createElement('button');
    star.className = 'vp-star' + (isFav ? ' vp-star-active' : '');
    star.textContent = isFav ? '★' : '☆';
    star.setAttribute('aria-label', isFav ? `Unpin ${v.name}` : `Pin ${v.name}`);
    star.title = isFav ? 'Remove from favorites' : 'Add to favorites';
    star.dataset.voiceStar = v.id;

    row.appendChild(info);
    row.appendChild(preview);
    row.appendChild(star);

    row.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.dataset.voiceStar || t.dataset.previewId) return;
      this.selectVoice(v.id);
    });

    preview.addEventListener('click', (e) => {
      e.stopPropagation();
      const isActive = this.previewingVoiceId === v.id;
      this.cb.onVoicePreview(isActive ? null : v.id);
    });

    star.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleFavorite(v.id);
    });

    return row;
  }

  private buildDownloadCard(): HTMLElement {
    const card = document.createElement('div');
    card.className = 'vp-ai-card';

    card.innerHTML = `
      <div class="vp-ai-card-header">
        <span class="vp-ai-card-icon">✦</span>
        <span class="vp-ai-card-title">AI Voices</span>
        <span class="vp-neural-badge">Offline · AI</span>
        <button class="vp-ai-card-close" aria-label="Dismiss AI voices" title="Dismiss">✕</button>
      </div>
      <p class="vp-ai-card-desc">
        13 high-quality neural voices that run entirely on your device.
        One-time download — works offline forever after.
      </p>
      <button class="vp-ai-dl-btn" id="vp-ai-dl-btn">
        Download AI Voices
      </button>
      <div class="vp-ai-progress" id="vp-ai-progress" style="display:none">
        <div class="vp-ai-progress-bar-wrap">
          <div class="vp-ai-progress-fill" id="vp-ai-progress-fill"></div>
        </div>
        <span class="vp-ai-progress-label" id="vp-ai-progress-label">Starting…</span>
      </div>
    `;

    const closeBtn  = card.querySelector<HTMLButtonElement>('.vp-ai-card-close')!;
    const btn      = card.querySelector<HTMLButtonElement>('#vp-ai-dl-btn')!;
    const progress = card.querySelector<HTMLElement>('#vp-ai-progress')!;
    const fill     = card.querySelector<HTMLElement>('#vp-ai-progress-fill')!;
    const label    = card.querySelector<HTMLElement>('#vp-ai-progress-label')!;

    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.st.aiDownloadCardDismissed = true;
      this.saveAIDownloadCardDismissed(true);
      this.renderVoiceList();
      this.showToast('AI download card dismissed — reset to show again');
    });

    btn.addEventListener('click', () => {
      btn.style.display = 'none';
      progress.style.display = 'block';

      downloadEngine('kokoro', (p: { status: 'downloading'|'ready'; percent: number; label: string; totalMB?: number }) => {
        if (p.status === 'downloading') {
          const pct   = p.percent;
          const mbStr = p.totalMB ? ` of ${p.totalMB} MB` : '';
          fill.style.width   = `${pct}%`;
          label.textContent  = `${pct}%${mbStr}`;
        } else {
          // ready — aiModelReady will be set, voice list will re-render
          fill.style.width  = '100%';
          label.textContent = 'Done!';
        }
      });
    });

    return card;
  }

  private emptyState(msg: string): HTMLElement {
    const el = document.createElement('div');
    el.className = 'vp-empty';
    el.textContent = msg;
    return el;
  }

  private selectVoice(name: string): void {
    this.st.voiceName = name;
    this.cb.onVoiceChange(name);
    // Update selected styling on all rows without full re-render
    this.shadow?.querySelectorAll<HTMLElement>('.vp-row').forEach(r => {
      const active = r.dataset.voice === name;
      r.classList.toggle('vp-row-selected', active);
      r.setAttribute('aria-selected', String(active));
    });
    this.updateSelectedMeta();
    // Scroll selected row into view
    const sel = this.shadow?.querySelector<HTMLElement>('.vp-row-selected');
    sel?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  private toggleFavorite(name: string): void {
    const favs = this.st.favoriteVoices ?? [];
    const isFav = favs.includes(name);
    const next = isFav ? favs.filter(n => n !== name) : [...favs, name];
    this.st.favoriteVoices = next;
    this.cb.onFavoritesChange(next);
    // Re-render current tab to reflect change
    this.renderVoiceList();
    // If we're on the favs tab and just unpinned the last one, no need to switch
  }

  private updateSelectedMeta(): void {
    const s = this.shadow;
    if (!s) return;

    const nameEl = s.getElementById('vp-selected-name');
    const langEl = s.getElementById('vp-selected-lang');

    // Check neural voices first
    if (isNeuralVoiceId(this.st.voiceName)) {
      const nv = ALL_NEURAL_VOICES.find(v => v.id === this.st.voiceName);
      if (nameEl) nameEl.textContent = nv ? nv.name : this.st.voiceName;
      if (langEl) langEl.textContent = nv ? `${nv.langLabel} · Neural ✦` : '';
      return;
    }

    const voice = this.allVoices.find(v => v.name === this.st.voiceName);
    if (nameEl) nameEl.textContent = voice ? voice.name : '';
    if (langEl) langEl.textContent = voice
      ? this.getLangLabel(voice.lang) + (voice.localService ? '' : ' · Network ☁')
      : '';
  }

  private populateVoices(): void {
    const doPopulate = () => {
      const all = speechSynthesis.getVoices();
      if (all.length === 0) return;

      const seen = new Set<string>();
      this.allVoices = all.filter(v => {
        if (seen.has(v.name)) return false;
        seen.add(v.name);
        return true;
      });

      // Sync this.st.voiceName with whatever the content script has now.
      const liveVoice = this.cb.getVoiceName?.() ?? this.st.voiceName;

      // Neural voice IDs are always "available" — they just need a model download
      const isAvailableVoice = (name: string) =>
        isNeuralVoiceId(name) || this.allVoices.some(v => v.name === name);

      if (liveVoice && isAvailableVoice(liveVoice)) {
        this.st.voiceName = liveVoice;
      } else if (!liveVoice) {
        const preferred =
          this.allVoices.find(v => v.lang.startsWith('en') && v.localService) ??
          this.allVoices.find(v => v.lang.startsWith('en')) ??
          this.allVoices[0];
        if (preferred) {
          this.st.voiceName = preferred.name;
          this.cb.onVoiceChange(preferred.name);
        }
      } else {
        this.st.voiceName = liveVoice;
      }

      this.renderVoiceList();
    };

    doPopulate();
    if (speechSynthesis.getVoices().length === 0) {
      speechSynthesis.addEventListener('voiceschanged', doPopulate, { once: true });
    }
  }

  // ─── Voice help link ─────────────────────────────────────────────────────────

  private setVoiceHelpLink(): void {
    const link = this.shadow?.getElementById('spokn-voice-help-link') as HTMLAnchorElement | null;
    if (!link) return;

    const ua = navigator.userAgent.toLowerCase();
    const os = ua.includes('mac') ? 'macOS' : ua.includes('win') ? 'Windows' : 'my device';

    const prompt = `How do I add more text-to-speech voices on ${os}? I'm using a Chrome extension called Spokn that reads web pages and documents aloud using the browser's built-in speech synthesis voices. I want more voice options to choose from. Please give me simple step-by-step instructions for a regular user, no code.`;
    link.href = `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`;
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.dragging || !this.host) return;

    // position:fixed uses viewport coords — no scroll offset
    const rawX = e.clientX - this.dragDx;
    const rawY = e.clientY - this.dragDy;

    const panel = this.shadow?.getElementById('spokn-panel');
    const w = panel?.offsetWidth  ?? 80;
    const h = panel?.offsetHeight ?? 80;

    const MARGIN = 8;
    this.posX = Math.max(0, Math.min(rawX, window.innerWidth  - w - MARGIN));
    this.posY = Math.max(0, Math.min(rawY, window.innerHeight - h - MARGIN));

    this.host.style.left = `${this.posX}px`;
    this.host.style.top  = `${this.posY}px`;
  }

  private onMouseUp(): void {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.host) this.host.style.cursor = '';
    // Persist position so it survives close/reopen
    if (this.posX !== null && this.posY !== null) {
      this.savePosition(this.posX, this.posY);
    }
  }

  private savePosition(x: number, y: number): void {
    try { localStorage.setItem(FloatingToolbar.POS_KEY, JSON.stringify({ x, y })); } catch { /* ignore */ }
  }

  private loadPosition(): { x: number; y: number } | null {
    try {
      const raw = localStorage.getItem(FloatingToolbar.POS_KEY);
      if (!raw) return null;
      const { x, y } = JSON.parse(raw);
      if (typeof x === 'number' && typeof y === 'number') return { x, y };
    } catch { /* ignore */ }
    return null;
  }

  private saveAIVoicesCollapsed(collapsed: boolean): void {
    try { localStorage.setItem(FloatingToolbar.AI_VOICES_COLLAPSED_KEY, String(collapsed)); } catch { /* ignore */ }
  }

  private loadAIVoicesCollapsed(): boolean {
    try {
      const val = localStorage.getItem(FloatingToolbar.AI_VOICES_COLLAPSED_KEY);
      return val === 'true';
    } catch { /* ignore */ }
    return true; // default: collapsed
  }

  private saveAIVoicesDismissed(dismissed: boolean): void {
    chrome.storage.sync.set({ aiVoicesDismissed: dismissed }).catch(() => {});
  }

  private saveAIDownloadCardDismissed(dismissed: boolean): void {
    chrome.storage.sync.set({ aiDownloadCardDismissed: dismissed }).catch(() => {});
  }

  // ─── Slider helpers ───────────────────────────────────────────────────────────

  private syncInput(id: string, value: number): void {
    const el = this.shadow?.getElementById(id) as HTMLInputElement | null;
    if (el) el.value = String(value);
  }

  private syncSliderFill(id: string, value: number, min: number, max: number): void {
    const el = this.shadow?.getElementById(id) as HTMLInputElement | null;
    if (!el) return;
    const pct = ((value - min) / (max - min)) * 100;
    el.style.setProperty('--fill', `${pct}%`);
  }

  private syncAllSliders(): void {
    this.syncSliderFill('spokn-speed-slider', this.st.rate,   0.5, 3.0);
    this.syncSliderFill('spokn-pitch-slider', this.st.pitch,  0.5, 2.0);
    this.syncSliderFill('spokn-vol-slider',   this.st.volume, 0,   1);
  }

  // ─── Time remaining ───────────────────────────────────────────────────────────

  private formatTimeRemaining(): string {
    const wordsLeft = Math.max(0, this.st.totalWords - this.st.wordIndex);
    if (wordsLeft === 0) return '';
    const minutes = wordsLeft / (AVG_WPM * this.st.rate);
    if (minutes < 1) return `< 1 min remaining`;
    return `~${Math.ceil(minutes)} min remaining`;
  }

  // ─── Sleep timer display ──────────────────────────────────────────────────────

  private clearSleepTick(): void {
    if (this.sleepTickInterval !== null) {
      clearInterval(this.sleepTickInterval);
      this.sleepTickInterval = null;
    }
  }

  private formatSleepTime(endsAt: number): string {
    const left = Math.max(0, endsAt - Date.now());
    const m = Math.floor(left / 60000);
    const s = Math.floor((left % 60000) / 1000);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  private updateSleepTimerDisplay(): void {
    const el = this.shadow?.getElementById('spokn-sleep-timer-display');
    if (!el) return;
    if (this.st.sleepTimerMinutes > 0 && this.st.sleepTimerEndsAt > 0) {
      el.textContent = this.formatSleepTime(this.st.sleepTimerEndsAt);
      el.style.display = 'flex';
      // Only tick when playing — badge shows frozen time when paused/stopped
      const isPlaying = this.st.status === 'playing';
      if (isPlaying && this.sleepTickInterval === null) {
        this.sleepTickInterval = setInterval(() => {
          const badge = this.shadow?.getElementById('spokn-sleep-timer-display');
          if (!badge) { this.clearSleepTick(); return; }
          if (this.st.sleepTimerEndsAt <= 0 || this.st.status !== 'playing') {
            this.clearSleepTick();
            return;
          }
          badge.textContent = this.formatSleepTime(this.st.sleepTimerEndsAt);
        }, 1000);
      } else if (!isPlaying) {
        this.clearSleepTick();
      }
    } else {
      el.textContent = '';
      el.style.display = 'none';
      this.clearSleepTick();
    }
  }

  // ─── CSS ──────────────────────────────────────────────────────────────────────

  // Fix #11 — static method called once to initialise STATIC_CSS
  private static buildCSS(): string {
    return `
      *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

      /* ── Design tokens ───────────────────────────────────────────────────── */
      /*
        --bg:        panel background
        --surface:   slightly lighter surface for inputs/buttons
        --border:    subtle divider/border
        --accent:    primary action colour (bright indigo-blue)
        --accent-dim: muted accent for fills
        --text:      primary text
        --muted:     secondary / label text
        --subtle:    placeholder / disabled text
      */

      svg { display: block; flex-shrink: 0; }

      @keyframes spokn-spin {
        from { transform: rotate(0deg); }
        to   { transform: rotate(360deg); }
      }

      #spokn-panel {
        pointer-events: auto;
        position: relative;
        display: flex;
        flex-direction: row;
        align-items: flex-start;
        gap: 10px;
        background: transparent;
        overflow: visible;
        opacity: 0;
        transform: translateX(20px);
        transition: opacity 0.22s ease, transform 0.22s ease;
        user-select: none;
        direction: ltr;
        unicode-bidi: isolate;
        --bg:         #0f1117;
        --surface:    rgba(255,255,255,0.06);
        --surface-hv: rgba(255,255,255,0.1);
        --border:     rgba(255,255,255,0.09);
        --accent:     #0277D4;
        --accent-dim: rgba(2,119,212,0.18);
        --text:       #f0f4ff;
        --muted:      #8b95a8;
        --subtle:     #4a5568;
      }

      /* ── Tooltip ─────────────────────────────────────────────────────────── */
      #spokn-tooltip {
        position: absolute;
        bottom: calc(100% + 8px);
        left: 50%;
        transform: translateX(-50%);
        background: #1B1C1F;
        border: 1px solid rgba(255,255,255,0.12);
        color: #f0f4ff;
        font-size: 11px;
        font-family: inherit;
        white-space: nowrap;
        padding: 5px 10px;
        border-radius: 8px;
        box-shadow: 0 2px 8px rgba(0,0,0,0.4);
        pointer-events: none;
        opacity: 0;
        transition: opacity 0.15s ease;
        z-index: 10;
      }
      #spokn-tooltip.visible { opacity: 1; }
      #spokn-tooltip::after {
        content: '';
        position: absolute;
        top: 100%;
        left: 50%;
        transform: translateX(-50%);
        border: 5px solid transparent;
        border-top-color: rgba(255,255,255,0.12);
      }

      /* ── Pill wrap — hover zone covering pill + close button area ────────── */
      #spokn-pill-wrap {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        padding-top: 20px;
        margin-top: -20px;
      }

      /* ── Pill ────────────────────────────────────────────────────────────── */
      #spokn-pill {
        background: #1B1C1F;
        border-radius: 999px;
        border: 1px solid rgba(255,255,255,0.08);
        box-shadow: 0 2px 12px rgba(0,0,0,0.2);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-size: 13px;
        color: var(--text);
        overflow: visible;
        position: relative;
        transition: background 0.18s ease, box-shadow 0.18s ease;
      }
      #spokn-pill-wrap:hover #spokn-pill,
      #spokn-pill.settings-open {
        background: #1B1C1F;
        box-shadow: 0 2px 12px rgba(0,0,0,0.3);
      }

      /* ── Close button — absolutely above the pill, out of flow ─────────── */
      #spokn-close {
        all: unset;
        position: absolute;
        top: -14px;
        left: 50%;
        transform: translateX(-50%);
        width: 24px;
        height: 24px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        color: #888;
        opacity: 0;
        /* Keep pointer-events enabled for keyboard but hide visually until hover */
        pointer-events: auto;
        transition: opacity 0.15s ease, color 0.12s, transform 0.08s;
        z-index: 10;
      }
      #spokn-close svg { width: 14px; height: 14px; }
      #spokn-pill-wrap:hover #spokn-close,
      #spokn-close:focus-visible { opacity: 1; }
      #spokn-close:hover { color: #ccc; }
      #spokn-close:active { transform: translateX(-50%) scale(0.92); }
      #spokn-close:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
        border-radius: 4px;
      }

      /* ── Toolbar column ──────────────────────────────────────────────────── */
      #spokn-toolbar {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        padding: 17px 7px 11px;
      }

      #spokn-drag {
        color: #BAB9BA;
        cursor: grab;
        padding: 4px;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        border-radius: 6px;
        transition: color 0.12s;
        margin-bottom: 4px;
      }
      #spokn-drag:hover  { color: #BAB9BA; }
      #spokn-drag:active { cursor: grabbing; }

      #spokn-settings-toggle {
        color: #BAB9BA;
      }
      #spokn-settings-toggle:hover { color: #BAB9BA; }
      #spokn-settings-divider {
        width: 24px;
        height: 1px;
        background: #28292C;
        margin: 2px auto 0;
      }

      /* ── Buttons ─────────────────────────────────────────────────────────── */
      .btn {
        all: unset;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 44px;
        height: 44px;
        border-radius: 50%;
        cursor: pointer;
        color: #fff;
        transition: background 0.12s, color 0.12s, transform 0.08s;
        flex-shrink: 0;
      }
      .btn:hover  { background: var(--surface-hv); color: #fff; }
      .btn:active { transform: scale(0.9); }
      .btn[disabled] { opacity: 0.28; cursor: not-allowed; pointer-events: none; }

      .btn-play {
        color: #fff;
        background: var(--accent);
        border-radius: 50%;
        width: 44px;
        height: 44px;
      }
      .btn-play:hover { background: var(--accent); filter: brightness(1.15); }

      .btn-active { background: var(--surface-hv); color: #BAB9BA; }
      .btn-active:hover { background: var(--surface-hv); color: #BAB9BA; }

      /* ── Settings panel ──────────────────────────────────────────────────── */
      #spokn-settings {
        display: none;
        flex-direction: column;
        gap: 0;
        background: #1B1C1F;
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 16px;
        box-shadow: 0 2px 12px rgba(0,0,0,0.3);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        color: var(--text);
        width: 300px;
        max-height: calc(100vh - 32px);
        overflow-y: auto;
        scrollbar-width: thin;
        scrollbar-color: rgba(255,255,255,0.15) transparent;
        /* Absolute so it doesn't affect the pill position */
        position: absolute;
        right: calc(100% + 10px);
        top: 50%;
        transform: translateY(-50%);
        animation: spokn-settings-in 0.18s ease forwards;
      }
      #spokn-settings.open { display: flex; }

      #spokn-settings::-webkit-scrollbar { width: 4px; }
      #spokn-settings::-webkit-scrollbar-track { background: transparent; }
      #spokn-settings::-webkit-scrollbar-thumb {
        background: rgba(255,255,255,0.15);
        border-radius: 4px;
      }
      #spokn-settings::-webkit-scrollbar-thumb:hover {
        background: rgba(255,255,255,0.28);
      }

      @keyframes spokn-settings-in {
        from { opacity: 0; transform: translateX(12px); }
        to   { opacity: 1; transform: translateX(0); }
      }

      @keyframes spokn-settings-out {
        from { opacity: 1; transform: translateX(0); }
        to   { opacity: 0; transform: translateX(12px); }
      }

      #spokn-settings.closing {
        animation: spokn-settings-out 0.15s ease forwards;
        pointer-events: none;
      }

      .settings-section {
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .settings-section + .settings-section {
        border-top: 1px solid var(--border);
      }

      .settings-section-title {
        font-size: 9px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.12em;
        color: #c0c8d8;
        margin-bottom: 2px;
      }

      .settings-row {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .settings-label {
        font-size: 11px;
        font-weight: 500;
        color: var(--muted);
        width: 46px;
        flex-shrink: 0;
      }

      /* Slider rows get a tighter label + gap to maximize slider track width */
      .slider-row { gap: 10px; }
      .slider-row .settings-label { width: 36px; }

      /* ── Mode buttons ────────────────────────────────────────────────────── */
      .mode-group {
        display: flex;
        flex: 1;
        background: rgba(0,0,0,0.25);
        border-radius: 8px;
        padding: 3px;
        gap: 3px;
      }
      .mode-btn {
        all: unset;
        flex: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        padding: 5px 4px;
        border-radius: 6px;
        font-size: 11px;
        font-weight: 500;
        color: rgba(255,255,255,0.45);
        cursor: pointer;
        transition: all 0.15s;
        font-family: inherit;
        white-space: nowrap;
      }
      .mode-btn:hover { color: rgba(255,255,255,0.8); background: rgba(255,255,255,0.06); }
      .mode-btn-active {
        background: var(--accent);
        color: #fff;
        font-weight: 600;
        box-shadow: 0 1px 4px rgba(2,119,212,0.4);
      }
      .mode-btn-active:hover { background: var(--accent); color: #fff; }
      .mode-icon { display: flex; align-items: center; }
      .mode-icon svg { width: 12px; height: 12px; }

      /* ── Voice picker ────────────────────────────────────────────────────── */
      .voice-picker {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      /* Tabs */
      .vp-tabs {
        display: flex;
        gap: 4px;
        background: rgba(0,0,0,0.2);
        border-radius: 8px;
        padding: 3px;
      }
      .vp-tab {
        all: unset;
        flex: 1;
        text-align: center;
        padding: 5px 6px;
        border-radius: 6px;
        font-size: 11px;
        font-weight: 500;
        color: var(--muted);
        cursor: pointer;
        transition: all 0.15s;
        font-family: inherit;
        white-space: nowrap;
      }
      .vp-tab:hover { color: var(--text); background: rgba(255,255,255,0.05); }
      .vp-tab-active {
        background: var(--accent);
        color: #fff;
        font-weight: 600;
      }
      .vp-tab-active:hover { background: var(--accent); color: #fff; }
      .vp-fav-count {
        display: inline-block;
        font-size: 10px;
        opacity: 0.85;
      }

      /* Search */
      .vp-search-wrap {
        position: relative;
        display: flex;
        align-items: center;
      }
      .vp-search-icon {
        position: absolute;
        left: 9px;
        color: var(--subtle);
        pointer-events: none;
        flex-shrink: 0;
      }
      #vp-search {
        width: 100%;
        padding: 6px 28px 6px 28px;
        background: var(--surface);
        color: var(--text);
        border: 1px solid var(--border);
        border-radius: 8px;
        font-size: 11px;
        font-family: inherit;
        outline: none;
        -webkit-appearance: none;
        appearance: none;
        transition: border-color 0.15s;
      }
      #vp-search::-webkit-search-decoration,
      #vp-search::-webkit-search-cancel-button { display: none; }
      #vp-search:focus { border-color: var(--accent); }
      #vp-search::placeholder { color: var(--subtle); }
      .vp-search-clear {
        all: unset;
        position: absolute;
        right: 8px;
        color: var(--subtle);
        font-size: 10px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        transition: color 0.12s, background 0.12s;
      }
      .vp-search-clear:hover { color: var(--text); background: rgba(255,255,255,0.08); }

      /* Panel + list */
      .vp-panel { }
      .vp-list {
        height: 168px;
        overflow-y: auto;
        border: 1px solid var(--border);
        border-radius: 8px;
        background: rgba(0,0,0,0.15);
        scrollbar-width: thin;
        scrollbar-color: rgba(255,255,255,0.12) transparent;
      }
      .vp-list::-webkit-scrollbar { width: 4px; }
      .vp-list::-webkit-scrollbar-track { background: transparent; }
      .vp-list::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 4px; }
      .vp-list::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.22); }

      /* Language group header */
      .vp-group-header {
        padding: 6px 10px 3px;
        font-size: 9px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.1em;
        color: var(--subtle);
        user-select: none;
        position: sticky;
        top: 0;
        background: #181a1f;
        z-index: 1;
      }

      /* Voice row */
      .vp-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 6px 8px 6px 10px;
        cursor: pointer;
        border-radius: 0;
        transition: background 0.1s;
        gap: 6px;
      }
      .vp-row:hover { background: rgba(255,255,255,0.06); }
      .vp-row-selected {
        background: var(--accent-dim) !important;
      }
      .vp-row-selected .vp-row-name {
        color: var(--text);
        font-weight: 600;
      }
      .vp-row-info {
        display: flex;
        align-items: center;
        gap: 5px;
        min-width: 0;
        flex: 1;
        overflow: hidden;
      }
      .vp-row-name {
        font-size: 11.5px;
        color: var(--muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .vp-badge-cloud {
        font-size: 10px;
        color: var(--subtle);
        flex-shrink: 0;
        opacity: 0.7;
      }

      /* Star button per row */
      .vp-star {
        all: unset;
        font-size: 14px;
        color: var(--subtle);
        cursor: pointer;
        flex-shrink: 0;
        line-height: 1;
        padding: 2px 3px;
        border-radius: 4px;
        transition: color 0.12s, background 0.1s, transform 0.1s;
        opacity: 0;
      }
      .vp-row:hover .vp-star { opacity: 1; }
      .vp-star-active {
        color: #fbbf24 !important;
        opacity: 1 !important;
      }
      .vp-star:hover { color: #fbbf24; background: rgba(251,191,36,0.12); transform: scale(1.15); }

      /* Empty state */
      .vp-empty {
        padding: 24px 12px;
        text-align: center;
        font-size: 11px;
        color: var(--subtle);
        line-height: 1.5;
      }

      /* Selected meta */
      .vp-selected-meta {
        display: flex;
        align-items: baseline;
        gap: 6px;
        min-height: 14px;
        padding: 0 2px;
      }
      .vp-selected-name {
        font-size: 11px;
        font-weight: 600;
        color: var(--text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 60%;
      }
      .vp-selected-lang {
        font-size: 10px;
        color: var(--subtle);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* ── Voice hint ──────────────────────────────────────────────────────── */
      .voice-hint-row {
        display: flex;
        align-items: center;
        gap: 4px;
        margin-top: -2px;
      }

      /* ── Voice hint ──────────────────────────────────────────────────────── */
      .voice-hint-row {
        display: flex;
        align-items: center;
        gap: 4px;
        margin-top: -2px;
      }
      .voice-hint-link {
        font-size: 10px;
        color: var(--accent);
        text-decoration: none;
        opacity: 0.85;
        transition: opacity 0.12s;
        line-height: 1;
      }
      .voice-hint-link:hover { opacity: 1; text-decoration: underline; }

      /* ── Select ──────────────────────────────────────────────────────────── */
      .select-wrap { position: relative; flex: 1; }
      select {
        width: 100%;
        padding: 7px 26px 7px 10px;
        background: var(--surface);
        color: var(--text);
        border: 1px solid var(--border);
        border-radius: 8px;
        font-size: 11px;
        font-family: inherit;
        appearance: none;
        -webkit-appearance: none;
        cursor: pointer;
        outline: none;
        transition: border-color 0.15s, background 0.15s;
      }
      select:focus { border-color: var(--accent); background: var(--surface-hv); }
      .select-arrow {
        position: absolute;
        right: 7px;
        top: 50%;
        transform: translateY(-50%);
        color: var(--muted);
        pointer-events: none;
        display: flex;
        align-items: center;
      }
      .select-arrow svg { width: 10px; height: 10px; }

      /* ── Sliders ─────────────────────────────────────────────────────────── */
      .slider-wrap { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; }
      .slider-btn {
        all: unset;
        color: var(--muted);
        font-size: 16px;
        line-height: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        flex-shrink: 0;
        transition: color 0.12s, transform 0.08s;
        user-select: none;
        padding: 0 2px;
      }
      .slider-btn:hover { color: var(--text); }
      .slider-btn:active { transform: scale(0.88); }
      .slider-val {
        font-size: 10px;
        font-weight: 700;
        color: var(--accent);
        min-width: 34px;
        width: max-content;
        flex-grow: 0;
        flex-shrink: 0;
        text-align: right;
        letter-spacing: 0.02em;
      }
      input[type=range] {
        flex: 1;
        min-width: 0;
        height: 3px;
        -webkit-appearance: none;
        appearance: none;
        border-radius: 3px;
        outline: none;
        cursor: pointer;
        background: linear-gradient(
          to right,
          var(--accent) 0%,
          var(--accent) var(--fill, 50%),
          rgba(255,255,255,0.1) var(--fill, 50%),
          rgba(255,255,255,0.1) 100%
        );
      }
      input[type=range]::-webkit-slider-thumb {
        -webkit-appearance: none;
        width: 13px;
        height: 13px;
        border-radius: 50%;
        background: #fff;
        border: 2px solid var(--accent);
        box-shadow: 0 1px 4px rgba(0,0,0,0.6);
        transition: transform 0.1s;
      }
      input[type=range]::-webkit-slider-thumb:hover { transform: scale(1.3); }

      /* ── Theme swatches ──────────────────────────────────────────────────── */
      .theme-swatches { display: flex; gap: 6px; flex-wrap: wrap; flex: 1; }
      .theme-swatch {
        all: unset;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: var(--swatch);
        cursor: pointer;
        border: 2px solid transparent;
        transition: transform 0.12s, border-color 0.12s;
        flex-shrink: 0;
        box-shadow: 0 1px 3px rgba(0,0,0,0.5);
      }
      .theme-swatch:hover { transform: scale(1.25); }
      .theme-swatch-active {
        border-color: #fff;
        transform: scale(1.2);
        box-shadow: 0 0 0 2px rgba(255,255,255,0.2);
      }
      .theme-swatch[data-theme="none"] {
        background: var(--surface);
        border: 2px solid var(--border);
        position: relative;
      }
      .theme-swatch[data-theme="none"]::after {
        content: '';
        position: absolute;
        inset: 0;
        margin: auto;
        width: 7px;
        height: 2px;
        background: var(--muted);
        border-radius: 2px;
      }

      /* ── Toggle switch ───────────────────────────────────────────────────── */
      .toggle-wrap { display: flex; align-items: center; gap: 8px; cursor: pointer; flex: 1; }
      .toggle-wrap input[type=checkbox] { position: absolute; opacity: 0; width: 0; height: 0; }
      .toggle-track {
        position: relative;
        width: 28px;
        height: 16px;
        background: var(--surface-hv);
        border-radius: 99px;
        flex-shrink: 0;
        transition: background 0.15s;
        border: 1px solid var(--border);
      }
      .toggle-wrap input:checked + .toggle-track { background: var(--accent); border-color: var(--accent); }
      .toggle-thumb {
        position: absolute;
        top: 2px;
        left: 2px;
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: #fff;
        transition: transform 0.15s;
        box-shadow: 0 1px 3px rgba(0,0,0,0.4);
      }
      .toggle-wrap input:checked + .toggle-track .toggle-thumb { transform: translateX(12px); }
      .toggle-label { font-size: 11px; color: var(--muted); }

      /* ── Shortcuts ───────────────────────────────────────────────────────── */
      #spokn-shortcuts { display: flex; flex-direction: column; gap: 6px; }
      .shortcut-hint-link {
        all: unset;
        font-size: 10px;
        color: var(--accent);
        text-decoration: none;
        opacity: 0.8;
        margin-top: 2px;
        display: inline-block;
        cursor: pointer;
        transition: opacity 0.12s;
      }
      .shortcut-hint-link:hover { opacity: 1; text-decoration: underline; }
      .shortcut-row { display: flex; align-items: center; justify-content: space-between; }
      .shortcut-keys { display: flex; gap: 3px; align-items: center; }
      kbd {
        display: inline-flex;
        align-items: center;
        padding: 2px 5px;
        background: var(--surface);
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 4px;
        font-family: inherit;
        font-size: 9px;
        color: var(--text);
        line-height: 1.6;
      }
      .shortcut-desc { font-size: 10px; color: var(--muted); }

      /* ── Speed presets ───────────────────────────────────────────────────── */
      .speed-presets {
        display: flex;
        gap: 4px;
        flex-wrap: wrap;
        padding-left: 46px; /* align under slider, past label */
      }
      .speed-preset-btn {
        all: unset;
        padding: 3px 7px;
        border-radius: 20px;
        border: 1px solid var(--border);
        color: var(--muted);
        font-size: 10px;
        font-family: inherit;
        cursor: pointer;
        transition: all 0.12s;
        line-height: 1.4;
      }
      .speed-preset-btn:hover { border-color: var(--accent); color: var(--text); }
      .speed-preset-active {
        background: var(--accent);
        border-color: var(--accent);
        color: #fff;
        font-weight: 600;
      }

      /* ── Time remaining ──────────────────────────────────────────────────── */
      .time-remaining {
        display: flex;
        align-items: center;
        gap: 4px;
        padding-left: 46px;
        color: var(--muted);
        font-size: 10px;
        margin-top: -4px;
      }
      .time-remaining svg { flex-shrink: 0; opacity: 0.7; }

      /* ── Click-mode active indicator ─────────────────────────────────────── */

      /* ── Ko-fi ───────────────────────────────────────────────────────────── */
      #spokn-kofi { display: flex; align-items: center; justify-content: center; }
      #spokn-kofi-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 13px;
        font-weight: 700;
        color: #202020;
        text-decoration: none;
        padding: 7px 16px;
        border-radius: 12px;
        background: #72A4F2;
        border: none;
        transition: filter 0.15s, transform 0.1s;
        letter-spacing: 0.01em;
      }
      #spokn-kofi-btn:hover { filter: brightness(1.12); transform: translateY(-1px); }
      #spokn-kofi-btn:active { transform: translateY(0); filter: brightness(0.95); }
      #spokn-kofi-logo { width: 24px; height: 24px; flex-shrink: 0; object-fit: contain; }
      #spokn-version {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        text-align: center;
        font-size: 10px;
        color: #72A4F2;
        margin-top: 0px;
      }
      #spokn-github-link {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        color: #72A4F2;
        text-decoration: none;
        font-size: 10px;
        opacity: 0.8;
        transition: opacity 0.12s;
      }
      #spokn-github-link:hover { opacity: 1; text-decoration: underline; }

      #spokn-reset-btn {
        all: unset;
        display: block;
        width: 100%;
        margin-top: 10px;
        padding: 7px 0;
        text-align: center;
        font-size: 11px;
        font-family: inherit;
        color: #ef4444;
        border: 1px solid rgba(239,68,68,0.3);
        border-radius: 8px;
        cursor: pointer;
        transition: background 0.15s, border-color 0.15s;
      }
      #spokn-reset-btn:hover {
        background: rgba(239,68,68,0.1);
        border-color: rgba(239,68,68,0.6);
      }

      #spokn-share-btn {
        all: unset;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        width: 100%;
        box-sizing: border-box;
        margin-top: 8px;
        padding: 7px 0;
        text-align: center;
        font-size: 11px;
        font-family: inherit;
        color: rgba(255,255,255,0.55);
        border: 1px solid rgba(255,255,255,0.12);
        border-radius: 8px;
        cursor: pointer;
        transition: background 0.15s, border-color 0.15s, color 0.15s;
      }
      #spokn-share-btn:hover {
        background: rgba(255,255,255,0.07);
        border-color: rgba(255,255,255,0.28);
        color: #e8edf5;
      }

      /* ── Expanded section ────────────────────────────────────────────────── */
      .expanded-section {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        overflow: hidden;
        max-height: 0;
        opacity: 0;
        transition: max-height 0.22s ease, opacity 0.18s ease;
        pointer-events: none;
      }
      .expanded-section-open {
        max-height: 160px;
        opacity: 1;
        pointer-events: auto;
      }

      /* ── Expand toggle button ─────────────────────────────────────────────── */
      .btn-expand {
        color: #BAB9BA;
        width: 36px;
        height: 28px;
        border-radius: 6px;
      }
      .btn-expand:hover { color: #fff; background: transparent; }
      .btn-expand svg { width: 20px; height: 20px; }

      /* ── Skip sentence buttons ───────────────────────────────────────────── */
      .btn-skip {
        width: 44px;
        height: 44px;
        color: #BAB9BA;
        background: transparent;
        border-radius: 50%;
        flex-shrink: 0;
        padding: 0;
      }
      .btn-skip svg { width: 13px; height: 13px; }
      .skip-prev-icon { transform: scaleX(-1); }
      .btn-skip:hover { color: #fff; background: var(--surface-hv); }

      /* ── Sleep timer badge on pill ───────────────────────────────────────── */
      .sleep-timer-badge {
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 10px;
        font-weight: 700;
        font-family: 'SF Mono', 'Fira Code', monospace;
        color: #fbbf24;
        letter-spacing: 0.04em;
        width: 44px;
        height: 20px;
        flex-shrink: 0;
      }

      /* ── Sleep presets (in settings) ─────────────────────────────────────── */
      .sleep-presets {
        display: flex;
        gap: 4px;
        flex-wrap: wrap;
        flex: 1;
      }
      .sleep-preset-btn {
        all: unset;
        padding: 3px 7px;
        border-radius: 20px;
        border: 1px solid var(--border);
        color: var(--muted);
        font-size: 10px;
        font-family: inherit;
        cursor: pointer;
        transition: all 0.12s;
        line-height: 1.4;
      }
      .sleep-preset-btn:hover { border-color: #fbbf24; color: var(--text); }
      .sleep-preset-active {
        background: rgba(251,191,36,0.18);
        border-color: #fbbf24;
        color: #fbbf24;
        font-weight: 600;
      }

      /* ── Site settings toast ─────────────────────────────────────────────── */
      #spokn-toast {
        width: 100%;
        text-align: center;
        font-size: 10px;
        font-family: inherit;
        color: #34d399;
        opacity: 0;
        transition: opacity 0.2s ease;
        padding: 4px 0 0;
      }
      #spokn-toast.spokn-toast-visible { opacity: 1; }

      /* ── Per-site settings row ───────────────────────────────────────────── */
      .site-settings-row { flex-direction: column; align-items: flex-start; gap: 6px; }
      .site-settings-wrap { display: flex; align-items: center; gap: 8px; width: 100%; padding-left: 46px; flex-wrap: wrap; }
      .site-domain {
        font-size: 10px;
        color: var(--subtle);
        font-family: monospace;
        max-width: 120px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .site-settings-btn {
        all: unset;
        font-size: 10px;
        font-family: inherit;
        padding: 3px 8px;
        border-radius: 6px;
        cursor: pointer;
        transition: all 0.12s;
        border: 1px solid;
      }
      .site-settings-save {
        color: var(--accent);
        border-color: rgba(2,119,212,0.4);
      }
      .site-settings-save:hover { background: rgba(2,119,212,0.12); border-color: var(--accent); }
      .site-settings-clear {
        color: #ef4444;
        border-color: rgba(239,68,68,0.3);
      }
      .site-settings-clear:hover { background: rgba(239,68,68,0.1); border-color: rgba(239,68,68,0.6); }

      /* ── Reader page button (pill) ───────────────────────────────────────── */
      .btn-reader {
        color: #BAB9BA;
      }
      .btn-reader:hover { color: #fff; }

      /* ── Send to Reader button (pill) ────────────────────────────────────── */
      .btn-send-to-reader {
        color: #BAB9BA;
      }
      .btn-send-to-reader:hover { color: #4db8ff; }
      .btn-send-to-reader.sending { color: #4db8ff; opacity: 0.7; pointer-events: none; }

      /* ── Engine error banner ─────────────────────────────────────────────── */      #spokn-engine-error-banner {
        position: absolute;
        bottom: calc(100% + 10px);
        left: 50%;
        transform: translateX(-50%);
        display: flex;
        align-items: center;
        gap: 8px;
        background: #1f1a1a;
        border: 1px solid rgba(239,68,68,0.45);
        border-radius: 12px;
        box-shadow: 0 4px 16px rgba(0,0,0,0.5);
        padding: 9px 12px;
        white-space: nowrap;
        font-size: 11px;
        font-family: inherit;
        color: #f0f4ff;
        z-index: 20;
        animation: spokn-banner-in 0.18s ease;
      }
      @keyframes spokn-banner-in {
        from { opacity: 0; transform: translateX(-50%) translateY(6px); }
        to   { opacity: 1; transform: translateX(-50%) translateY(0); }
      }
      .engine-error-icon {
        font-size: 13px;
        flex-shrink: 0;
        color: #f87171;
        line-height: 1;
      }
      .engine-error-msg {
        color: #d1d5db;
        line-height: 1.4;
        white-space: normal;
        max-width: 200px;
      }
      .engine-error-retry {
        all: unset;
        flex-shrink: 0;
        padding: 4px 10px;
        background: #dc2626;
        color: #fff;
        border-radius: 6px;
        font-size: 11px;
        font-family: inherit;
        font-weight: 600;
        cursor: pointer;
        transition: filter 0.12s, transform 0.08s;
        line-height: 1.4;
      }
      .engine-error-retry:hover  { filter: brightness(1.15); }
      .engine-error-retry:active { transform: scale(0.95); }

      /* ── AI voices banner in settings ────────────────────────────────────── */
      .ai-voices-banner-wrapper {
        display: flex;
        align-items: flex-start;
        margin: -4px -6px 10px;
        padding: 0;
        animation: slideDown 0.2s ease;
      }

      .ai-voices-banner {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 10px 12px;
        background: rgba(59, 130, 246, 0.1);
        border: 1px solid rgba(59, 130, 246, 0.3);
        border-radius: 8px;
        width: 100%;
      }

      .ai-voices-banner-content {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        flex: 1;
      }

      .ai-voices-banner-icon {
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 14px;
        line-height: 1.4;
        flex-shrink: 0;
        color: #3b82f6;
      }

      .ai-voices-banner-icon svg {
        width: 14px;
        height: 14px;
        stroke: #3b82f6;
      }

      .ai-voices-banner-text {
        font-size: 12px;
        color: #cbd5e1;
        line-height: 1.4;
      }

      .ai-voices-banner-text strong {
        color: #3b82f6;
        font-weight: 600;
      }

      .ai-voices-banner-close {
        all: unset;
        background: none;
        border: none;
        color: #64748b;
        font-size: 14px;
        cursor: pointer;
        padding: 0 2px;
        line-height: 1;
        transition: color 0.15s;
        flex-shrink: 0;
      }

      .ai-voices-banner-close:hover {
        color: #94a3b8;
      }

      @keyframes slideDown {
        from {
          opacity: 0;
          transform: translateY(-8px);
        }
        to {
          opacity: 1;
          transform: translateY(0);
        }
      }

      /* ── Download button ─────────────────────────────────────────────────── */
      .vp-download-btn {
        flex-shrink: 0;
        height: 20px;
        padding: 0 7px;
        border: 1px solid rgba(167,139,250,0.4);
        border-radius: 5px;
        background: rgba(167,139,250,0.1);
        color: #a78bfa;
        font-size: 10px;
        font-weight: 600;
        cursor: pointer;
        font-family: inherit;
        transition: background 0.12s, color 0.12s;
        white-space: nowrap;
      }
      .vp-download-btn:hover:not(:disabled) { background: rgba(167,139,250,0.22); }
      .vp-download-btn:disabled { opacity: 0.6; cursor: default; color: rgba(167,139,250,0.7); }

      /* ── Voice preview button ────────────────────────────────────────────── */      .vp-preview-btn {
        flex-shrink: 0;
        width: 20px;
        height: 20px;
        border: none;
        border-radius: 4px;
        background: transparent;
        color: var(--subtle);
        font-size: 9px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        margin-right: 2px;
        transition: color 0.12s, background 0.12s;
        line-height: 1;
      }
      .vp-preview-btn:hover { color: var(--accent); background: rgba(2,119,212,0.12); }
      .vp-preview-btn.vp-preview-active { color: #f87171; }
      .vp-preview-btn.vp-preview-active:hover { color: #f87171; background: rgba(248,113,113,0.12); }

      /* ── AI Download card ────────────────────────────────────────────────── */
      .vp-ai-card {
        margin: 6px 6px 4px;
        padding: 10px 12px;
        background: linear-gradient(135deg, rgba(124,58,237,0.12), rgba(167,139,250,0.06));
        border: 1px solid rgba(167,139,250,0.25);
        border-radius: 10px;
      }
      .vp-ai-card-header {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-bottom: 6px;
      }
      .vp-ai-card-icon { font-size: 12px; color: #a78bfa; }
      .vp-ai-card-title { font-size: 12px; font-weight: 700; color: #c4b5fd; flex: 1; }
      .vp-ai-card-close {
        all: unset;
        width: 16px;
        height: 16px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--subtle);
        cursor: pointer;
        font-size: 11px;
        border-radius: 4px;
        transition: color 0.12s, background 0.12s;
        flex-shrink: 0;
      }
      .vp-ai-card-close:hover { color: #f0f4ff; background: rgba(255,255,255,0.08); }
      .vp-ai-card-close:active { transform: scale(0.88); }
      .vp-ai-card-desc {
        font-size: 10px;
        color: rgba(255,255,255,0.45);
        line-height: 1.5;
        margin: 0 0 10px;
      }
      .vp-ai-dl-btn {
        width: 100%;
        padding: 7px 0;
        background: linear-gradient(135deg, #7c3aed, #a78bfa);
        border: none;
        border-radius: 7px;
        color: #fff;
        font-size: 11px;
        font-weight: 700;
        font-family: inherit;
        cursor: pointer;
        transition: filter 0.15s, transform 0.1s;
        letter-spacing: 0.02em;
      }
      .vp-ai-dl-btn:hover  { filter: brightness(1.15); }
      .vp-ai-dl-btn:active { transform: scale(0.97); }
      .vp-ai-progress { margin-top: 2px; }
      .vp-ai-progress-bar-wrap {
        width: 100%;
        height: 4px;
        background: rgba(167,139,250,0.15);
        border-radius: 4px;
        overflow: hidden;
        margin-bottom: 5px;
      }
      .vp-ai-progress-fill {
        height: 100%;
        background: linear-gradient(90deg, #7c3aed, #a78bfa);
        border-radius: 4px;
        width: 0%;
        transition: width 0.4s ease;
      }
      .vp-ai-progress-label {
        font-size: 10px;
        color: #a78bfa;
        font-weight: 500;
      }

      /* ── Neural voice section header ─────────────────────────────────────── */
      .vp-group-header-neural {
        color: #a78bfa;
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .vp-collapse-btn {
        all: unset;
        width: 18px;
        height: 18px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        border-radius: 4px;
        color: var(--muted);
        transition: color 0.12s, background 0.12s;
        flex-shrink: 0;
      }
      .vp-collapse-btn:hover { background: rgba(255,255,255,0.08); color: #a78bfa; }
      .vp-collapse-btn svg { width: 14px; height: 14px; }
      .vp-neural-badge {
        font-size: 8px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        padding: 1px 5px;
        border-radius: 4px;
        background: rgba(167,139,250,0.15);
        border: 1px solid rgba(167,139,250,0.3);
        color: #a78bfa;
      }

      /* Sub-header (language group inside a section) */
      .vp-group-subheader {
        padding: 4px 10px 2px;
        font-size: 9px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: var(--subtle);
        background: transparent;
      }

      /* Neural row tint */
      .vp-row-neural .vp-row-name { color: #c4b5fd; }
      .vp-row-neural.vp-row-selected .vp-row-name { color: #fff; }

      /* Engine badge on neural rows */
      .vp-badge-neural {
        font-size: 9px;
        font-weight: 600;
        padding: 1px 5px;
        border-radius: 4px;
        background: rgba(167,139,250,0.12);
        border: 1px solid rgba(167,139,250,0.25);
        color: #a78bfa;
        flex-shrink: 0;
      }
      .vp-badge-grade {
        font-size: 10px;
        color: #fbbf24;
        flex-shrink: 0;
        line-height: 1;
      }

      /* ── Neural progress bar ─────────────────────────────────────────────── */
      #spokn-neural-progress {
        display: none;
        padding: 6px 2px 4px;
      }
      .neural-progress-label {
        display: block;
        font-size: 10px;
        color: #a78bfa;
        margin-bottom: 5px;
        font-weight: 500;
      }
      .neural-progress-track {
        width: 100%;
        height: 3px;
        background: rgba(167,139,250,0.15);
        border-radius: 3px;
        overflow: hidden;
      }
      .neural-progress-fill {
        height: 100%;
        background: linear-gradient(90deg, #7c3aed, #a78bfa);
        border-radius: 3px;
        transition: width 0.3s ease;
        width: 0%;
      }

    `;
  }
}
