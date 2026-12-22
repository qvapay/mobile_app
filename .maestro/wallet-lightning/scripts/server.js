// Un mando del servidor de prueba: DO = «receive?sat=2100», «state»… (lista en scripts/ln-test-server.mjs).
// Deja la respuesta en `output.ln` y el saldo como se lee en pantalla, en cualquier idioma, en `output.balance`
var base = typeof SERVER !== 'undefined' && SERVER ? SERVER : 'http://127.0.0.1:3000'
var response = http.get(base + '/ln-test/' + encodeURI(DO))
if (response.status !== 200) throw new Error('servidor de prueba, ' + DO + ': ' + response.body)
output.ln = json(response.body)
if (output.ln.account) output.balance = String(output.ln.account.balance_sat).replace(/\B(?=(\d{3})+$)/g, '\\D?') + ' sats'
