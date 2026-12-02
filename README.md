# Givaudan Atelier — le site

> Projet réalisé pour le **Hackathon HETIC × Givaudan 2026**.
> API associée : [atelier-rag-api](https://github.com/Hetic-Hackathon-Givaudan-2026-Adam/atelier-rag-api)

**Givaudan Atelier** est un prototype de plateforme de commande intelligente de fragrances :

- **Espace client** : le client décrit son projet en conversation (ou importe son brief), reçoit 3 assemblages
  tirés de la banque de créations invendues de Givaudan, demande un échantillon ou un échange avec un expert,
  puis suit ses projets, ses commandes et ses messages avec sa commerciale.
- **Espace commercial** : la commerciale voit ses clients et leurs projets, les prochaines actions à mener
  (relance, devis, commande en volume) et répond aux messages.

## Démo en ligne

👉 **https://claude.ai/artifact/VpLQhAtaY8RcQhq6XHQYSR**

La démo en ligne tourne en **mode simulation** : les réponses de l'assistant sont scriptées, aucune IA n'est appelée.
Les données sont gardées dans le navigateur (`localStorage`). Le bouton « Réinitialiser la démo » remet tout à zéro.

## Lancer en local

Depuis le dossier `atelier-site`, renseigner la configuration publique et démarrer le serveur Python :

```bash
export SUPABASE_URL='https://votre-projet.supabase.co'
export SUPABASE_ANON_KEY='votre-clé-publique'
export ATELIER_API_URL='http://127.0.0.1:8001'
export ATELIER_CHAT_URL='http://127.0.0.1:8000'
python3 server.py
```

Ouvrir **http://localhost:5500**. Le serveur injecte ces paramètres publics dans le navigateur.
L’adresse du site doit figurer dans `ALLOWED_ORIGINS` côté FastAPI. La configuration Supabase
et les migrations sont nécessaires aux espaces authentifiés.

## Connexion à l’IA locale

La conversation « Créer un projet » appelle le moteur **givaudan-ai-challenge** (`ATELIER_CHAT_URL`,
port 8000 par défaut, `POST /atelier/chat`). Le client décrit son projet librement et peut
corriger le brief dans le chat. Le site conserve le brief courant et attend sa validation avant
d’afficher les fragrances. Pendant une réponse, « Arrêter » interrompt l’attente et l’envoi
d’une correction rend le tour en cours caduc. Le choix d’une fragrance ouvre un récapitulatif
d’échantillon à confirmer avec une adresse de livraison. Sauvegarde, import de brief et
suppression de compte restent sur `ATELIER_API_URL` (ou Supabase en direct si elle est absente).

La conversation appelle FastAPI en priorité. Avant l’établissement d’un brief IA, si l’API est
injoignable, dépasse le délai ou signale qu’Ollama a échoué, le moteur du navigateur peut prendre
le relais après vérification de la session Supabase. Chaque réponse concernée porte la mention
« Mode simulation ». Une conversation avec un brief IA affiche une erreur réessayable si le service
devient indisponible.
Les tours simulés restent en mémoire et ne créent aucun projet, message ou envoi.
Les erreurs d’authentification, de droits et de persistance restent visibles.
L’import de document reste traité par l’API selon sa configuration Ollama.

## Organisation du code

| Dossier / fichier | Contenu |
|---|---|
| `*.html` | Les pages : accueil, connexion, créer un projet, mes projets, commandes, messages, mon profil, espace commercial |
| `js/` | Un fichier par page, plus `api.js` (client de l'API), `assistant.js` (moteur simulé), `store.js` (accès aux données Supabase) |
| `css/` | Styles, un fichier par page plus `style.css` commun |
| `frames/`, `video.mp4` | Animation de la page d'accueil |

## Équipe

À compléter

## Déployer Mon profil

Appliquer les scripts Supabase manquants dans l’ordre, jusqu’à `supabase/08_profile_integration.sql`.
Configurer la redirection `/profil` dans Supabase Auth pour les confirmations de changement d’adresse.
Le backend doit disposer de `SUPABASE_SERVICE_ROLE_KEY` dans son environnement pour activer la suppression de compte.
