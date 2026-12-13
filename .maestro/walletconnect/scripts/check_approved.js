// La sesión aprobada lleva SOLO lo que la wallet ofrece: sin Optimism y sin eth_sign
var ns = output.dapp.namespaces.eip155
if (ns.chains.indexOf('eip155:10') !== -1) throw new Error('concedió una red que la wallet no tiene: ' + ns.chains)
if (ns.chains.indexOf('eip155:56') === -1) throw new Error('falta BNB Chain: ' + ns.chains)
if (ns.methods.indexOf('eth_sign') !== -1) throw new Error('concedió eth_sign')
if (ns.methods.indexOf('personal_sign') === -1) throw new Error('falta personal_sign')
for (var i = 0; i < ns.accounts.length; i++) {
	if (!/^eip155:\d+:0x[0-9a-fA-F]{40}$/.test(ns.accounts[i])) throw new Error('cuenta mal formada: ' + ns.accounts[i])
}
