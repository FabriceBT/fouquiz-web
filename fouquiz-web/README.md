# Fouquiz (React + Supabase + Vercel) – étape 3

Bibliothèque en libre-service : quiz à tout moment, chrono et points calculés par la base,
classement hebdomadaire, QR code à partager.

## Mise en ligne
1. **Supabase** : créer un projet (région Europe), puis *SQL Editor* : exécuter `supabase/01_schema.sql`, puis `supabase/02_demo.sql`, puis `supabase/03_direct.sql`, puis `supabase/04_admin.sql`.
2. Relever l'URL du projet et la clé publique (`anon` / `publishable`). Ne jamais utiliser la clé secrète.
3. **GitHub** : créer un dépôt `fouquiz-web` et y envoyer ces fichiers.
4. **Vercel** : *Add New > Project*, importer le dépôt (preset Vite), ajouter les variables
   `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`, puis *Deploy*.

## Variante : déployer avec la CLI Vercel (depuis le dossier du projet)
    npm install --global vercel@latest
    vercel login
    vercel link
    vercel env add VITE_SUPABASE_URL production
    vercel env add VITE_SUPABASE_ANON_KEY production
    vercel --prod
Facultatif, pour Claude Code : `vercel setup plugin` puis `vercel mcp --clients "Claude Code"`.

## En local (Node 20.19+ ou 22.12+)
    copy .env.example .env     (puis remplir les deux valeurs)
    npm install
    npm run dev

## Créer votre compte organisateur (une fois)
1. Supabase > *Authentication > Users > Add user* : e-mail et mot de passe (cocher « Auto Confirm User »).
2. *SQL Editor* : `insert into public.admins select id from auth.users where email = 'VOTRE_EMAIL';`
3. Conseillé : *Authentication > Sign In / Providers*, désactiver les inscriptions.

## Gérer les quiz
En bas de l'accueil, **Espace organisateur** (`/admin`) : créer, modifier, supprimer, publier, lancer une partie.

**Reprendre vos quiz actuels** : dans l'ancienne application, *Mes quiz* > télécharger la sauvegarde ZIP,
puis `/admin` > *Importer une sauvegarde*. Les quiz contenant des questions « ordre » ou « point sur image »
ne sont pas importés (ils sont listés). Un quiz déjà présent n'est pas dupliqué.

## Partie en direct
`/admin` > **📺 Partie** (bouton d'organisation d'une partie) : QR code et code à 6 chiffres. L'écran organisateur reste
lié à l'appareil qui a créé la partie. Chaque écran interroge Supabase une fois par seconde (au plus 1 s de décalage).
En mode automatique, la partie avance même écran organisateur fermé, tant qu'un joueur a la page ouverte.
Seul l'organisateur connecté peut créer une partie.

## Offres gratuites
- Supabase met en pause un projet gratuit peu actif pendant 7 jours. `api/ping.js` fait une lecture par jour,
  sans garantie que cela suffise ; un projet en pause se relance depuis le tableau de bord.
- Vercel Hobby est réservé à un usage personnel non commercial.

## Pas encore repris de la version Python
questions « ordre » et « point », joker, équipes, quiz du jour, revue des réponses, export Excel, PWA.

## Limite connue
Comme dans la bibliothèque actuelle, on peut rejouer : quelqu'un qui a vu les corrections peut améliorer son score.
