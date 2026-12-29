'use client';

/**
 * Diário da Riqueza — página única (SPA local-first).
 * Onboarding → AppShell com views comutadas por Zustand.
 */

import { useSyncExternalStore, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useAppStore } from '@/stores/useAppStore';
import { LandingPage } from '@/components/landing/LandingPage';
import { Onboarding } from '@/components/onboarding/Onboarding';
import { AppShell } from '@/components/layout/AppShell';
import { Dashboard } from '@/components/dashboard/Dashboard';
// Views pesadas fora do bundle inicial (landing não baixa painel/gráficos/
// exportadores): cada uma vira chunk próprio, carregado ao navegar.
const ViewLoading = () => (
  <div className="space-y-4" role="status" aria-label="Carregando tela">
    <Skeleton className="h-8 w-56" />
    <Skeleton className="h-40 w-full" />
    <Skeleton className="h-40 w-full" />
  </div>
);
const PanelView = dynamic(() => import('@/components/panel/PanelView').then((m) => m.PanelView), { loading: ViewLoading });
const DiaryView = dynamic(() => import('@/components/diary/DiaryView').then((m) => m.DiaryView), { loading: ViewLoading });
const GoalsView = dynamic(() => import('@/components/goals/GoalsView').then((m) => m.GoalsView), { loading: ViewLoading });
const BudgetView = dynamic(() => import('@/components/budget/BudgetView').then((m) => m.BudgetView), { loading: ViewLoading });
const LibraryView = dynamic(() => import('@/components/library/LibraryView').then((m) => m.LibraryView), { loading: ViewLoading });
const StatsView = dynamic(() => import('@/components/stats/StatsView').then((m) => m.StatsView), { loading: ViewLoading });
const AchievementsView = dynamic(() => import('@/components/achievements/AchievementsView').then((m) => m.AchievementsView), { loading: ViewLoading });
const SettingsView = dynamic(() => import('@/components/settings/SettingsView').then((m) => m.SettingsView), { loading: ViewLoading });
const HelpView = dynamic(() => import('@/components/help/HelpView').then((m) => m.HelpView), { loading: ViewLoading });
const TourGuide = dynamic(() => import('@/components/shared/TourGuide').then((m) => m.TourGuide));
const OutreachDialogs = dynamic(() => import('@/components/support/OutreachDialogs').then((m) => m.OutreachDialogs));
const PrintJournal = dynamic(() => import('@/components/print/PrintJournal').then((m) => m.PrintJournal));
import { XPCelebration } from '@/components/shared/ui-kit';
import { useDailyReminder, useAutoBackup } from '@/hooks/useReminder';
import { seedExampleData } from '@/db/seed';
import { Skeleton } from '@/components/ui/skeleton';

export default function Home() {
  const onboarded = useAppStore((s) => s.onboarded);
  const view = useAppStore((s) => s.view);
  const celebration = useAppStore((s) => s.celebration);
  const clearCelebration = useAppStore((s) => s.clearCelebration);
  const tourDone = useAppStore((s) => s.tourDone);
  const tourOpen = useAppStore((s) => s.tourOpen);
  const setTourOpen = useAppStore((s) => s.setTourOpen);
  const landingSeen = useAppStore((s) => s.landingSeen);
  const setLandingSeen = useAppStore((s) => s.setLandingSeen);
  const landingOpen = useAppStore((s) => s.landingOpen);
  const setLandingOpen = useAppStore((s) => s.setLandingOpen);

  // Hidratação do store persistido: server-snapshot false, client true pós-mount
  const hydrated = useSyncExternalStore(
    (cb) => useAppStore.persist.onFinishHydration(() => cb()),
    () => useAppStore.persist.hasHydrated(),
    () => false,
  );

  useDailyReminder();
  useAutoBackup();

  // Tour guiado: abre automaticamente na 1ª visita pós-onboarding (dashboard)
  useEffect(() => {
    if (!hydrated || !onboarded || tourDone || tourOpen) return;
    if (view !== 'dashboard') return;
    const t = setTimeout(() => setTourOpen(true), 900);
    return () => clearTimeout(t);
  }, [hydrated, onboarded, tourDone, tourOpen, view, setTourOpen]);

  // Dados de exemplo: semeia no boot se ainda não foram semeados (idempotente).
  // Cobre usuários que onboardaram antes da feature existir — o app nunca fica vazio.
  useEffect(() => {
    if (!hydrated || !onboarded) return;
    seedExampleData().catch((e) => console.error('Falha ao semear exemplos:', e));
  }, [hydrated, onboarded]);

  // Atalho /?apresentacao=1 (redirect de /landing): reabre a apresentação para
  // quem já está onboardado. Visitantes novos já veem a landing naturalmente.
  // A URL é limpa em seguida para o parâmetro não reabrir a landing após o
  // onboarding terminar.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('apresentacao') !== '1') return;
    window.history.replaceState(null, '', window.location.pathname);
    if (useAppStore.getState().onboarded) setLandingOpen(true);
  }, [setLandingOpen]);

  if (!hydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="w-full max-w-md space-y-4 px-6">
          <Skeleton className="h-12 w-12 rounded-xl" />
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      </div>
    );
  }

  // Landing aberta manualmente (Configurações) — usuários já onboardados
  if (landingOpen) {
    return (
      <LandingPage
        enterLabel="Abrir meu Diário"
        onEnter={() => setLandingOpen(false)}
        onExit={() => setLandingOpen(false)}
      />
    );
  }

  // Visitante novo: landing → "Começar gratuitamente" → onboarding
  if (!onboarded) {
    if (!landingSeen) {
      return <LandingPage onEnter={() => setLandingSeen(true)} />;
    }
    return <Onboarding />;
  }

  return (
    <>
      <AppShell>
        {view === 'dashboard' && <Dashboard onOpenEntry={() => useAppStore.getState().setView('diario')} />}
        {view === 'painel' && <PanelView />}
        {view === 'diario' && <DiaryView />}
        {view === 'sonhos' && <GoalsView />}
        {view === 'orcamento' && <BudgetView />}
        {view === 'biblioteca' && <LibraryView />}
        {view === 'estatisticas' && <StatsView />}
        {view === 'conquistas' && <AchievementsView />}
        {view === 'ajuda' && <HelpView />}
        {view === 'config' && <SettingsView />}
      </AppShell>

      {/* Tour guiado de primeira visita (também acionável em Ajuda/Configurações) */}
      <TourGuide />

      {/* Pop-ups de apoio e de divulgação do site (cadência 7 dias, 1x/sessão) */}
      <OutreachDialogs />

      {/* Layout físico impresso (só aparece na impressão) */}
      <PrintJournal />

      {/* Celebração de XP */}
      <XPCelebration celebration={celebration} onDone={clearCelebration} />
    </>
  );
}
