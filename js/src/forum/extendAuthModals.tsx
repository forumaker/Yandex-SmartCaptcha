import { extend, override } from 'flarum/common/extend';
import app from 'flarum/forum/app';
import YandexSmartCaptcha, { type SmartCaptchaState } from './components/YandexSmartCaptcha';

type FormType = 'signin' | 'signup';

export default function extendAuthModalsWithYandexSmartCaptcha() {
  const isEnabled = (type: FormType) => !!app.forum.attribute(`forumaker-yandex-smart-captcha.${type}`);

  const isInvisible = (type: FormType) => !!app.forum.attribute(`forumaker-yandex-smart-captcha.${type}_invisible`);

  const getSiteKey = () => app.forum.attribute<string>('forumaker-yandex-smart-captcha.site_key');

  const applyExtenders = (modulePath: string, type: FormType, dataMethod: 'loginParams' | 'submitData') => {
    extend(modulePath, 'oninit', function (this: any) {
      if (!isEnabled(type)) return;

      const siteKey = getSiteKey();
      if (!siteKey) return;

      const state: SmartCaptchaState = {
        token: null,
        widgetId: null,
        siteKey,
        invisible: isInvisible(type),
        executeWhenReady: false,
        pendingSubmit: null,

        // The challenge window was closed without a token: let the user
        // press the button again. The pending submit is kept, so a token
        // that still arrives later goes through on its own.
        onCancel: () => {
          this.loading = false;
          m.redraw();
        },

        // The widget broke (network or script error): give up on this
        // attempt and say so instead of spinning forever.
        onFail: () => {
          state.pendingSubmit = null;
          this.loading = false;
          this.alertAttrs = {
            type: 'error',
            content: app.translator.trans('forumaker-yandex-smart-captcha.forum.validation.captcha_failed'),
          };
          m.redraw();
        },
      };

      this.yandexSmartCaptcha = state;
    });

    extend(modulePath, dataMethod, function (this: any, data: Record<string, unknown>) {
      if (!isEnabled(type) || !this.yandexSmartCaptcha) return;

      data['smart-token'] = this.yandexSmartCaptcha.token || '';
    });

    extend(modulePath, 'fields', function (this: any, items) {
      if (!isEnabled(type) || !this.yandexSmartCaptcha?.siteKey) return;

      items.add('yandex-smart-captcha', <YandexSmartCaptcha state={this.yandexSmartCaptcha} />, -5);
    });

    override(modulePath, 'onsubmit', function (this: any, original: any, e: any) {
      const state: SmartCaptchaState | undefined = this.yandexSmartCaptcha;

      if (!isEnabled(type) || !state || state.token) {
        return original(e);
      }

      e.preventDefault();

      if (state.invisible) {
        // No token yet: run the invisible check first. Most users get a
        // token straight away; suspicious traffic sees a challenge. Either
        // way the widget callback finishes this submit.
        this.alertAttrs = null;
        this.loading = true;
        state.pendingSubmit = () => this.onsubmit(e);

        if (state.widgetId !== null && window.smartCaptcha) {
          window.smartCaptcha.execute(state.widgetId);
        } else {
          state.executeWhenReady = true;
        }

        m.redraw();
        return;
      }

      this.loading = false;
      this.alertAttrs = {
        type: 'error',
        content: app.translator.trans('forumaker-yandex-smart-captcha.forum.validation.captcha_required'),
      };
      m.redraw();
    });

    extend(modulePath, 'onerror', function (this: any, _: any, error: any) {
      if (!isEnabled(type) || !this.yandexSmartCaptcha) return;

      const state: SmartCaptchaState = this.yandexSmartCaptcha;

      // A token is single-use: once the server has checked it, the next
      // submit needs a fresh one (a new execute in invisible mode).
      if (state.widgetId !== null && window.smartCaptcha) {
        window.smartCaptcha.reset(state.widgetId);
      }

      state.token = null;
      state.pendingSubmit = null;

      if (error.alert && !error.alert.content?.length) {
        error.alert.content = app.translator.trans('forumaker-yandex-smart-captcha.forum.validation.captcha_invalid');
      }
    });
  };

  applyExtenders('flarum/forum/components/LogInModal', 'signin', 'loginParams');
  applyExtenders('flarum/forum/components/SignUpModal', 'signup', 'submitData');
}
