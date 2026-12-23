# Muscu ABC

Appli web installable sur iPhone : programme Push / Pull / Legs / Upper / Lower sur 3 semaines (A, B, C), suivi des charges et records.
L'historique reste dans le téléphone, écrit deux fois (localStorage et IndexedDB) ; une séance supprimée va dans une corbeille. Police des titres : Big Shoulders (licence libre, voir titre-licence.txt). `historique.json` est la reprise des premières notes, chiffrée (AES-GCM) : illisible sans le code.

- Essayer sur le PC : `node outils/serveur.mjs` puis http://localhost:4173
- Tests : `npm test`
- Après une modification : augmenter `VERSION` dans `sw.js` (et lancer `sh outils/liste.sh` si un fichier est ajouté)
- Photos : https://github.com/yuhonas/free-exercise-db
