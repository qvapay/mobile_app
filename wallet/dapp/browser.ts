/**
 * El navegador de dApps: la página ve una wallet instalada (`window.ethereum`, EIP-1193, y
 * el anuncio EIP-6963) y cada cosa que le pide viaja a la app como un mensaje. Módulo PURO:
 * aquí están el guion que se inyecta, cómo se lee un mensaje y qué métodos de lectura se
 * reenvían a un nodo. Quién contesta cada mensaje lo decide el almacén (`dappBrowserStore`).
 *
 * Reglas:
 * - El origen de un mensaje lo pone la APP (la URL de la página), nunca la página. Lo que
 *   la página dice de sí misma solo sirve para descartar el mensaje si no coincide.
 * - El guion se inyecta solo en el marco principal y sus mensajes llevan un testigo que
 *   vive en su clausura: un iframe de otro origen puede llamar al puente nativo, pero no
 *   conoce el testigo, y su mensaje se descarta.
 * - Las respuestas entran como LITERAL JSON (sin `<`, U+2028 ni U+2029), nunca concatenadas.
 */
import { hostOf } from '../walletconnect/policy'

export const BROWSER_TOPIC_PREFIX = 'browser:'

/** Tope de un mensaje de la página. Una tx con mucha calldata cabe de sobra. */
export const MAX_MESSAGE_CHARS = 256 * 1024

/**
 * El origen https de una URL (`https://app.uniswap.org`), o null. Sin puerto: una página en
 * un puerto raro no es una dApp pública, y así el origen y el host que se enseña coinciden.
 */
