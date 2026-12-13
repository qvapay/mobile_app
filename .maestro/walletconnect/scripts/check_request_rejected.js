// La solicitud terminó RECHAZADA con el código esperado; nunca con una firma
var request = output.dapp.request
if (request.status !== 'error') throw new Error('la wallet contestó con un resultado: ' + JSON.stringify(request))
if (String(request.code) !== String(CODE)) throw new Error('código ' + request.code + ', se esperaba ' + CODE + ': ' + request.message)
