// Nur lokaler Testlauf: Geräteliste aus Ersatzdaten statt Netzabruf
const d=[9568512,9568513,9568515].map(s=>({productName:"Amazfit Balance 2",deviceSource:s,value:{code:"balance2",productId:1,productVersion:1,shape:"R",chip:{manufacturer:"ZPS"},screen:{size:"480*480",previewSize:"324*324",iconSize:124},os:{version:"5.0",apiLevel:"4.2"},pixelDensity:1}}))
globalThis.fetch=async u=>new Response(JSON.stringify(String(u).includes('devices.json')?d:[]),{headers:{'content-type':'application/json'}})
