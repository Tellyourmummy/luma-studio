import type { Evolution } from './types';

export const EVOL_KIND: Record<Evolution['kind'], string> = {
  fonctionnalite: 'Nouvelle fonctionnalité', skill: 'Créations et stratégie (skill)', correction: 'Correction d’un problème', retour: 'Retour à une version', autre: 'Autre',
};
export const EVOL_STATUS: Record<Evolution['status'], string> = {
  nouvelle: 'Envoyée à Claude', en_cours: 'Claude code', a_preciser: 'Question de Claude', a_valider: 'À tester et valider', en_ligne: 'En ligne', refusee: 'Refusée', erreur: 'Erreur',
};
export const evolTitle = (e: Pick<Evolution, 'title' | 'request'>) => e.title || (e.request.split('\n')[0].slice(0, 90) + (e.request.length > 90 ? '…' : ''));
