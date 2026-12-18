import Component from 'flarum/common/Component';
import type Mithril from 'mithril';
import loadSmartCaptcha from '../utils/loadSmartCaptcha';

export interface SmartCaptchaState {
  token: string | null;
  widgetId: number | string | null;
  siteKey: string;
  /** Render with `invisible: true` and run the check on submit. */
  invisible: boolean;
  /** Submit was pressed before the widget finished rendering. */
  executeWhenReady: boolean;
  /** Finishes the submit that is waiting for an invisible-mode token. */
  pendingSubmit: (() => void) | null;
  onCancel: () => void;
  onFail: () => void;
}

export default class YandexSmartCaptcha extends Component<{ state: SmartCaptchaState }> {
  private unsubscribers: Array<() => void> = [];

  oncreate(vnode: Mithril.VnodeDOM<{ state: SmartCaptchaState }, this>) {
    super.oncreate(vnode);

    const state = this.attrs.state;
    const container = vnode.dom.querySelector('.YandexSmartCaptcha-container') as HTMLElement | null;

    if (!container || !state?.siteKey) return;

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of Array.from(mutation.addedNodes)) {
          if (node instanceof HTMLIFrameElement) {
            node.allow = [node.allow, 'accelerometer'].filter(Boolean).join('; ');
          }
        }
      }
    });

    observer.observe(container, { childList: true, subtree: true });

    loadSmartCaptcha()
      .then(() => {
        if (!window.smartCaptcha || state.widgetId !== null) return;

        const widgetId = window.smartCaptcha.render(container, {
          sitekey: state.siteKey,
          hl: this.detectLanguage(),
          invisible: state.invisible,
          callback: (token: string) => this.receiveToken(token),
          'expired-callback': () => {
            state.token = null;
          },
          'error-callback': () => {
            state.token = null;
          },
        });

        state.widgetId = widgetId;

        if (state.invisible) {
          this.subscribe(widgetId);
        }

        if (this.detectTheme() === 'dark') {
          container.style.filter = 'invert(0.87) hue-rotate(180deg)';
        }

        if (state.executeWhenReady) {
          state.executeWhenReady = false;
          window.smartCaptcha.execute(widgetId);
        }
      })
      .catch(() => {
        state.token = null;

        if (state.invisible && (state.pendingSubmit || state.executeWhenReady)) {
          state.executeWhenReady = false;
          state.onFail();
        }
      });
  }

  onremove(vnode: Mithril.VnodeDOM<{ state: SmartCaptchaState }, this>) {
    super.onremove(vnode);

    const state = this.attrs.state;

    this.unsubscribers.forEach((unsubscribe) => unsubscribe());
    this.unsubscribers = [];

    if (state?.widgetId !== null && window.smartCaptcha) {
      window.smartCaptcha.destroy(state.widgetId);
    }

    if (state) {
      state.widgetId = null;
      state.token = null;
      state.pendingSubmit = null;
      state.executeWhenReady = false;
    }
  }

  receiveToken(token: string) {
    const state = this.attrs.state;

    if (typeof token !== 'string' || token === '') {
      state.token = null;
      return;
    }

    state.token = token;

    const pendingSubmit = state.pendingSubmit;
    if (pendingSubmit) {
      state.pendingSubmit = null;
      pendingSubmit();
    }
  }

  subscribe(widgetId: number | string) {
    const captcha = window.smartCaptcha;
    if (!captcha?.subscribe) return;

    const state = this.attrs.state;

    this.unsubscribers.push(
      captcha.subscribe(widgetId, 'challenge-hidden', () => {
        // Closing the challenge may come just before the success callback,
        // so only unlock the form; a late token still completes the submit.
        if (!state.token) state.onCancel();
      }),
      captcha.subscribe(widgetId, 'token-expired', () => {
        state.token = null;
      }),
      captcha.subscribe(widgetId, 'network-error', () => {
        if (state.pendingSubmit) state.onFail();
      }),
      captcha.subscribe(widgetId, 'javascript-error', () => {
        state.token = null;
        if (state.pendingSubmit) state.onFail();
      })
    );
  }

  detectTheme(): 'dark' | 'light' {
    const cssVar = getComputedStyle(document.documentElement).getPropertyValue('--body-bg').trim();

    if (cssVar) {
      const hsl = cssVar.match(/hsla?\(\s*[\d.]+,\s*[\d.]+%,\s*([\d.]+)%/);
      if (hsl) return parseFloat(hsl[1]) < 50 ? 'dark' : 'light';

      if (cssVar.startsWith('#')) {
        const hex = cssVar.length === 4 ? `#${cssVar[1]}${cssVar[1]}${cssVar[2]}${cssVar[2]}${cssVar[3]}${cssVar[3]}` : cssVar;
        if (hex.length >= 7) {
          const r = parseInt(hex.slice(1, 3), 16);
          const g = parseInt(hex.slice(3, 5), 16);
          const b = parseInt(hex.slice(5, 7), 16);
          if (!isNaN(r + g + b)) {
            return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5 ? 'dark' : 'light';
          }
        }
      }

      const rgb = cssVar.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (rgb) {
        const [, r, g, b] = rgb.map(Number);
        return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5 ? 'dark' : 'light';
      }
    }

    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  detectLanguage(): 'ru' | 'en' | 'be' | 'kk' | 'tt' | 'uk' | 'uz' | 'tr' {
    const locale = (document.documentElement.lang || navigator.language || 'en').toLowerCase();

    if (locale.startsWith('ru')) return 'ru';
    if (locale.startsWith('be')) return 'be';
    if (locale.startsWith('kk')) return 'kk';
    if (locale.startsWith('tt')) return 'tt';
    if (locale.startsWith('uk')) return 'uk';
    if (locale.startsWith('uz')) return 'uz';
    if (locale.startsWith('tr')) return 'tr';

    return 'en';
  }

  view() {
    const invisible = this.attrs.state?.invisible;

    return (
      <div className={invisible ? 'Form-group YandexSmartCaptcha--invisible' : 'Form-group'}>
        <div className="YandexSmartCaptcha-container" />
      </div>
    );
  }
}
