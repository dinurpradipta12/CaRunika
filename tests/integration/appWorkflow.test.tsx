import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/app/App';
import { clearAllLocalData } from '@/services/storage/db';
import { useSettingsStore } from '@/stores/useSettingsStore';

describe('Carousel Studio App Integration Workflow', () => {
  beforeEach(async () => {
    await clearAllLocalData();
    await useSettingsStore.getState().updateSettings({
      displayName: '',
      onboardingCompleted: false,
      hideWelcomeModal: false,
      themeId: 'soft-white',
    });
    window.history.pushState({}, '', '/');
  });

  it('shows Welcome Modal on first launch, greets user on Create Hub, switches theme via Settings Drawer & navigates TopBar tabs', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText('Welcome to Cozel - Content System Management')).toBeInTheDocument();
    const input = screen.getByPlaceholderText('Enter your name...');
    await user.type(input, 'Dinur');
    await user.click(screen.getByRole('button', { name: 'Get Started' }));

    await waitFor(
      () => {
        expect(screen.getByRole('heading', { name: /Dinur!/i })).toBeInTheDocument();
      },
      { timeout: 12000 }
    );
    expect(screen.getByText(/Ready to turn your ideas into something worth sharing\?/i)).toBeInTheDocument();

    // Open Settings Drawer from Top Bar & switch theme to Pastel Purple
    await user.click(screen.getByRole('button', { name: /Workspace Settings/i }));
    expect(await screen.findByText('Appearance Theme')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Pastel Purple/i }));
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('pastel-purple');
    });

    await user.click(screen.getByRole('button', { name: 'Close settings' }));

    // Navigate to Decks & Templates & Fonts via streamlined 3-item Top Bar
    await user.click(screen.getByRole('link', { name: 'Decks' }));
    expect(await screen.findByRole('heading', { name: 'Your Decks' }, { timeout: 10000 })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /Templates & Fonts/i }));
    expect(await screen.findByRole('heading', { name: /Templates & Fonts/i }, { timeout: 10000 })).toBeInTheDocument();
  }, 30000);

  it('uses sans-serif greeting, natural multi-turn chat, /prompt streaming, and AI skills popover', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText('Welcome to Cozel - Content System Management')).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText('Enter your name...'), 'Dinur');
    await user.click(screen.getByRole('button', { name: 'Get Started' }));

    const greetingHeading = await screen.findByRole('heading', { name: /Dinur!/i });
    expect(greetingHeading).not.toHaveClass('cs-editorial-heading');

    // 1. Left sidebar must be removed and Live Preview must show waiting state before script exists
    expect(screen.queryByLabelText('Assistant Shortcuts')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Live carousel preview' })).toBeInTheDocument();
    expect(screen.getByText('Menunggu Script')).toBeInTheDocument();
    expect(screen.getByText('Live Preview Belum Aktif')).toBeInTheDocument();

    // 2. Open (+) Add attachment menu
    await user.click(screen.getByRole('button', { name: 'Add attachment' }));
    expect(screen.getByRole('menuitem', { name: /Input Script Manual/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // 3. Antigravity-style Model Picker shows only connected models + Built-in Cozel Agent
    await user.click(screen.getByRole('button', { name: 'Select AI model' }));
    expect(screen.getByRole('menuitemradio', { name: /Cozel Agent/i })).toBeInTheDocument();
    expect(screen.queryByRole('menuitemradio', { name: /GPT-4\.1/i })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');

    // 4. Select AI role beside model picker, and verify AI Skills moved to Settings Drawer -> AI & Sync
    await user.click(screen.getByRole('button', { name: 'Select AI role' }));
    expect(screen.getByRole('menuitemradio', { name: /Brand Storyteller/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: /Workspace Settings/i }));
    await user.click(await screen.findByRole('button', { name: /AI & Sync/i }));
    expect(await screen.findByRole('button', { name: /Upload SKILL\.md/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close settings' }));

    const chatInput = screen.getByLabelText('Paste CSV, TXT, or JSON script');

    // 5. Greeting "haloo" gets a warm natural chat reply (not treated as a carousel topic)
    await user.type(chatInput, 'haloo{Enter}');
    expect(await screen.findByText(/mau bahas topik apa/i, {}, { timeout: 6000 })).toBeInTheDocument();

    // 6. Topic -> natural discovery -> brief reply -> script generation & Live Preview
    await user.click(chatInput);
    await user.paste('Strategi konten Instagram untuk UMKM');
    await user.keyboard('{Enter}');
    expect(await screen.findByText(/objective-nya mau mengejar apa/i, {}, { timeout: 6000 })).toBeInTheDocument();

    await user.click(chatInput);
    await user.paste('Edukasi untuk UMKM, objective save, Instagram 7 slide, gaya aku-kamu, cantumkan @dinur');
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('button', { name: /Generate 7 Slides/i }, { timeout: 6000 })).toBeEnabled();
    expect(screen.getByText(/Script Carousel • 7 Slide/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Salin Script/i })).toBeInTheDocument();
    expect(screen.queryByText('Live Preview Belum Aktif')).not.toBeInTheDocument();

    // 7. /prompt produces streaming copy-ready prompt card
    await user.click(chatInput);
    await user.paste('/prompt');
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Prompt Lengkap Siap Salin', {}, { timeout: 6000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Salin Prompt Lengkap/i })).toBeInTheDocument();
  }, 30000);
});
