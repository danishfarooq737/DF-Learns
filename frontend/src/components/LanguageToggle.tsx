import type { ReactElement } from 'react';
import { useLanguage } from '@/lib/i18n';
import { Button } from '@/components/ui/button';

/**
 * EN / اردو toggle. Shows the language you switch TO: "اردو" while the
 * panel is in English, "EN" while it is in Urdu.
 */
export function LanguageToggle(): ReactElement {
  const { language, toggleLanguage, t } = useLanguage();
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={toggleLanguage}
      aria-label={t('nav.switchLanguage')}
      className="font-semibold"
    >
      {language === 'en' ? 'اردو' : 'EN'}
    </Button>
  );
}
