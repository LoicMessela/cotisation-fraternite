export const ONBOARDING_STORAGE_KEY = 'fraternite_onboarding_seen_v1';
export const REPLAY_ONBOARDING_EVENT = 'fraternite:replay-onboarding';

export type OnboardingStepId =
  | 'join'
  | 'pot'
  | 'solidarity_loans'
  | 'roles';

export interface OnboardingStep {
  id: OnboardingStepId;
  badge: string;
  title: string;
  description: string;
  highlights: readonly [string, string];
}

export const ONBOARDING_STEPS_FR: readonly OnboardingStep[] = [
  {
    id: 'join',
    badge: 'Étape 1 · Accès rapide',
    title: 'Rejoignez le groupe en un clic',
    description:
      'Ouvrez le lien d’invitation partagé sur WhatsApp et touchez Rejoindre. Aucun compte ni empreinte requis.',
    highlights: ['Lien direct WhatsApp', 'Lecture seule immédiate'],
  },
  {
    id: 'pot',
    badge: 'Étape 2 · Séance mensuelle',
    title: 'Cagnotte mensuelle et nourriture',
    description:
      'Suivez en temps réel qui a cotisé 500 € (plein ou partagé), les 10 € de nourriture et la remise au bénéficiaire.',
    highlights: ['7 000 € suivis en direct', 'Parts pleines ou partagées'],
  },
  {
    id: 'solidarity_loans',
    badge: 'Étape 3 · Entraide et prêts',
    title: 'Caisse de secours et prêts à 5 %',
    description:
      'Consultez le solde de la caisse annuelle (250 €) et suivez les prêts (5 % par 2 mois) avec rappels avant échéance.',
    highlights: ['Solde visible par tous', 'Rappels avant échéance'],
  },
  {
    id: 'roles',
    badge: 'Étape 4 · Gouvernance',
    title: 'Votre rôle, votre tranquillité',
    description:
      'Les membres consultent tout librement en lecture seule. Le Bureau et le Super Admin se connectent par code PIN pour enregistrer les séances.',
    highlights: ['Membre · Lecture seule', 'Bureau & Super Admin · Code PIN'],
  },
];

export function hasSeenOnboarding(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
}

export function resetOnboardingSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