export const originOfUrl = (url: unknown): string | null => {
	if (typeof url !== 'string') return null
	const host = hostOf(url)
	if (!host) return null
	const authority = /^https:\/\/([^/?#]+)/i.exec(url.trim())?.[1] ?? ''
	if (authority.includes('@') || /:\d+$/.test(authority)) return null
	return `https://${host}`
}

export const browserTopic = (origin: string): string => `${BROWSER_TOPIC_PREFIX}${origin}`

/**
 * Lecturas que se reenvían tal cual a un nodo de la red activa. Lista cerrada: nada que
 * firme, que difunda (`eth_sendRawTransaction`: la wallet no difunde lo que no leyó) ni
 * que abra filtros con estado en el nodo.
 */
export const READ_METHODS: readonly string[] = [
	'eth_blockNumber', 'eth_call', 'eth_estimateGas', 'eth_feeHistory', 'eth_gasPrice', 'eth_maxPriorityFeePerGas',
	'eth_getBalance', 'eth_getBlockByHash', 'eth_getBlockByNumber', 'eth_getCode', 'eth_getLogs', 'eth_getStorageAt',
	'eth_getTransactionByHash', 'eth_getTransactionCount', 'eth_getTransactionReceipt',
]

export const isReadMethod = (method: string): boolean => READ_METHODS.includes(method)

export type BrowserCall = { id: number, method: string, params: unknown }

/**
 * Lee un mensaje de la página. Null si no es del guion (otro testigo), si dice venir de otro
 * origen que el que la app ve, o si no tiene forma de llamada.
 *
 * @param pageUrl La URL de la página según el WebView, no según la página.
 */
export const parseBrowserMessage = (raw: unknown, token: string, pageUrl: unknown): { origin: string, call: BrowserCall } | null => {
	if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_CHARS) return null
	const origin = originOfUrl(pageUrl)
	if (!origin) return null
	let data: unknown
	try {
		data = JSON.parse(raw)
	} catch {
		return null
	}
	if (!data || typeof data !== 'object') return null
	const message = data as { qp?: unknown, origin?: unknown, id?: unknown, method?: unknown, params?: unknown }
	if (message.qp !== token || message.origin !== origin) return null
	if (typeof message.id !== 'number' || !Number.isSafeInteger(message.id) || message.id < 0) return null
	if (typeof message.method !== 'string' || !/^[a-zA-Z0-9_]{1,64}$/.test(message.method)) return null
	return { origin, call: { id: message.id, method: message.method, params: message.params } }
}

/** Parámetros de una lectura: una lista, o nada. */
export const readParams = (params: unknown): unknown[] | null => (params === undefined || params === null ? [] : Array.isArray(params) ? params : null)

const literal = (value: unknown): string =>
	JSON.stringify(value ?? null).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

export type BrowserDelivery =
	| { id: number, result: unknown }
	| { id: number, error: { code: number, message: string, data?: unknown } }
	| { event: 'accountsChanged' | 'chainChanged' | 'connect' | 'disconnect', data: unknown }

/** El script que entrega una respuesta o un evento a la página. */
export const buildDelivery = (delivery: BrowserDelivery): string => `window.__qvapayWallet&&window.__qvapayWallet(${literal(delivery)});true;`

/**
 * El `wc:` que lleva el enlace a otra wallet (`metamask://wc?uri=wc%3A…`): dentro del
 * navegador se trata como «conectar con esta wallet». Null si la URL no lleva ninguno.
 */
export const wcUriOfUrl = (url: unknown): string | null => {
	if (typeof url !== 'string') return null
	const text = url.trim()
	if (/^wc:/i.test(text)) return text
	const match = /[?&]uri=(wc(?::|%3A|%253A)[^&#]*)/i.exec(text)
	if (!match) return null
	let value = match[1]
	for (let pass = 0; pass < 3 && /^wc%/i.test(value); pass++) {
		try {
			value = decodeURIComponent(value)
		} catch {
			return null
		}
	}
	// El resto de sus parámetros puede venir codificado una vez
	if (/^wc:[^?]*%3F/i.test(value)) {
		try {
			value = decodeURIComponent(value)
		} catch {
			return null
		}
	}
	return /^wc:/i.test(value) ? value : null
}

/**
 * El guion que se inyecta antes del contenido. Todo lo que usa lo captura al arrancar: la
 * página puede pisar después `JSON` o el puente, no lo que el guion ya tiene.
 *
 * @param token Testigo de esta sesión del navegador (hex).
 * @param icon  `data:` del icono para EIP-6963.
 */
export const buildProviderScript = (token: string, icon: string): string => {
	if (!/^[0-9a-f]{16,64}$/.test(token)) throw new Error('browser: testigo inválido')
	return `(function(){
if(window.__qvapayWallet||window.top!==window)return;
var bridge=window.ReactNativeWebView;if(!bridge)return;
var post=bridge.postMessage.bind(bridge),stringify=JSON.stringify,origin=location.origin;
var TOKEN=${literal(token)},nextId=1,pending={},listeners={};
var state={chainId:null,accounts:[]};
function emit(name,data){var list=(listeners[name]||[]).slice();for(var i=0;i<list.length;i++){try{list[i](data)}catch(e){}}}
function rpcError(e){var err=new Error(e&&e.message||'Request failed');err.code=e&&typeof e.code==='number'?e.code:-32603;if(e&&e.data!==undefined)err.data=e.data;return err}
function request(args){
if(!args||typeof args!=='object'||typeof args.method!=='string')return Promise.reject(rpcError({code:-32602,message:'Invalid request.'}));
return new Promise(function(resolve,reject){var id=nextId++;pending[id]={resolve:resolve,reject:reject,method:args.method};
try{post(stringify({qp:TOKEN,origin:origin,id:id,method:args.method,params:args.params}))}catch(e){delete pending[id];reject(rpcError({code:-32603,message:'Internal error.'}))}})}
Object.defineProperty(window,'__qvapayWallet',{value:function(m){
if(!m||typeof m!=='object')return;
if(m.event){
if(m.event==='chainChanged'){state.chainId=m.data;provider.chainId=m.data;provider.networkVersion=String(parseInt(m.data,16))}
if(m.event==='accountsChanged'){state.accounts=m.data||[];provider.selectedAddress=state.accounts[0]||null}
emit(m.event,m.data);return}
var p=pending[m.id];if(!p)return;delete pending[m.id];
if(m.error){p.reject(rpcError(m.error));return}
if(p.method==='eth_chainId'&&typeof m.result==='string'){state.chainId=m.result;provider.chainId=m.result;provider.networkVersion=String(parseInt(m.result,16))}
if((p.method==='eth_accounts'||p.method==='eth_requestAccounts')&&m.result&&m.result.length!==undefined){state.accounts=m.result;provider.selectedAddress=m.result[0]||null}
p.resolve(m.result)}});
var provider={
isQvaPay:true,chainId:null,networkVersion:null,selectedAddress:null,
request:request,
isConnected:function(){return true},
enable:function(){return request({method:'eth_requestAccounts'})},
send:function(a,b){if(typeof a==='string')return request({method:a,params:b});if(typeof b==='function')return provider.sendAsync(a,b);return request(a)},
sendAsync:function(payload,cb){request(payload).then(function(result){cb(null,{id:payload.id,jsonrpc:'2.0',result:result})},function(err){cb(err,null)})},
on:function(name,fn){if(typeof fn==='function'){(listeners[name]=listeners[name]||[]).push(fn)}return provider},
addListener:function(name,fn){return provider.on(name,fn)},
once:function(name,fn){function w(d){provider.removeListener(name,w);fn(d)}return provider.on(name,w)},
removeListener:function(name,fn){var list=listeners[name]||[];var i=list.indexOf(fn);if(i>=0)list.splice(i,1);return provider},
off:function(name,fn){return provider.removeListener(name,fn)},
removeAllListeners:function(name){if(name)delete listeners[name];else listeners={};return provider}
};
try{Object.defineProperty(window,'ethereum',{value:provider,configurable:false,writable:false})}catch(e){window.ethereum=provider}
var info=Object.freeze({uuid:'6f2f1f0e-7c1d-4c7e-9a55-71c0a9d0b001',name:'QvaPay',icon:${literal(icon)},rdns:'com.qvapay'});
function announce(){try{window.dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:Object.freeze({info:info,provider:provider})}))}catch(e){}}
window.addEventListener('eip6963:requestProvider',announce);announce();
try{window.dispatchEvent(new Event('ethereum#initialized'))}catch(e){}
request({method:'eth_chainId'}).catch(function(){});
})();true;`
}
