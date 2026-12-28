# Luma Studio

Back-office des réseaux sociaux de Luma : stratégie mensuelle (Instagram, Facebook, TikTok, Pinterest), production des visuels dans Figma par Claude, aperçus animés et export MP4.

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
| `ROUTINE_PROD_URL`, `ROUTINE_PROD_TOKEN` | Fire URL et jeton de la routine Production (lot 2) |
| `ROUTINE_EVOL_URL`, `ROUTINE_EVOL_TOKEN` | Fire URL et jeton de la routine Évolutions (lot 3) |
| `GITHUB_TOKEN` | jeton GitHub limité au dépôt (lot 3, voir « Recommandations et versions ») |
| `NOTION_TOKEN` | clé de l'intégration Notion (voir « Notion ») |

3. **Deploy**. Après chaque ajout ou modification de variable : **Deployments → ⋯ → Redeploy**.

### 3. Premier compte
Dans Supabase : **Authentication → Users → Add user → Create new user**, avec ton e-mail, un mot de passe et « Auto Confirm User » coché. Ensuite, chaque membre crée les comptes des autres depuis la page **Équipe** (mot de passe provisoire à transmettre, modifiable dans **Mon compte**). Mot de passe oublié : un autre membre clique sur « Nouveau mot de passe » dans **Équipe**.

### 4. Reprise des données de l'ancien studio
Dans l'ancien Luma Studio (artefact claude.ai) : **Exporter pour la migration** (bas du menu) → ZIP. Dans la nouvelle app : **Réglages → Reprendre les données de l'ancien studio** → dépose le ZIP.

## Brancher le moteur Claude (lot 2)

Claude travaille dans une **routine Claude Code** : à chaque lancement depuis l'app, il clone ce dépôt, lit la skill `.claude/skills/luma-social-creator`, écrit dans Supabase avec `scripts/studio.mjs` et crée les visuels dans Figma.

