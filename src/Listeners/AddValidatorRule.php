<?php

namespace forumaker\YandexSmartCaptcha\Listeners;

use Flarum\Forum\LogInValidator;
use Flarum\Foundation\AbstractValidator;
use Flarum\Settings\SettingsRepositoryInterface;
use forumaker\YandexSmartCaptcha\SmartCaptcha\SmartCaptcha;
use forumaker\YandexSmartCaptcha\Validator\SmartCaptchaValidator;
use Illuminate\Contracts\Container\Container;
use Illuminate\Validation\Validator;
use Symfony\Contracts\Translation\TranslatorInterface;

class AddValidatorRule
{
    public function __construct(
        protected SettingsRepositoryInterface $settings,
        protected SmartCaptcha $captcha,
        protected Container $container,
        protected TranslatorInterface $translator
    ) {
    }

    public function __invoke(AbstractValidator $flarumValidator, Validator $validator): void
    {
        $validator->addExtension(
            'smartcaptcha',
            function ($attribute, $value) {
                if (!is_string($value) || $value === '') {
                    return false;
                }

                $ip = $this->container->bound('forumaker.captcha.ip')
                    ? $this->container->make('forumaker.captcha.ip')
                    : null;

                return $this->captcha->verify($value, $ip);
            }
        );

        // Without these the user would see the raw rule name
        // ("validation.smartcaptcha") when Yandex rejects the token.
        $message = $this->translator->trans('forumaker-yandex-smart-captcha.forum.validation.captcha_invalid');
        $validator->setCustomMessages([
            'smart-token.required' => $message,
            'smart-token.smartcaptcha' => $message,
        ]);

        if (
            $flarumValidator instanceof SmartCaptchaValidator
            && $this->settings->get('forumaker-yandex-smart-captcha.signup')
        ) {
            $validator->addRules([
                'smart-token' => ['required', 'smartcaptcha'],
            ]);
        }

        if (
            $flarumValidator instanceof LogInValidator
            && $this->settings->get('forumaker-yandex-smart-captcha.signin')
        ) {
            $validator->addRules([
                'smart-token' => ['required', 'smartcaptcha'],
            ]);
        }
    }
}
