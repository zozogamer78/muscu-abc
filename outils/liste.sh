#!/bin/sh
# Refait fichiers.js après un ajout de photo ou de fichier. À lancer depuis le dossier de l'appli.
{ echo "// Liste des fichiers gardés hors ligne (fabriquée par outils/liste.sh)"; echo "const FICHIERS = ["
for f in ./ index.html style.css app.js logic.js nuage.js data.js guide.js historique.json titre.ttf manifest.webmanifest img/*; do echo "  '$f',"; done; echo "];"; } > fichiers.js
