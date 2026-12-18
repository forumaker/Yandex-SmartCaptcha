export {};

declare global {
  type SmartCaptchaEvent = 'challenge-visible' | 'challenge-hidden' | 'network-error' | 'javascript-error' | 'success' | 'token-expired';

  interface Window {
    smartCaptcha?: {
      render: (container: HTMLElement, options: Record<string, unknown>) => number | string;
      destroy: (widgetId: number | string) => void;
      reset: (widgetId: number | string) => void;
      execute: (widgetId?: number | string) => void;
      getResponse: (widgetId?: number | string) => string;
      subscribe: (widgetId: number | string, event: SmartCaptchaEvent, callback: (...args: any[]) => void) => () => void;
    };
  }
}
