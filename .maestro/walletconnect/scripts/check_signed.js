// La dApp recibió una firma, y de ella se recupera la dirección de la sesión (y la esperada)
var request = output.dapp.request
if (request.status !== 'result') throw new Error('no hubo firma: ' + JSON.stringify(request))
if (!request.signer || request.signer.toLowerCase() !== request.account.toLowerCase()) throw new Error('la firma no es de la cuenta de la sesión: ' + request.signer + ' vs ' + request.account)
if (typeof EXPECTED !== 'undefined' && EXPECTED && request.signer.toLowerCase() !== EXPECTED.toLowerCase()) throw new Error('firmó ' + request.signer + ', se esperaba ' + EXPECTED)
