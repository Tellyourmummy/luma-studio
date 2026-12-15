# Luma Studio

Back-office des réseaux sociaux de Luma : stratégie mensuelle (Instagram, TikTok, Pinterest), production des visuels dans Figma par Claude, aperçus animés et export MP4.

- **Vercel** héberge l'application (Next.js).
- **Supabase** gère les comptes (sur invitation), la base de données et le stockage des visuels.
- **Claude** (routine Claude Code « Production ») prépare les stratégies et crée les visuels. Branchement au lot 2.

## Mise en ligne (lot 1), tout depuis le navigateur

### 1. Supabase
1. Crée un projet sur supabase.com (région Europe).
2. **SQL Editor** → nouvelle requête → colle tout le fichier `supabase/migrations/0001_init.sql` → **Run**. On peut le relancer sans risque.
3. Relance aussi `supabase/migrations/0002_comptes_mot_de_passe.sql` (même méthode).
4. **Authentication → Sign In / Providers** : laisse le fournisseur Email activé et désactive « Allow new users to sign up » (personne ne peut créer de compte seul).
5. Connexion par e-mail et mot de passe : aucun lien par e-mail n'est utilisé, il n'y a rien à changer dans les modèles d'e-mail.
6. **Project Settings → API** : note l'URL du projet, la clé `anon` et la clé `service_role` (secrète).

> L'envoi d'e-mails par défaut de Supabase est très limité (quelques e-mails par heure). Pour une équipe, branche un SMTP (Brevo, Resend…) dans **Authentication → Emails → SMTP Settings**.

### 2. Vercel
1. **Add New → Project** → importe le dépôt GitHub `luma-studio`.
2. Variables d'environnement (voir `.env.example`) :

| Variable | Valeur |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL du projet Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | clé `anon` |
| `SUPABASE_SERVICE_ROLE_KEY` | clé `service_role` (jamais côté navigateur) |
| `NEXT_PUBLIC_SITE_URL` | l'adresse Vercel |
| `CRON_SECRET` | une longue chaîne aléatoire |
| `ROUTINE_PROD_URL`, `ROUTINE_PROD_TOKEN` | vides pour l'instant (lot 2) |

3. **Deploy**. Après chaque ajout ou modification de variable : **Deployments → ⋯ → Redeploy**.

### 3. Premier compte
Dans Supabase : **Authentication → Users → Add user → Create new user**, avec ton e-mail, un mot de passe et « Auto Confirm User » coché. Ensuite, chaque membre crée les comptes des autres depuis la page **Équipe** (mot de passe provisoire à transmettre, modifiable dans **Mon compte**). Mot de passe oublié : un autre membre clique sur « Nouveau mot de passe » dans **Équipe**.

### 4. Reprise des données de l'ancien studio
Dans l'ancien Luma Studio (artefact claude.ai) : **Exporter pour la migration** (bas du menu) → ZIP. Dans la nouvelle app : **Réglages → Reprendre les données de l'ancien studio** → dépose le ZIP.

## Ce que fait l'app (lot 1)
- **Stratégie** : vue d'ensemble sur 12 mois, sélection de plusieurs mois et lancement. Par mois : brief (sujets imposés par réseau et date, recommandations, à éviter, rythme, réseaux), trois calendriers (Instagram, TikTok, Pinterest), liste, tendances, ajouts à la main, mise à jour ou relance complète (« Tout refaire »), puis création du batch de production.
- **Batchs** : import Excel/CSV (colonnes Réseau, Type, Format, Légende, Mois, Date, Heure, Consignes), grille ou liste, filtres par réseau, aperçus animés, ZIP des images par réseau, studio vidéo MP4, demandes de modification.
- **Réglages** : volumes mensuels par réseau et par rythme (et par type pour Instagram), stratégie automatique (le 15 par défaut, pour le mois suivant), clé Figma, reprise des données.
- **Équipe** : création des comptes (e-mail et mot de passe provisoire), nouveau mot de passe, retrait d'accès ; pas de rôles. **Mon compte** : changer son mot de passe.

Formats : Instagram post et carrousel 1080×1350, story et reel 1080×1920 ; TikTok vidéo 1080×1920 ; Pinterest épingle 1000×1500.

## Prochains lots
- **Lot 2, moteur** : routine Claude Code « Production » (stratégie, mise à jour, relance complète, batchs), skill luma-social-creator versionnée dans ce dépôt, formats TikTok et Pinterest dans Figma, lancement automatique du 15.
- **Lot 3, recommandations et versions** : formulaire de demande d'évolution, routine « Évolutions » qui code la demande sur une branche, version de test Vercel à valider, historique et retour arrière.
- **Lot 4, Slack** : message à la fin d'une stratégie et à la fin d'un design.
