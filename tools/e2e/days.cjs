'use strict';
// Jours qui valent un défi à eux seuls (Lutin, Réveillon, Bissextile). Un carnet pré-rempli ou une sortie comptée datés de là
// ajoutent des points et des découvertes que le scénario n'attend pas, selon le jour où la CI tourne.

/** Le jour ordinaire d'avant, pour un de ces jours ; sinon le jour lui-même. Sans dépendance : `progress` l'injecte dans la page. */
const ordinaryDay = (day) => day.replace(/-12-25$/, '-12-23').replace(/-12-31$/, '-12-29').replace(/-02-29$/, '-02-27');

module.exports = { ordinaryDay };
