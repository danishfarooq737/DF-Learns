import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { LanguageProvider, useLanguage } from '@/lib/i18n';

/**
 * Urdu language tests: the provider defaults to English, switching to
 * Urdu flips <html> to lang="ur" + dir="rtl" and renders Urdu strings,
 * switching back restores English + ltr, and the choice persists in
 * localStorage. Components outside the provider fall back to English
 * instead of crashing.
 */

function Probe(): React.ReactElement {
  const { language, toggleLanguage, t } = useLanguage();
  return (
    <div>
      <p>{t('nav.dashboard')}</p>
      <p>{t('dashboard.welcomeBackName', { name: 'Danish' })}</p>
      <span data-testid="language">{language}</span>
      <button type="button" onClick={toggleLanguage}>
        Toggle language
      </button>
    </div>
  );
}

function renderProbe(): void {
  render(
    <LanguageProvider>
      <Probe />
    </LanguageProvider>,
  );
}

describe('LanguageProvider', () => {
  it('defaults to English with ltr direction', () => {
    window.localStorage.clear();
    renderProbe();
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Welcome back, Danish')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(screen.getByTestId('language')).toHaveTextContent('en');
  });

  it('switching to Urdu flips dir to rtl and renders Urdu strings', () => {
    window.localStorage.clear();
    renderProbe();
    fireEvent.click(screen.getByRole('button', { name: 'Toggle language' }));
    expect(screen.getByText('ڈیش بورڈ')).toBeInTheDocument();
    expect(screen.getByText('خوش آمدید، Danish')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('ur');
    expect(document.documentElement.dir).toBe('rtl');
    expect(window.localStorage.getItem('df-learn-language')).toBe('ur');
  });

  it('switching back restores English and ltr', () => {
    window.localStorage.clear();
    renderProbe();
    const toggle = screen.getByRole('button', { name: 'Toggle language' });
    fireEvent.click(toggle);
    expect(document.documentElement.dir).toBe('rtl');
    fireEvent.click(toggle);
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(window.localStorage.getItem('df-learn-language')).toBe('en');
  });

  it('restores a stored Urdu choice on mount', () => {
    window.localStorage.setItem('df-learn-language', 'ur');
    renderProbe();
    expect(screen.getByText('ڈیش بورڈ')).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('falls back to English outside the provider instead of crashing', () => {
    render(<Probe />);
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
  });
});
