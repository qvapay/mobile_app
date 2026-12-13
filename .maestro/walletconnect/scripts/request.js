// La dApp lanza una solicitud. KIND: personal_sign (por defecto) | permit | tx.
// AS=other: con (o en nombre de) una dirección que no es la de la wallet
var response = http.get(DAPP + '/request?kind=' + (typeof KIND !== 'undefined' && KIND ? KIND : 'personal_sign') + (typeof AS !== 'undefined' && AS ? '&as=' + AS : ''))
if (response.status !== 200) throw new Error('dApp de prueba: ' + response.body)
