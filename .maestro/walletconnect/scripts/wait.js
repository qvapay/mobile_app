// Espera a que la dApp de prueba llegue al estado FOR y deja su estado en `output.dapp`
var response = http.get(DAPP + '/wait?for=' + FOR + '&ms=30000')
var body = json(response.body)
if (!body.reached) throw new Error('la dApp no llegó a «' + FOR + '»: ' + JSON.stringify(body.state))
output.dapp = body.state
