// Pide a la dApp de prueba una conexión nueva y deja el enlace listo para `openLink`
var response = http.get(DAPP + '/new')
if (response.status !== 200) throw new Error('dApp de prueba: ' + response.body)
output.wcLink = 'qvapay://wc?uri=' + encodeURIComponent(json(response.body).uri)
