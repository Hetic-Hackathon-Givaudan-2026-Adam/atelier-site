# Givaudan Atelier — le site

> Projet réalisé pour le **Hackathon HETIC × Givaudan 2026**.
> API associée : [atelier-rag-api](https://github.com/Hetic-Hackathon-Givaudan-2026-Adam/atelier-rag-api)

## Installation et démarrage rapide

**Prérequis** — Git, Python 3.10 ou supérieur avec `venv`, et un projet Supabase accessible.
Les scripts utilisent Linux ou WSL avec Bash, `curl`, `flock` et `nohup`. Ollama et le catalogue
Givaudan sont facultatifs pour démarrer les serveurs.

Depuis un dossier de travail commun, cloner les deux dépôts côte à côte :

```bash
git clone --branch adam/final-fixes https://github.com/Hetic-Hackathon-Givaudan-2026-Adam/atelier-site.git
git clone --branch adam/final-fixes https://github.com/Hetic-Hackathon-Givaudan-2026-Adam/atelier-rag-api.git
```

### Configurer Supabase et installer les dépendances

```bash
cd atelier-rag-api
cp -n .env.example .env
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

Dans `atelier-rag-api/.env`, renseigner `SUPABASE_URL` et `SUPABASE_ANON_KEY` avec l’URL et la
clé publique du même projet Supabase. Les origines par défaut sont `http://localhost:5500`
et `http://127.0.0.1:5500`. La clé privée `SUPABASE_SERVICE_ROLE_KEY` est facultative pour la
démo et sert uniquement à la suppression de compte côté FastAPI. Le fichier `.env` reste local.

Sur un projet Supabase neuf, appliquer `supabase/schema.sql`, puis `supabase/policies.sql`,
puis les fichiers numérotés de `02_domain_tables.sql` à `08_profile_integration.sql`
dans l’ordre. Sur un projet déjà configuré, appliquer les migrations manquantes.
Si la confirmation par e-mail est activée, définir l’URL du site dans Supabase Auth
et autoriser les redirections exactes `http://localhost:5500/connexion`
et `http://localhost:5500/profil`.

### Démarrer, vérifier et arrêter

Depuis le dossier `atelier-rag-api` utilisé ci-dessus :

```bash
cd ../atelier-site
./scripts/start.sh
./scripts/check.sh
./scripts/stop.sh
```

Ouvrir le site avant d’arrêter les serveurs.

| Service | Adresse |
|---|---|
| Frontend | http://localhost:5500 |
| API FastAPI et Swagger | http://127.0.0.1:8001/docs |
| État de l’API | http://127.0.0.1:8001/health |

Les scripts lisent le `.env` du backend. Les journaux sont dans `atelier-site/.atelier-run/`.
`check.sh` vérifie le frontend, FastAPI et la connectivité de Supabase Auth. Les résultats
sur Ollama, les modèles et le catalogue sont informatifs. `stop.sh` arrête les deux serveurs
démarrés par `start.sh`. Ollama se lance séparément si nécessaire.

### Démarrage manuel

Dans un premier terminal, depuis `atelier-rag-api` :

```bash
.venv/bin/python -m uvicorn app.main:app --env-file .env --host 127.0.0.1 --port 8001
```

Dans un second terminal, depuis `atelier-site`, reprendre uniquement les valeurs publiques
du `.env` backend :

```bash
export SUPABASE_URL='https://votre-projet.supabase.co'
export SUPABASE_ANON_KEY='votre-clé-publique'
export ATELIER_API_URL='http://127.0.0.1:8001'
python3 server.py
```

Sous Windows natif, utiliser deux fenêtres PowerShell. Pour l’API, suivre les commandes
Windows du README backend. Pour le site, depuis `atelier-site` :

```powershell
$env:SUPABASE_URL = "https://votre-projet.supabase.co"
$env:SUPABASE_ANON_KEY = "votre-clé-publique"
$env:ATELIER_API_URL = "http://127.0.0.1:8001"
python server.py
```

Arrêter les serveurs manuels avec `Ctrl+C` dans leurs terminaux.
[Commandes backend et configuration Ollama](https://github.com/Hetic-Hackathon-Givaudan-2026-Adam/atelier-rag-api)

## Site actuel et ancienne démo en ligne

Le site actuel utilise Supabase Auth et PostgreSQL pour le profil, les projets, les
commandes et les messages. Il comprend un espace client et un espace commercial.

L’ancienne démo en ligne est un prototype autonome. Ses réponses sont scriptées et ses
données restent dans le navigateur via `localStorage`. Son bouton « Réinitialiser la démo »
réinitialise ces données locales. [Ancienne démo](https://claude.ai/artifact/VpLQhAtaY8RcQhq6XHQYSR)

## Connexion à l’IA locale

La conversation appelle FastAPI en priorité. Si l’API est injoignable, dépasse le délai ou
signale qu’Ollama a échoué, le moteur du navigateur prend le relais après vérification de la
session Supabase. Chaque réponse concernée porte la mention « Mode simulation ».
La conversation se poursuit en simulation jusqu’à « Recommencer » ou au rechargement de la page.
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
