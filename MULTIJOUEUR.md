# Exploitation du multijoueur

Le site sur Vercel utilise la variable de build publique `DUEL_SERVER_URL`. Render héberge un seul processus Node à Francfort, avec `npm ci --omit=dev` et `node server/start.mjs`. Le serveur attend `DUEL_DATABASE_URL` vers la connexion directe Neon et `DUEL_ALLOWED_ORIGINS` pour les origines HTTPS du frontend. Le secret reste dans les variables du service.

Les positions et les événements de jeu circulent entre les deux WebSockets dans le même processus. Les salons actifs sont en mémoire. Un enregistrement asynchrone agrège les changements de chaque salon. Les nouvelles tentatives sont espacées par salon et la file reste bornée. Un redémarrage soudain pendant une interruption prolongée de Neon peut perdre les changements en attente. En cas d'arrêt normal, le processus tente de vider cette file avant d'émettre une fermeture WS 1012. Le proxy peut signaler une fermeture 1006 à la place.

Le service Render `le-sat-et-la-chouris-duel` déploie sur demande depuis `multiplayer-stability`. Intégrer d'abord la révision serveur testée sur cette branche, puis déclencher un déploiement hors duel actif. Le frontend reste déployé depuis `main`.

- `npm run check:duel` vérifie les règles et le protocole localement.
- `npm run check:hosted -- 0` vérifie la création, les achats, la reconnexion, le ramassage et une capture retardée sur Render et Neon.
- `npm run check:hosted -- -1` vérifie la restauration d'un achat après redémarrage du service. Redéployer Render après le message `ready-for-restart` sur un créneau sans joueurs.
- `npm run check:hosted -- 3600` garde deux WebSockets ouverts pendant une heure et mesure leurs positions reçues, leurs pings et les corrections.
- Le workflow manuel **Duel d’endurance en production** exécute ce même test depuis GitHub Actions et conserve les résultats dans les journaux du job.
- Le protocole 7 ajoute les secteurs de recherche, le contrôle territorial et les relais. Les anciennes invitations nécessitent un nouveau salon. Les réglages de traque, de capture et de territoire sont définis dans `src/tracking.js`, `src/duel-rules.js` et `src/territory-rules.js`.
- `/health` expose les compteurs agrégés du transport et de la sauvegarde. L'option **Afficher les détails réseau**, dans les paramètres du jeu, affiche la gigue, l'âge de la dernière position, les corrections et le dernier code WebSocket.

Le plan Render gratuit se met en veille pendant les périodes d'inactivité. L'ouverture du premier salon peut alors prendre le temps d'un démarrage à froid.