### 1. GitHub dans Claude Code
Sur [claude.ai/code](https://claude.ai/code), connecte GitHub et autorise le dépôt `luma-studio` (la routine en a besoin pour cloner le code).

### 2. Clé secrète Supabase
Supabase → **Project Settings → API Keys** → onglet des clés publishable/secret → **Create new secret key** (nom : `claude-routine`). Copie la valeur `sb_secret_…`.

### 3. Environnement cloud « Luma Studio »
Sur claude.ai/code, ouvre le sélecteur d'environnement → **Add environment** (ou modifie le tien) :
- **Network access** : Limited, « Allow package managers » coché, **Allowed domains** : `figma.com`, `*.figma.com`.
- **Environment variables** : `STUDIO_SUPABASE_URL=https://xxxx.supabase.co` (l'URL de ton projet).
- **Setup script** : `pip install --break-system-packages numpy pillow`
- **Network secrets → Add secret** : site `xxxx.supabase.co` ; en-tête **`apikey`**, **sans préfixe** (supprime « Bearer ») ; valeur = la clé `sb_secret_…`. La clé n'est jamais visible par Claude : le proxy l'ajoute aux requêtes vers Supabase.

### 4. Routine « Luma Studio — Production »
[claude.ai/code/routines](https://claude.ai/code/routines) → **New** :
- Dépôt : `luma-studio` ; environnement : **Luma Studio** ;
- Instructions : le texte de `ROUTINE.md` ;
- **Connecteurs** : garde **Figma** (et retire les autres) ;
- **Trigger : API** → enregistre, copie la **Fire URL**, clique **Generate token** et copie le jeton (affiché une seule fois).

### 5. Vercel
Ajoute `ROUTINE_PROD_URL` (la Fire URL) et `ROUTINE_PROD_TOKEN` (le jeton), puis **Redeploy**. Les boutons « Lancer » de l'app déclenchent alors la routine ; le lancement automatique du 15 aussi.

### 6. Premier test
Ouvre un mois dans **Stratégie**, écris un brief court et clique **Lancer la proposition**. Le suivi du lancement est sur claude.ai/code/routines (chaque lancement = une session).

## Début du calendrier
Supabase → **SQL Editor** → colle `supabase/migrations/0006_debut_calendrier.sql` → **Run**. Le studio commence en **janvier 2027** (modifiable dans **Réglages → Calendrier et stratégie automatique**) : les mois d'avant sont masqués de la stratégie, des batchs (rangés dans « Archives »), du tableau de bord, de la liste À faire, de la publication et de l'assistant. Rien n'est supprimé.

## Tableaux Pinterest choisis par Claude
Supabase → **SQL Editor** → colle `supabase/migrations/0010_tableaux_pinterest.sql` → **Run**.

Réglages → Buffer → **Tableau de chaque épingle** : « Claude choisit selon le contenu » (par défaut) ou « Toujours le même tableau ». En automatique, à la planification, Claude lit l'épingle (accroche, légende, rubrique) et la range dans le tableau thématique le plus pertinent du compte Pinterest. Dans **Publication**, chaque épingle affiche son tableau : bouton « Choisir les tableaux Pinterest » pour voir les choix avant de planifier, et liste pour corriger à la main (un choix de l'équipe n'est plus jamais changé par Claude). Utilise la clé `ANTHROPIC_API_KEY` déjà en place (modèle rapide `claude-haiku-5-5`, modifiable avec `ANTHROPIC_FAST_MODEL`). Le tableau de secours sert si le choix automatique est indisponible.

## Visuels à fournir (livres, produits, logos)
Supabase → **SQL Editor** → colle `supabase/migrations/0008_visuels_manquants.sql` → **Run**.

Quand une créa a besoin d'un visuel que Claude ne doit pas inventer (couverture du livre du mois, produit, logo d'un partenaire…), il réserve l'emplacement dans Figma et le contenu passe en **Visuel à fournir** (alerte Slack de fin de design, liste À faire, filtre « À fournir » du batch). Dans le batch : **Déposer le visuel** → infos du livre (titre, auteur·rice, éditeur…) et consignes → glisse le fichier (JPEG, PNG ou WebP, 15 Mo max.) → **Envoyer à Claude et lancer la génération**. Claude récupère le fichier, l'intègre à la place de l'emplacement et réexporte la créa. Rien n'est récupéré automatiquement sur le web.

## Validation des contenus
Supabase → **SQL Editor** → colle `supabase/migrations/0013_validation.sql` → **Run**.

Un contenu prêt est **À valider**, puis **Validé**, puis **Programmé** (Buffer). **Batchs → Mode validation** (tous les batchs ou un seul) montre chaque post en plein écran avec sa légende ; les vidéos se lancent seules. **Valider** (V), **Refuser** (R) avec un commentaire, **Passer** (P), **Annuler** (Z), flèches pour les slides. Les refus passent « À reprendre » ; le bilan de fin propose de lancer les corrections. Une nouvelle génération ou une légende modifiée remet le contenu « À valider ». Planifier un contenu non validé reste possible, avec une confirmation pour l'envoi groupé.

## Labo de modèles
Supabase → **SQL Editor** → colle `supabase/migrations/0007_labo.sql` → **Run**. Rien d'autre à configurer (même routine « Production »).

- **Labo** (menu Produire) : les modèles proposés par Claude, avec un aperçu (démo + titre long) et un lien Figma. **Valider** fait entrer le modèle dans les créations, **Refuser** l'écarte ; le commentaire est relu au run suivant. **Catalogue** : modèles validés, nombre de contenus qui les utilisent et taux d'engagement de leurs posts publiés (vs la moyenne du compte). **Lancer un run** : nombre de modèles et ce que l'équipe veut explorer.
- Run automatique chaque mois (le 5 par défaut, 6 modèles) : **Réglages → Labo**. Alerte Slack quand les modèles sont prêts (interrupteur « Design »).
- En production, Claude mélange recettes de base et modèles validés (70 % éprouvé / 20 % variations / 10 % nouveautés, jamais deux couvertures identiques d'affilée), contrôle chaque slide (styles, couleurs, marges) et enregistre son empreinte : c'est ce qui alimente le rapport créatif utilisé par la stratégie et le labo.
- Run 1 (avant le lancement) : 13 modèles sur la page Figma « 🧪 Labo — run 1 ».

## Facebook
1. Supabase → **SQL Editor** → colle `supabase/migrations/0005_facebook.sql` → **Run** (réseau autorisé, volumes Facebook par défaut, réglage « Réseaux actifs », libellés Slack).
2. Tant que la page Facebook n'est pas connectée dans Buffer, laisse Facebook désactivé dans **Réglages → Réseaux actifs** (un brief peut quand même le cocher).
3. Quand l'offre Buffer le permet : connecte la page Facebook dans Buffer, puis **Réglages → Buffer** → choisis-la pour Facebook → **Enregistrer les comptes**, et active Facebook dans **Réseaux actifs**.

Facebook reprend les formats d'Instagram : post, carrousel (publié en album multi-photos), story (un post par écran) et reel. Volumes réglables par genre comme pour Instagram.

## Buffer et tableau de bord
1. Supabase → **SQL Editor** → colle `supabase/migrations/0004_buffer.sql` → **Run**.
2. Vercel → **Settings → Environment Variables** → `BUFFER_API_KEY` = la clé personnelle Buffer (Production + Preview) → **Redeploy**.
3. Studio → **Réglages → Buffer** : choisis l'organisation, le compte de chaque réseau, le tableau Pinterest (et le lien des épingles), **Enregistrer les comptes**, puis **Actualiser les statistiques**.

- **Tableau de bord** (page d'accueil) : KPI des 30 derniers jours vs les 30 d'avant par réseau (vues, portée, interactions, taux d'engagement, enregistrements, nouveaux abonnés, posts), meilleurs posts, avancement de la production, 7 prochains jours, et la liste **À faire** (brief à écrire avant le lancement auto, propositions à trier, production à lancer, contenus en erreur, vidéos à générer, contenus à planifier, publications en échec…).
- **Publication** : par mois, état de chaque contenu retenu et bouton **Planifier sur Buffer** (le navigateur compose les visuels en JPEG, le serveur les envoie à Buffer puis programme le post à la date et l'heure de la stratégie, heure de Madrid, en publication automatique). Carrousel = un post multi-images ; story = un post par écran ; reel et TikTok = la dernière vidéo du studio vidéo ; Pinterest = première image + titre + lien. Replanifier / Retirer sur chaque ligne.
- Statistiques et états (publié, en échec) rafraîchis chaque matin par la tâche quotidienne et à la demande (au plus toutes les 10 min). Alerte Slack quand tous les contenus retenus d'un mois sont planifiés (interrupteur « Publication »).

## Notion
Les contenus du studio et la base Notion de l'équipe sont reliés dans les deux sens.

1. Supabase → **SQL Editor** → colle `supabase/migrations/0012_notion.sql` → **Run**.
2. Notion (administrateur·rice) : crée une **intégration interne** (lecture, modification et ajout de contenu), puis ouvre la base → **••• → Connexions** → ajoute l'intégration.
3. Vercel → **Settings → Environment Variables** → `NOTION_TOKEN` = la clé de l'intégration (Production + Preview) → **Redeploy**.
4. Studio → **Réglages → Notion** : vérifie les colonnes reconnues, **Voir ce qui va changer**, **Synchroniser maintenant**, puis coche la synchronisation automatique.

- **Colonnes** reconnues par leur nom : titre, État, Date, Réseau, Format, Légende, Lien studio (URL). Une colonne ou un choix absent est ignoré ; le studio ne modifie jamais la structure de la base.
- **Studio → Notion** : chaque contenu retenu a sa ligne. L'état passe à « en cours », « à modifier », « programmé » ou « publié » selon la production et Buffer ; « validé par Myriam » n'est jamais posé par le studio.
- **Notion → studio** : une nouvelle ligne datée devient une proposition du mois (retenue d'office si elle est validée). Les lignes sans date sont listées dans les réglages ; celles déjà programmées ou publiées ne sont pas importées.
- En production, seules la date (dans le même mois) et la légende sont reprises de Notion ; plus rien une fois le contenu planifié. En cas de changement des deux côtés, rien n'est écrasé : la ligne est à vérifier dans les réglages.
- Rien n'est supprimé d'un côté quand on supprime de l'autre.

## Assistant IA
1. Vercel → projet → **Settings → Environment Variables** → **Add** : nom `ANTHROPIC_API_KEY`, valeur = la clé (sk-ant-…), cocher **Production** et **Preview** → **Save**.
2. **Deployments → ⋯ → Redeploy** (la variable n'est prise en compte qu'au déploiement suivant).
3. Dans le studio : bouton **Assistant** en haut à droite de chaque page (ou Ctrl/⌘ + J).

L'assistant lit tout le studio (mois, propositions, batchs, lancements, réglages) et peut agir : modifier un brief, retenir ou écarter des propositions, en ajouter ou en modifier, lancer une stratégie, lancer ou relancer une production, demander une modification de créa. Chaque action affiche une carte « Confirmer / Annuler » avant d'être exécutée, au nom de la personne connectée. La clé reste côté serveur ; la conversation vit dans l'onglet (bouton + pour en commencer une nouvelle). Les statistiques de performance arriveront avec Buffer.

## Alertes Slack (lot 4)
1. Supabase → **SQL Editor** → colle `supabase/migrations/0003_alertes_slack.sql` → **Run** (active l'extension `pg_net` et crée les déclencheurs).
2. Slack : api.slack.com/apps → **Create New App** → **From scratch** → **Incoming Webhooks** (activer) → **Add New Webhook to Workspace** → channel dédié → copier l'adresse `https://hooks.slack.com/services/…`.
3. Studio → **Réglages → Alertes Slack** : colle l'adresse, **Enregistrer**, puis **Envoyer un test**.

Les alertes partent de la base dès qu'un statut change (stratégie prête / mise à jour / en échec, lancement automatique du mois suivant, design terminé / partiel / en échec), avec un bouton vers la bonne page du studio. L'adresse du webhook reste côté serveur (table `slack_config`, illisible depuis le navigateur).

## Ce que fait l'app (lot 1)
- **Stratégie** : vue d'ensemble sur 12 mois, sélection de plusieurs mois et lancement. Par mois : brief (sujets imposés par réseau et date, recommandations, à éviter, rythme, réseaux), un calendrier par réseau coché (Instagram, Facebook, TikTok, Pinterest), liste, tendances, ajouts à la main, mise à jour ou relance complète (« Tout refaire »), puis création du batch de production.
- **Batchs** : créés depuis une stratégie (« Lancer la production »), grille ou liste, filtres par réseau, aperçus animés, ZIP des images par réseau, studio vidéo MP4, demandes de modification.
- **Réglages** : volumes mensuels par réseau et par rythme (et par type pour Instagram), stratégie automatique (le 15 par défaut, pour le mois suivant), alertes Slack, clé Figma, reprise des données.
- **Équipe** : création des comptes (e-mail et mot de passe provisoire), nouveau mot de passe, retrait d'accès ; pas de rôles. **Mon compte** : changer son mot de passe.

Formats : Instagram et Facebook post et carrousel (album Facebook) 1080×1350, story et reel 1080×1920 ; TikTok vidéo 1080×1920 ; Pinterest épingle 1000×1500.

## Recommandations et versions (lot 3)
L'équipe (dont l'experte marketing) écrit une demande dans **Recommandations** ; Claude la code sur une branche, ouvre une pull request et prépare une **version de test** Vercel ; on teste, puis **Mettre en ligne**, **Demander des retouches** ou **Refuser**. Rien ne change pour l'équipe avant la mise en ligne. **Versions** liste chaque mise en ligne et permet de revenir à une version précédente.

1. Supabase → **SQL Editor** → colle `supabase/migrations/0009_evolutions.sql` → **Run**.
2. Routine : claude.ai/code/routines → **New routine** « Luma Studio — Évolutions », en suivant `EVOLUTIONS.md` (même dépôt et même environnement que Production, déclencheur API). Copie la Fire URL et le jeton.
3. Jeton GitHub : github.com → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token** ; Repository access : *Only select repositories* → `luma-studio` ; Permissions : **Contents** Read and write, **Pull requests** Read and write, **Deployments** Read-only (Metadata est ajouté seul). Durée : 1 an (à renouveler).
4. Vercel → **Settings → Environment Variables** : `ROUTINE_EVOL_URL`, `ROUTINE_EVOL_TOKEN`, `GITHUB_TOKEN` (Production et Preview) → **Redeploy**.
5. Studio → **Réglages → Recommandations** : coche qui peut mettre en ligne (personne coché = tout le monde) ; **Réglages → Alertes Slack** : interrupteur « Recommandations ».

- Sans `GITHUB_TOKEN`, tout marche sauf la mise en ligne en un clic (fusionner la pull request sur GitHub puis « C'est en ligne ») et la page Versions.
- La version de test utilise la **même base de données** que le studio en ligne : tester sur des contenus sans importance. Si Claude a écrit une migration, elle est indiquée (bouton « Afficher le SQL ») et se lance avant de tester ; elle est conçue pour ne rien casser dans la version en ligne.
- Les versions de test Vercel demandent d'être connecté à Vercel (protection par défaut) : invite l'experte dans l'équipe Vercel, ou désactive la protection des Preview dans Vercel → Settings → Deployment Protection.
- **Revenir à une version** : Claude prépare une pull request qui annule les versions suivantes, à valider comme une évolution. En urgence : Vercel → Deployments → dernier déploiement qui marchait → **Instant Rollback**.

## Prochains lots
- Rien de prévu : les nouvelles idées passent par **Recommandations**.
