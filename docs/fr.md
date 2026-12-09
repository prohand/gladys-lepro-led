# Lepro LED

Pilotez vos ampoules et rubans **Lepro LED** depuis Gladys, via le cloud Lepro : marche/arrêt, luminosité, couleur, température du blanc et, pour les rubans, effets animés. L’état de chaque lampe (y compris quand il change depuis l’application Lepro ou une télécommande) remonte dans Gladys en temps réel.

> Intégration tierce, sans lien avec Lepro.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Lepro LED** et cliquez sur **Installer**.
3. Attendez le démarrage du conteneur : l’intégration apparaît dans la liste.

## Configuration

Ouvrez l’onglet **Configuration** de l’intégration :

- **E-mail** et **Mot de passe** : le compte de l’application mobile Lepro (celui auquel vos lampes sont associées).
- **Région** : laissez **Automatique**, l’intégration demande au cloud Lepro où se trouve le compte. Choisissez-la à la main (Europe, États-Unis, Amérique du Nord, Extrême-Orient) seulement si le choix automatique échoue.
- **Clé client MQTT** : voir plus bas. Laissez-la vide dans un premier temps.
- **Intervalle de rafraîchissement** : fréquence de relecture de la liste des lampes et de leur connexion (300 s par défaut). Les états, eux, arrivent en temps réel.

Enregistrez, puis cliquez sur **Tester la connexion** : le message indique combien de lampes ont été trouvées.

### La clé client MQTT

Les lampes sont pilotées via le serveur MQTT de Lepro, qui n’accepte que les clients munis de la clé privée de l’application Lepro officielle. Quand le cloud Lepro fournit cette clé, il n’y a rien à faire. Sinon les lampes sont listées mais ne peuvent pas être pilotées, et l’état de connexion indique que **la clé client MQTT manque** : collez la clé (texte PEM, `-----BEGIN ... PRIVATE KEY-----`) dans le champ, sur une seule ligne si besoin. Cette clé n’est pas distribuée avec l’intégration.

## Lampes

Ouvrez **Appareils** → **Découvrir** : toutes les lampes du compte Lepro sont listées. Ajoutez celles que vous voulez. Chaque lampe propose :

- **Marche/arrêt** ;
- **Luminosité** (0 à 100 %) ;
- **Couleur** : sur une ampoule, le blanc ou une couleur très pâle bascule sur les LED blanches ;
- **Température de couleur** (2700 à 6500 K), pour les ampoules et les rubans dotés d’un canal blanc (S2).

Un badge indique si chaque lampe est joignable via le cloud.

## Scènes et tableaux de bord

**Déclencheurs de scène**

- **Lampe Lepro hors ligne** : une lampe ne répond plus (coupure de courant, Wi-Fi perdu). Filtrez sur une lampe ou laissez vide pour toutes ; le nom de la lampe est disponible en variable.
- **Lampe Lepro de retour en ligne** : la lampe répond de nouveau.

**Actions de scène**

- **Lancer un effet de ruban Lepro** : joue un effet (respiration, dégradé, sens horaire, vague, laser…) sur un ruban, à la vitesse choisie. La sortie **Effet appliqué** vaut faux pour une ampoule (les ampoules n’ont pas d’effets).
- **Actualiser les lampes Lepro** : relit la liste des lampes et tous les états. Sorties : nombre de lampes, lampes joignables.

Les actions de scène habituelles de Gladys (allumer, régler la luminosité, la couleur…) fonctionnent sur les lampes Lepro comme sur toute lampe.

**Widget de tableau de bord**

- **Lampes Lepro** : lampes allumées, lampes joignables, état de chaque lampe (allumée avec sa luminosité, éteinte, hors ligne) et boutons **Tout allumer**, **Tout éteindre** et **Actualiser**.

## Aide

Une question ou un problème ? Demandez sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-lepro-led/issues).
